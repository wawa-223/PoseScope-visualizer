# OpenAoE → PoseScope adapter

This offline adapter converts **one downloaded OpenAoE sample folder** into the
same standalone bundle contract used by PoseScope. It does not run EgoSmith and
does not upload source data.

## Expected input

The selected sample directory must contain:

```text
raw_video.mp4
video_info.json
ego_annotation/ego_action_annotation.json
ego_process/ego_hands_reconstruction/hands.npz
ego_process/ego_hands_reconstruction/camera_traj.npz
```

## Install and test

From the repository root:

```powershell
py -m pip install -r tools\adapters\open_aoe\requirements.txt
py tools\adapters\open_aoe\test_convert_open_aoe.py
```

## Convert the downloaded sample

```powershell
py tools\adapters\open_aoe\run_open_aoe_adapter.py `
  --source "F:\ego\OpenAoE-samples\aoe_20260131_193028_p000" `
  --output "F:\ego\egosmith-visualizer\local-data\open-aoe\aoe_20260131_193028_p000"
```

The output contains `manifest.json`, `actions.json`, `hands.npz`, `camera.npz`
and a copied `video.mp4`. When present, the adapter also preserves the official
`raw_video_undistorted.mp4`, `hands_combined.mp4`, `overview.png`, and
`undistorted_video_info.json` as optional bundle media. Use `--skip-video` for a
metadata-only validation run.

## Data fidelity

- MANO pose, shape, global orientation, translation and validity values are
  preserved and transposed from `(hand, frame, value)` to `(frame, hand, value)`.
- `cam_c2w` is preserved as `camera_to_world`.
- Action intervals, atomic actions, bounding boxes, hand side, descriptions and
  confidence are retained.
- This adapter does **not** reconstruct a MANO mesh and does **not** invent 3D
  hand joints. The manifest therefore distinguishes `manoParameters: true`,
  `manoMesh: false`, and `handKeypoints3D: false`.

The generated `local-data/` directory is ignored by Git and must not be pushed
to GitHub.
