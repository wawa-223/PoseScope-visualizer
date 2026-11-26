# H2O data adapter

This offline adapter converts one extracted H2O `cam4` sequence into a versioned
bundle that the PoseScope frontend can load later. It does not run or modify
the external EgoSmith repository, and it does not generate missing annotations.

## Input

Pass the directory that directly contains H2O folders such as `rgb256`,
`hand_pose`, `hand_pose_MANO`, `cam_pose`, and `action_label`:

```text
subject1/h1/0/cam4/
├── rgb256/
├── hand_pose/
├── hand_pose_MANO/
├── cam_pose/
├── obj_pose/
├── obj_pose_RT/
├── action_label/
├── verb_label/
└── cam_intrinsics.txt
```

The actual extracted release remains the authority. The converter fails with a
clear error when a present modality has missing frames or an unsupported column
count; it never shifts annotations to hide a mismatch.

## Output contract (schema 1.0.0)

```text
sequence-id/
├── manifest.json
├── video.mp4
├── hands.npz
├── camera.npz
├── objects.npz
├── frame_labels.npz
└── actions.json
```

- `manifest.json` records provenance, FPS, frame stems, coordinate conventions,
  available capabilities and referenced files.
- `hands.npz` contains `valid [N,2]`, `keypoints3d [N,2,21,3]` and MANO arrays
  when they exist.
- `camera.npz` contains `camera_to_world [N,4,4]`.
- `objects.npz` contains object class, 3D keypoints and/or transforms.
- `frame_labels.npz` preserves frame-level verb/action IDs.
- `actions.json` run-length encodes frame labels into timeline intervals.

Coordinates are deliberately preserved in H2O's source convention. Axis and
unit conversion must not be guessed; it should be calibrated against an actual
released sequence and the official H2OPlayer before frontend projection.

## Setup and usage

```powershell
cd F:\ego\egosmith-visualizer
py -m pip install -r tools\adapters\h2o\requirements.txt
```

Run the synthetic alignment/parser test:

```powershell
py tools\adapters\h2o\test_convert_h2o.py
```

Convert a short test range (frames 0 through 899, inclusive):

```powershell
py tools\adapters\h2o\run_h2o_adapter.py `
  --source "F:\ego\h2o-data\subject1\h1\0\cam4" `
  --output "F:\ego\h2o-data\converted\subject1-h1-0" `
  --sequence-id "h2o-subject1-h1-0" `
  --start-frame 0 `
  --end-frame 899
```

FFmpeg must be available on `PATH` to create MP4. Use `--skip-video` while
checking annotations if FFmpeg is not installed.

H2O `rgb256` frames are 455x256, while browser-friendly H.264/yuv420p requires
even dimensions. The adapter pads one pixel on the right and records 456x256 plus
the padding metadata in `manifest.json`; annotation coordinates remain in the
original, unpadded 455x256 image space.

Do not put original H2O data or converted clips into Git. H2O is research data
with its own license and should stay under `F:\ego\h2o-data` (or another ignored,
authorized data location).

## Real-data calibration checklist

After the archive finishes downloading, use one small sequence to verify:

1. actual directory names and filename stems;
2. RGB/annotation frame counts and FPS;
3. MANO row width (the public README has conflicting arithmetic);
4. length units and handedness of the XYZ axes;
5. `camera_to_world` and object-transform direction;
6. 3D-to-2D projection against visible hand joints;
7. action boundaries against the RGB sequence.

Only after these checks should the frontend call the bundle “real H2O data.”
