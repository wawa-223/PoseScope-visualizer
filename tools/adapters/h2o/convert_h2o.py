#!/usr/bin/env python3
"""Convert one H2O cam4 sequence into the PoseScope web data bundle.

This is an offline format adapter. It does not run the external EgoSmith project and it never invents
annotations that are absent from the source sequence.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import numpy as np


SCHEMA_VERSION = "1.0.0"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp"}
ACTION_NAMES = [
    "background", "grab book", "grab espresso", "grab lotion", "grab spray",
    "grab milk", "grab cocoa", "grab chips", "grab cappuccino", "place book",
    "place espresso", "place lotion", "place spray", "place milk", "place cocoa",
    "place chips", "place cappuccino", "open lotion", "open milk", "open chips",
    "close lotion", "close milk", "close chips", "pour milk", "take out espresso",
    "take out cocoa", "take out chips", "take out cappuccino", "put in espresso",
    "put in cocoa", "put in cappuccino", "apply lotion", "apply spray", "read book",
    "read espresso", "spray spray", "squeeze lotion",
]
OBJECT_NAMES = [
    "background", "book", "espresso", "lotion", "spray", "milk", "cocoa",
    "chips", "cappuccino",
]


class ConversionError(RuntimeError):
    pass


@dataclass(frozen=True)
class FrameSelection:
    stems: list[str]
    images: list[Path]


def natural_key(value: str) -> list[object]:
    return [int(part) if part.isdigit() else part.lower()
            for part in re.split(r"(\d+)", value)]


def files_by_stem(folder: Path, suffixes: set[str] | None = None) -> dict[str, Path]:
    if not folder.is_dir():
        return {}
    result: dict[str, Path] = {}
    for path in folder.iterdir():
        if not path.is_file() or (suffixes and path.suffix.lower() not in suffixes):
            continue
        if path.stem in result:
            raise ConversionError(f"Duplicate frame stem '{path.stem}' in {folder}")
        result[path.stem] = path
    return result


def select_frames(cam_dir: Path, start: int, end: int | None) -> FrameSelection:
    image_dir = cam_dir / "rgb256"
    if not image_dir.is_dir():
        image_dir = cam_dir / "rgb"
    indexed = files_by_stem(image_dir, IMAGE_SUFFIXES)
    if not indexed:
        raise ConversionError(f"No RGB frames found in {cam_dir / 'rgb256'} or {cam_dir / 'rgb'}")
    stems = sorted(indexed, key=natural_key)
    if start < 0 or start >= len(stems):
        raise ConversionError(f"start-frame {start} is outside 0..{len(stems) - 1}")
    stop = len(stems) if end is None else end + 1
    if stop <= start or stop > len(stems):
        raise ConversionError(f"end-frame must be between {start} and {len(stems) - 1}")
    stems = stems[start:stop]
    return FrameSelection(stems, [indexed[stem] for stem in stems])


def read_numbers(path: Path) -> np.ndarray:
    try:
        values = np.fromstring(path.read_text(encoding="utf-8").replace(",", " "), sep=" ")
    except UnicodeDecodeError:
        values = np.loadtxt(path, dtype=np.float32).reshape(-1)
    if not values.size:
        raise ConversionError(f"No numeric data in {path}")
    return values.astype(np.float32, copy=False)


def image_dimensions(path: Path) -> tuple[int, int]:
    """Read PNG/JPEG dimensions without adding an image-library dependency."""
    data = path.read_bytes()
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
    if data[:2] == b"\xff\xd8":
        offset = 2
        while offset + 9 < len(data):
            if data[offset] != 0xFF:
                offset += 1
                continue
            marker = data[offset + 1]
            offset += 2
            if marker in {0xD8, 0xD9}:
                continue
            if offset + 2 > len(data):
                break
            length = int.from_bytes(data[offset:offset + 2], "big")
            if marker in {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}:
                return int.from_bytes(data[offset + 5:offset + 7], "big"), int.from_bytes(data[offset + 3:offset + 5], "big")
            offset += length
    raise ConversionError(f"Unsupported RGB image format for dimension check: {path}")


def aligned_rows(cam_dir: Path, folder_name: str, stems: Iterable[str],
                 required_width: int | None = None) -> np.ndarray | None:
    folder = cam_dir / folder_name
    indexed = files_by_stem(folder)
    if not indexed:
        return None
    rows = []
    missing = []
    for stem in stems:
        path = indexed.get(stem)
        if path is None:
            missing.append(stem)
            continue
        row = read_numbers(path)
        if required_width is not None and row.size != required_width:
            raise ConversionError(
                f"{path} has {row.size} values; expected {required_width}"
            )
        rows.append(row)
    if missing:
        preview = ", ".join(missing[:8])
        raise ConversionError(f"{folder_name} is missing {len(missing)} selected frames: {preview}")
    widths = {row.size for row in rows}
    if len(widths) != 1:
        raise ConversionError(f"Inconsistent row widths in {folder}: {sorted(widths)}")
    return np.stack(rows)


def parse_hands(raw: np.ndarray | None) -> dict[str, np.ndarray]:
    if raw is None:
        return {}
    if raw.shape[1] != 128:
        raise ConversionError(f"hand_pose rows have width {raw.shape[1]}; expected 128")
    left, right = raw[:, :64], raw[:, 64:]
    return {
        "valid": np.stack((left[:, 0], right[:, 0]), axis=1).astype(np.uint8),
        "keypoints3d": np.stack(
            (left[:, 1:].reshape(-1, 21, 3), right[:, 1:].reshape(-1, 21, 3)),
            axis=1,
        ).astype(np.float32),
    }


def parse_mano(raw: np.ndarray | None) -> dict[str, np.ndarray]:
    if raw is None:
        return {}
    if raw.shape[1] % 2:
        raise ConversionError(f"MANO row width {raw.shape[1]} cannot be split into two hands")
    per_hand = raw.shape[1] // 2
    # The H2O README contains conflicting arithmetic. Support both layouts seen in
    # releases, but make the chosen layout explicit in the output metadata.
    if per_hand == 62:
        pose_width = 48
    elif per_hand == 59:
        pose_width = 45
    else:
        raise ConversionError(
            f"Unsupported MANO width {raw.shape[1]} ({per_hand} per hand); expected 118 or 124"
        )
    hands = [raw[:, :per_hand], raw[:, per_hand:]]
    return {
        "mano_valid": np.stack([hand[:, 0] for hand in hands], axis=1).astype(np.uint8),
        "mano_translation": np.stack([hand[:, 1:4] for hand in hands], axis=1).astype(np.float32),
        "mano_pose": np.stack([hand[:, 4:4 + pose_width] for hand in hands], axis=1).astype(np.float32),
        "mano_shape": np.stack([hand[:, 4 + pose_width:4 + pose_width + 10] for hand in hands], axis=1).astype(np.float32),
        "mano_source_width_per_hand": np.array(per_hand, dtype=np.int16),
    }


def parse_camera(raw: np.ndarray | None) -> dict[str, np.ndarray]:
    if raw is None:
        return {}
    if raw.shape[1] != 16:
        raise ConversionError(f"cam_pose rows have width {raw.shape[1]}; expected 16")
    return {"camera_to_world": raw.reshape(-1, 4, 4).astype(np.float32)}


def parse_objects(points: np.ndarray | None, transforms: np.ndarray | None) -> dict[str, np.ndarray]:
    result: dict[str, np.ndarray] = {}
    if points is not None:
        if points.shape[1] != 64:
            raise ConversionError(f"obj_pose rows have width {points.shape[1]}; expected 64")
        result["class_id"] = points[:, 0].astype(np.int16)
        result["keypoints3d"] = points[:, 1:].reshape(-1, 21, 3).astype(np.float32)
        result["valid"] = (points[:, 0] != 0).astype(np.uint8)
    if transforms is not None:
        if transforms.shape[1] != 17:
            raise ConversionError(f"obj_pose_RT rows have width {transforms.shape[1]}; expected 17")
        result.setdefault("class_id", transforms[:, 0].astype(np.int16))
        result["object_to_camera"] = transforms[:, 1:].reshape(-1, 4, 4).astype(np.float32)
        result.setdefault("valid", (transforms[:, 0] != 0).astype(np.uint8))
    return result


def scalar_labels(raw: np.ndarray | None, name: str) -> np.ndarray | None:
    if raw is None:
        return None
    if raw.shape[1] != 1:
        raise ConversionError(f"{name} rows have width {raw.shape[1]}; expected 1")
    return raw[:, 0].astype(np.int16)


def action_intervals(labels: np.ndarray | None, source_indices: list[int]) -> list[dict[str, object]]:
    if labels is None or not len(labels):
        return []
    intervals = []
    start = 0
    for i in range(1, len(labels) + 1):
        if i < len(labels) and labels[i] == labels[start]:
            continue
        action_id = int(labels[start])
        label = ACTION_NAMES[action_id] if 0 <= action_id < len(ACTION_NAMES) else f"unknown:{action_id}"
        verb, _, obj = label.partition(" ")
        intervals.append({
            "startFrame": start,
            "endFrame": i - 1,
            "sourceStartFrame": source_indices[start],
            "sourceEndFrame": source_indices[i - 1],
            "actionId": action_id,
            "label": label,
            "verb": verb,
            "object": obj or None,
        })
        start = i
    return intervals


def infer_source_indices(stems: list[str]) -> list[int]:
    indices = []
    for position, stem in enumerate(stems):
        matches = re.findall(r"\d+", stem)
        indices.append(int(matches[-1]) if matches else position)
    return indices


def write_video(images: list[Path], destination: Path, fps: float) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise ConversionError("ffmpeg was not found. Install it or pass --skip-video")
    duration = 1.0 / fps
    with tempfile.NamedTemporaryFile("w", suffix=".txt", encoding="utf-8", delete=False) as handle:
        concat_path = Path(handle.name)
        for image in images:
            escaped = image.resolve().as_posix().replace("'", "'\\''")
            handle.write(f"file '{escaped}'\n")
            handle.write(f"duration {duration:.12f}\n")
        escaped = images[-1].resolve().as_posix().replace("'", "'\\''")
        handle.write(f"file '{escaped}'\n")
    try:
        command = [
            ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_path),
            "-r", str(fps),
            # H2O rgb256 frames are 455x256. yuv420p requires even dimensions,
            # so preserve every source pixel and add at most one pixel on the
            # right/bottom instead of rescaling annotation coordinates.
            "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", str(destination),
        ]
        completed = subprocess.run(command, capture_output=True, text=True)
        if completed.returncode:
            raise ConversionError(f"ffmpeg failed:\n{completed.stderr[-2000:]}")
    finally:
        concat_path.unlink(missing_ok=True)


def read_intrinsics(cam_dir: Path) -> dict[str, float] | None:
    path = cam_dir / "cam_intrinsics.txt"
    if not path.is_file():
        return None
    values = read_numbers(path)
    if values.size != 6:
        raise ConversionError(f"{path} has {values.size} values; expected 6")
    return dict(zip(("fx", "fy", "cx", "cy", "width", "height"), map(float, values)))


def convert(args: argparse.Namespace) -> Path:
    cam_dir = args.source.resolve()
    selection = select_frames(cam_dir, args.start_frame, args.end_frame)
    stems = selection.stems
    source_indices = infer_source_indices(stems)
    destination = args.output.resolve()
    destination.mkdir(parents=True, exist_ok=True)

    hand_raw = aligned_rows(cam_dir, "hand_pose", stems)
    mano_raw = aligned_rows(cam_dir, "hand_pose_MANO", stems)
    camera_raw = aligned_rows(cam_dir, "cam_pose", stems)
    object_raw = aligned_rows(cam_dir, "obj_pose", stems)
    object_rt_raw = aligned_rows(cam_dir, "obj_pose_RT", stems)
    action_raw = aligned_rows(cam_dir, "action_label", stems)
    verb_raw = aligned_rows(cam_dir, "verb_label", stems)

    hands = {**parse_hands(hand_raw), **parse_mano(mano_raw)}
    camera = parse_camera(camera_raw)
    objects = parse_objects(object_raw, object_rt_raw)
    action_labels = scalar_labels(action_raw, "action_label")
    verb_labels = scalar_labels(verb_raw, "verb_label")

    if hands:
        np.savez_compressed(destination / "hands.npz", **hands)
    if camera:
        np.savez_compressed(destination / "camera.npz", **camera)
    if objects:
        np.savez_compressed(destination / "objects.npz", **objects)
    if verb_labels is not None or action_labels is not None:
        np.savez_compressed(
            destination / "frame_labels.npz",
            verb_id=verb_labels if verb_labels is not None else np.full(len(stems), -1, dtype=np.int16),
            action_id=action_labels if action_labels is not None else np.full(len(stems), -1, dtype=np.int16),
        )

    intervals = action_intervals(action_labels, source_indices)
    (destination / "actions.json").write_text(
        json.dumps(intervals, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    if not args.skip_video:
        write_video(selection.images, destination / "video.mp4", args.fps)

    intrinsics = read_intrinsics(cam_dir)
    source_width, source_height = image_dimensions(selection.images[0])
    capabilities = {
        "video": not args.skip_video,
        "handKeypoints3D": "keypoints3d" in hands,
        "mano": "mano_pose" in hands,
        "cameraPose": "camera_to_world" in camera,
        "objectPose": bool(objects),
        "actionLabels": action_labels is not None,
        "segmentationMasks": False,
    }
    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "sequenceId": args.sequence_id or cam_dir.parent.parent.name + "-" + cam_dir.parent.name,
        "source": {
            "dataset": "H2O",
            "path": cam_dir.as_posix(),
            "camera": cam_dir.name,
            "startFrame": source_indices[0],
            "endFrame": source_indices[-1],
        },
        "isSyntheticDemo": False,
        "fps": args.fps,
        "frameCount": len(stems),
        "durationSeconds": len(stems) / args.fps,
        "frameStems": stems,
        "coordinateConventions": {
            "handKeypoints": "H2O camera coordinates; values preserved without axis or unit conversion",
            "cameraPose": "camera_to_world",
            "objectTransform": "object_to_camera",
        },
        "intrinsics": intrinsics,
        "videoEncoding": {
            "codec": "h264",
            "pixelFormat": "yuv420p",
            "sourceWidth": source_width,
            "sourceHeight": source_height,
            "encodedWidth": (source_width + 1) // 2 * 2,
            "encodedHeight": (source_height + 1) // 2 * 2,
            "padding": {
                "right": source_width % 2,
                "bottom": source_height % 2,
            },
            "annotationCoordinatesUseCalibrationResolution": True,
        },
        "files": {
            "video": "video.mp4" if not args.skip_video else None,
            "hands": "hands.npz" if hands else None,
            "camera": "camera.npz" if camera else None,
            "objects": "objects.npz" if objects else None,
            "frameLabels": "frame_labels.npz" if verb_labels is not None or action_labels is not None else None,
            "actions": "actions.json",
        },
        "capabilities": capabilities,
        "labels": {"actions": ACTION_NAMES, "objects": OBJECT_NAMES},
    }
    manifest_path = destination / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest_path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Convert one H2O cam4 sequence to a PoseScope web bundle")
    parser.add_argument("--source", type=Path, required=True, help="Path to one H2O cam4 directory")
    parser.add_argument("--output", type=Path, required=True, help="Output bundle directory")
    parser.add_argument("--sequence-id", help="Stable sequence identifier written to manifest.json")
    parser.add_argument("--fps", type=float, default=30.0)
    parser.add_argument("--start-frame", type=int, default=0, help="Zero-based position in the sorted frame list")
    parser.add_argument("--end-frame", type=int, help="Inclusive zero-based position in the sorted frame list")
    parser.add_argument("--skip-video", action="store_true", help="Convert annotations without invoking ffmpeg")
    return parser


def main() -> int:
    print("Starting H2O conversion...")
    args = build_parser().parse_args()
    try:
        manifest = convert(args)
    except ConversionError as error:
        print(f"H2O conversion failed: {error}")
        return 2
    print(f"H2O bundle created: {manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
