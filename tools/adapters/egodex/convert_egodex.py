#!/usr/bin/env python3
"""Convert one paired EgoDex HDF5/MP4 episode to a PoseScope bundle.

Only source annotations are preserved. This adapter does not infer MANO,
object pose, bounding boxes, or any annotation absent from EgoDex.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import h5py
import imageio_ffmpeg
import numpy as np


SCHEMA_VERSION = "1.1.0"
FPS = 30.0
WIDTH = 1920
HEIGHT = 1080

FINGER_JOINTS = {
    "Thumb": ["Knuckle", "IntermediateBase", "IntermediateTip", "Tip"],
    "IndexFinger": ["Knuckle", "IntermediateBase", "IntermediateTip", "Tip"],
    "MiddleFinger": ["Knuckle", "IntermediateBase", "IntermediateTip", "Tip"],
    "RingFinger": ["Knuckle", "IntermediateBase", "IntermediateTip", "Tip"],
    "LittleFinger": ["Knuckle", "IntermediateBase", "IntermediateTip", "Tip"],
}
BODY_JOINTS = [
    "hip", *[f"spine{i}" for i in range(1, 8)], *[f"neck{i}" for i in range(1, 5)],
    "leftShoulder", "leftArm", "leftForearm", "rightShoulder", "rightArm", "rightForearm",
]


class ConversionError(RuntimeError):
    pass


def text_value(value: Any) -> str:
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value)


def selected_description(attrs: h5py.AttributeManager) -> str:
    first = text_value(attrs.get("llm_description", "")).strip()
    second = text_value(attrs.get("llm_description2", "")).strip()
    direction = text_value(attrs.get("which_llm_description", "1"))
    return second if direction == "2" and second else first


def require_dataset(root: h5py.File, name: str) -> np.ndarray:
    if name not in root:
        raise ConversionError(f"EgoDex HDF5 is missing /{name}")
    return np.asarray(root[name])


def hand_names(side: str) -> list[str]:
    return [f"{side}Hand", *[
        f"{side}{finger}{joint}"
        for finger, joints in FINGER_JOINTS.items()
        for joint in joints
    ]]


def extract_hand(root: h5py.File, side: str, camera_to_world: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    names = hand_names(side)
    transforms = np.stack([require_dataset(root, f"transforms/{name}") for name in names], axis=1)
    world_points = transforms[:, :, :3, 3].astype(np.float32)
    world_to_camera = np.linalg.inv(camera_to_world)
    camera_transforms = world_to_camera[:, None] @ transforms
    camera_points = camera_transforms[:, :, :3, 3].astype(np.float32)
    if "confidences" in root:
        confidence = np.stack([
            np.asarray(root[f"confidences/{name}"]) if f"confidences/{name}" in root
            else np.ones(len(camera_to_world), dtype=np.float32)
            for name in names
        ], axis=1).astype(np.float32)
    else:
        confidence = np.ones(world_points.shape[:2], dtype=np.float32)
    return camera_points, world_points, confidence


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")


def transcode_video(source: Path, destination: Path) -> None:
    """Create a broadly browser-compatible H.264 MP4.

    EgoDex test videos use MPEG-4 Part 2 (`mp4v`), which Edge/Chrome often
    refuses to decode despite the `.mp4` container.
    """
    temporary = destination.with_name(f"{destination.stem}.transcoding.mp4")
    if temporary.exists():
        temporary.unlink()
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(source), "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "20",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(temporary),
    ]
    try:
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise ConversionError(f"FFmpeg failed to create browser-compatible video: {result.stderr.strip()}")
        temporary.replace(destination)
    finally:
        if temporary.exists():
            temporary.unlink()


def convert(args: argparse.Namespace) -> Path:
    source = args.source.resolve()
    if source.suffix.lower() != ".hdf5" or not source.is_file():
        raise ConversionError("--source must point to one EgoDex .hdf5 file")
    video = source.with_suffix(".mp4")
    if not video.is_file() and not args.skip_video:
        raise ConversionError(f"Paired EgoDex video is missing: {video}")
    destination = args.output.resolve()

    with h5py.File(source, "r") as root:
        camera_to_world = require_dataset(root, "transforms/camera").astype(np.float32)
        if camera_to_world.ndim != 3 or camera_to_world.shape[1:] != (4, 4):
            raise ConversionError("transforms/camera must have shape (frames, 4, 4)")
        frame_count = int(camera_to_world.shape[0])
        intrinsic = require_dataset(root, "camera/intrinsic").astype(np.float32)
        if intrinsic.shape != (3, 3):
            raise ConversionError("camera/intrinsic must have shape (3, 3)")
        left_camera, left_world, left_confidence = extract_hand(root, "left", camera_to_world)
        right_camera, right_world, right_confidence = extract_hand(root, "right", camera_to_world)
        keypoints_camera = np.stack([left_camera, right_camera], axis=1)
        keypoints_world = np.stack([left_world, right_world], axis=1)
        confidence = np.stack([left_confidence, right_confidence], axis=1)
        valid = (confidence.max(axis=2) > 0).astype(np.uint8)

        available_body = [name for name in BODY_JOINTS if f"transforms/{name}" in root]
        body_transforms = np.stack([np.asarray(root[f"transforms/{name}"]) for name in available_body], axis=1).astype(np.float32)
        if "confidences" in root:
            body_confidence = np.stack([
                np.asarray(root[f"confidences/{name}"]) if f"confidences/{name}" in root
                else np.ones(frame_count, dtype=np.float32)
                for name in available_body
            ], axis=1).astype(np.float32)
        else:
            body_confidence = np.ones((frame_count, len(available_body)), dtype=np.float32)

        description = selected_description(root.attrs) or text_value(root.attrs.get("task", source.parent.name))
        metadata = {key: text_value(value) for key, value in root.attrs.items() if np.asarray(value).ndim == 0}
        metadata.update({
            "task": text_value(root.attrs.get("task", source.parent.name)),
            "description": description,
            "objects": [text_value(value) for value in np.atleast_1d(root.attrs.get("llm_objects", []))],
            "verbs": [text_value(value) for value in np.atleast_1d(root.attrs.get("llm_verbs", []))],
            "handJointNames": hand_names("left"),
            "bodyJointNames": available_body,
        })

    fps = float(args.fps)
    if fps <= 0:
        raise ConversionError("--fps must be greater than zero")
    sequence_id = args.sequence_id or f"egodex-{source.parent.name}-{source.stem}"
    destination.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(destination / "hands.npz", keypoints3d=keypoints_camera,
                        keypoints_world=keypoints_world, confidence=confidence, valid=valid)
    np.savez_compressed(destination / "camera.npz", camera_to_world=camera_to_world, intrinsic=intrinsic)
    np.savez_compressed(destination / "body.npz", transforms=body_transforms, confidence=body_confidence)
    write_json(destination / "metadata.json", metadata)
    write_json(destination / "actions.json", [{
        "startFrame": 0, "endFrame": frame_count - 1, "startSeconds": 0,
        "endSeconds": frame_count / fps, "actionId": 1, "label": description,
        "description": description, "task": metadata["task"], "objects": metadata["objects"],
        "annotationScope": "episode",
    }])
    output_video_name = "video.mp4" if args.copy_video else "video_h264.mp4"
    if not args.skip_video:
        if args.copy_video:
            shutil.copy2(video, destination / output_video_name)
        else:
            transcode_video(video, destination / output_video_name)

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "sequenceId": sequence_id,
        "source": {
            "dataset": "EgoDex", "split": args.split, "task": source.parent.name,
            "episode": source.stem, "path": source.as_posix(), "license": "CC BY-NC-ND 4.0",
        },
        "isSyntheticDemo": False, "fps": fps, "frameCount": frame_count,
        "durationSeconds": frame_count / fps,
        "coordinateConventions": {
            "world": "ARKit stationary origin frame from transforms/*",
            "cameraPose": "camera_to_world from transforms/camera",
            "keypoints3d": "camera frame, computed as inverse(camera_to_world) @ joint_to_world",
            "keypointsWorld": "ARKit world frame; no axis or unit conversion",
            "handOrder": ["left", "right"],
        },
        "intrinsics": {"fx": float(intrinsic[0, 0]), "fy": float(intrinsic[1, 1]),
                       "cx": float(intrinsic[0, 2]), "cy": float(intrinsic[1, 2]),
                       "width": WIDTH, "height": HEIGHT},
        "videoEncoding": {"sourceWidth": WIDTH, "sourceHeight": HEIGHT,
                          "encodedWidth": WIDTH, "encodedHeight": HEIGHT,
                          "sourceCodec": "mpeg4", "webCodec": "h264" if not args.copy_video else "source-copy"},
        "files": {"video": output_video_name if not args.skip_video else None, "hands": "hands.npz",
                  "camera": "camera.npz", "body": "body.npz", "objects": None,
                  "frameLabels": None, "actions": "actions.json", "metadata": "metadata.json"},
        "capabilities": {
            "video": not args.skip_video, "handKeypoints3D": True, "handConfidence": True,
            "mano": False, "manoParameters": False, "manoMesh": False, "cameraPose": True,
            "bodyPose": True, "objectPose": False, "actionLabels": True,
            "actionDescriptions": True, "actionBoundingBoxes": False, "segmentationMasks": False,
        },
        "provenance": {
            "realData": True,
            "note": "Hand/body SE(3), confidence, camera pose, intrinsics and language are converted from EgoDex. No MANO or object annotations were inferred.",
        },
    }
    manifest_path = destination / "manifest.json"
    write_json(manifest_path, manifest)
    return manifest_path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Convert one EgoDex HDF5/MP4 pair to a PoseScope bundle")
    parser.add_argument("--source", type=Path, required=True, help="Path to one EgoDex .hdf5 episode")
    parser.add_argument("--output", type=Path, required=True, help="Output bundle directory")
    parser.add_argument("--sequence-id", help="Stable sequence identifier")
    parser.add_argument("--split", default="test", help="EgoDex split name written to manifest")
    parser.add_argument("--fps", type=float, default=FPS)
    parser.add_argument("--skip-video", action="store_true")
    parser.add_argument("--copy-video", action="store_true",
                        help="Copy the source MPEG-4 Part 2 stream instead of producing browser-compatible H.264")
    return parser


def main() -> int:
    print("Starting EgoDex conversion...")
    try:
        manifest = convert(build_parser().parse_args())
    except (ConversionError, OSError, KeyError, ValueError) as error:
        print(f"EgoDex conversion failed: {error}")
        return 2
    print(f"EgoDex bundle created: {manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
