#!/usr/bin/env python3
"""Convert one OpenAoE sample into a standalone PoseScope web bundle.

The converter preserves OpenAoE annotations and reconstruction parameters. It
does not run MANO, infer joints, or invent annotations that are not present in
the source sample.
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path
from typing import Any

import numpy as np


SCHEMA_VERSION = "1.1.0"


class ConversionError(RuntimeError):
    pass


def require_file(root: Path, relative: str) -> Path:
    path = root / relative
    if not path.is_file():
        raise ConversionError(f"Required OpenAoE file is missing: {path}")
    return path


def optional_file(root: Path, relative: str) -> Path | None:
    path = root / relative
    return path if path.is_file() else None


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ConversionError(f"Cannot read JSON file {path}: {error}") from error


def parse_resolution(value: str) -> tuple[int, int]:
    try:
        width, height = value.lower().split("x", 1)
        return int(width), int(height)
    except (AttributeError, TypeError, ValueError) as error:
        raise ConversionError(f"Invalid OpenAoE resolution: {value!r}") from error


def load_archives(source: Path) -> tuple[dict[str, np.ndarray], dict[str, np.ndarray]]:
    hands_path = require_file(source, "ego_process/ego_hands_reconstruction/hands.npz")
    camera_path = require_file(source, "ego_process/ego_hands_reconstruction/camera_traj.npz")
    with np.load(hands_path, allow_pickle=False) as archive:
        hands = {name: np.asarray(archive[name]) for name in archive.files}
    with np.load(camera_path, allow_pickle=False) as archive:
        camera = {name: np.asarray(archive[name]) for name in archive.files}
    return hands, camera


def validate_arrays(hands: dict[str, np.ndarray], camera: dict[str, np.ndarray]) -> int:
    required_hands = {
        "pred_trans": 3, "pred_rot": 3, "pred_trans_cam": 3,
        "pred_rot_cam": 3, "pred_hand_pose": 45, "pred_betas": 10,
    }
    valid = hands.get("pred_valid")
    if valid is None or valid.ndim != 2 or valid.shape[0] != 2:
        raise ConversionError("hands.npz pred_valid must have shape (2, frames)")
    frame_count = int(valid.shape[1])
    for name, width in required_hands.items():
        array = hands.get(name)
        if array is None or array.shape != (2, frame_count, width):
            raise ConversionError(f"hands.npz {name} must have shape (2, {frame_count}, {width})")
    cam_c2w = camera.get("cam_c2w")
    if cam_c2w is None or cam_c2w.shape != (frame_count, 4, 4):
        raise ConversionError(f"camera_traj.npz cam_c2w must have shape ({frame_count}, 4, 4)")
    intrinsic = camera.get("intrinsic")
    if intrinsic is None or intrinsic.shape != (3, 3):
        raise ConversionError("camera_traj.npz intrinsic must have shape (3, 3)")
    return frame_count


def convert_hands(hands: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    # OpenAoE stores two hands first; PoseScope stores time first.
    result = {
        "mano_valid": np.transpose(hands["pred_valid"], (1, 0)).astype(np.uint8),
        "mano_translation_world": np.transpose(hands["pred_trans"], (1, 0, 2)).astype(np.float32),
        "mano_global_orient_world": np.transpose(hands["pred_rot"], (1, 0, 2)).astype(np.float32),
        "mano_translation_camera": np.transpose(hands["pred_trans_cam"], (1, 0, 2)).astype(np.float32),
        "mano_global_orient_camera": np.transpose(hands["pred_rot_cam"], (1, 0, 2)).astype(np.float32),
        "mano_pose": np.transpose(hands["pred_hand_pose"], (1, 0, 2)).astype(np.float32),
        "mano_shape": np.transpose(hands["pred_betas"], (1, 0, 2)).astype(np.float32),
    }
    if "R_w2c" in hands:
        result["world_to_camera_rotation"] = hands["R_w2c"].astype(np.float32)
    if "t_w2c" in hands:
        result["world_to_camera_translation"] = hands["t_w2c"].astype(np.float32)
    return result


def convert_actions(raw: Any, frame_count: int, fps: float) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        raise ConversionError("ego_action_annotation.json must contain a JSON array")
    converted: list[dict[str, Any]] = []
    for position, segment in enumerate(raw):
        if not isinstance(segment, dict):
            raise ConversionError(f"Action entry {position} is not an object")
        atomic = segment.get("atomic_action") or []
        if not isinstance(atomic, list):
            raise ConversionError(f"Action entry {position} atomic_action is not an array")
        first = atomic[0] if atomic and isinstance(atomic[0], dict) else {}
        start = max(0, int(segment.get("start_frame", 0)))
        end = min(frame_count - 1, int(segment.get("end_frame", frame_count - 1)))
        if start > end:
            continue
        verb = str(first.get("verb") or "unknown")
        obj = str(first.get("object") or "").strip() or None
        label = f"{verb} {obj}" if obj else verb
        converted.append({
            "startFrame": start,
            "endFrame": end,
            "startSeconds": float(segment.get("start_ts", start / fps)),
            "endSeconds": float(segment.get("end_ts", (end + 1) / fps)),
            "actionId": int(segment.get("id", position + 1)),
            "label": label,
            "verb": verb,
            "object": obj,
            "scene": segment.get("scene"),
            "hand": first.get("hand"),
            "description": first.get("description"),
            "bbox": first.get("bbox"),
            "confidence": first.get("confidence"),
            "atomicActions": atomic,
        })
    return converted


def convert(args: argparse.Namespace) -> Path:
    source = args.source.resolve()
    destination = args.output.resolve()
    video_path = require_file(source, "raw_video.mp4")
    info_path = require_file(source, "video_info.json")
    actions_path = require_file(source, "ego_annotation/ego_action_annotation.json")
    undistorted_video = optional_file(source, "ego_process/ego_undistorted_video/raw_video_undistorted.mp4")
    undistorted_info_path = optional_file(source, "ego_process/ego_undistorted_video/undistorted_video_info.json")
    hands_visualization = optional_file(source, "ego_process/ego_hands_reconstruction/visualization/hands_combined.mp4")
    trajectory_overview = optional_file(source, "ego_process/ego_hands_reconstruction/visualization/overview.png")
    info = read_json(info_path)
    hands_raw, camera_raw = load_archives(source)
    frame_count = validate_arrays(hands_raw, camera_raw)
    fps = float(args.fps)
    if fps <= 0:
        raise ConversionError("fps must be greater than zero")

    camera_info = info.get("cameraParams", {})
    width, height = parse_resolution(camera_info.get("resolution"))
    intrinsic = camera_raw["intrinsic"].astype(np.float32)
    hands = convert_hands(hands_raw)
    camera = {
        "camera_to_world": camera_raw["cam_c2w"].astype(np.float32),
        "intrinsic": intrinsic,
    }
    actions = convert_actions(read_json(actions_path), frame_count, fps)

    destination.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(destination / "hands.npz", **hands)
    np.savez_compressed(destination / "camera.npz", **camera)
    (destination / "actions.json").write_text(
        json.dumps(actions, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if not args.skip_video:
        shutil.copy2(video_path, destination / "video.mp4")
        if undistorted_video:
            shutil.copy2(undistorted_video, destination / "video_undistorted.mp4")
        if hands_visualization:
            shutil.copy2(hands_visualization, destination / "hands_visualization.mp4")
    if trajectory_overview:
        shutil.copy2(trajectory_overview, destination / "trajectory_overview.png")
    if undistorted_info_path:
        shutil.copy2(undistorted_info_path, destination / "undistorted_video_info.json")

    sequence_id = args.sequence_id or source.name
    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "sequenceId": sequence_id,
        "source": {
            "dataset": "OpenAoE-2000h",
            "sampleId": source.name,
            "path": source.as_posix(),
            "license": "OpenAoE Dataset License",
        },
        "isSyntheticDemo": False,
        "fps": fps,
        "frameCount": frame_count,
        "durationSeconds": frame_count / fps,
        "coordinateConventions": {
            "manoWorld": "OpenAoE pred_trans/pred_rot; preserved without axis or unit conversion",
            "manoCamera": "OpenAoE pred_trans_cam/pred_rot_cam; preserved without axis or unit conversion",
            "cameraPose": "camera_to_world",
            "handOrder": ["left", "right"],
        },
        "intrinsics": {
            "fx": float(intrinsic[0, 0]), "fy": float(intrinsic[1, 1]),
            "cx": float(intrinsic[0, 2]), "cy": float(intrinsic[1, 2]),
            "width": width, "height": height,
            "lensDistortion": camera_info.get("lensDistortion"),
        },
        "captureDevice": info.get("deviceInfo"),
        "videoEncoding": {"sourceWidth": width, "sourceHeight": height, "encodedWidth": width, "encodedHeight": height},
        "files": {
            "video": "video.mp4" if not args.skip_video else None,
            "hands": "hands.npz",
            "camera": "camera.npz",
            "objects": None,
            "frameLabels": None,
            "actions": "actions.json",
            "undistortedVideo": "video_undistorted.mp4" if undistorted_video and not args.skip_video else None,
            "handsVisualization": "hands_visualization.mp4" if hands_visualization and not args.skip_video else None,
            "trajectoryOverview": "trajectory_overview.png" if trajectory_overview else None,
            "undistortedVideoInfo": "undistorted_video_info.json" if undistorted_info_path else None,
        },
        "capabilities": {
            "video": not args.skip_video,
            "handKeypoints3D": False,
            "mano": True,
            "manoParameters": True,
            "manoMesh": False,
            "cameraPose": True,
            "objectPose": False,
            "actionLabels": True,
            "actionBoundingBoxes": any(action.get("bbox") for action in actions),
            "actionDescriptions": any(action.get("description") for action in actions),
            "undistortedVideo": bool(undistorted_video and not args.skip_video),
            "officialHandVisualization": bool(hands_visualization and not args.skip_video),
            "trajectoryOverview": bool(trajectory_overview),
            "segmentationMasks": False,
        },
        "provenance": {
            "realData": True,
            "manoMeshNotGenerated": True,
            "note": "MANO parameters and camera trajectories are preserved from OpenAoE; no mesh or joints were synthesized by this adapter.",
        },
    }
    manifest_path = destination / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest_path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Convert one OpenAoE sample to a PoseScope web bundle")
    parser.add_argument("--source", type=Path, required=True, help="OpenAoE sample directory containing raw_video.mp4")
    parser.add_argument("--output", type=Path, required=True, help="Output bundle directory")
    parser.add_argument("--sequence-id", help="Stable sequence identifier written to manifest.json")
    parser.add_argument("--fps", type=float, default=30.0, help="Source video frame rate")
    parser.add_argument("--skip-video", action="store_true", help="Convert metadata without copying raw_video.mp4")
    return parser


def main() -> int:
    print("Starting OpenAoE conversion...")
    try:
        manifest = convert(build_parser().parse_args())
    except ConversionError as error:
        print(f"OpenAoE conversion failed: {error}")
        return 2
    print(f"OpenAoE bundle created: {manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
