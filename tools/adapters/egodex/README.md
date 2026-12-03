# EgoDex adapter

Converts one paired EgoDex `.hdf5` / `.mp4` episode into a PoseScope web bundle. It preserves real ARKit hand/body joint transforms, confidence values, camera pose, intrinsics, and episode-level language metadata. EgoDex test videos use MPEG-4 Part 2 (`mp4v`), so the adapter converts them to browser-compatible H.264 by default. It does not generate MANO meshes or object pose.

Install:

```powershell
py -m pip install -r tools\adapters\egodex\requirements.txt
```

Convert one episode:

```powershell
py tools\adapters\egodex\run_egodex_adapter.py --source "F:\ego\test\add_remove_lid\0.hdf5" --output "local-data\egodex\egodex-add_remove_lid-0"
```

Convert the full test split (large; copies every MP4):

```powershell
powershell -ExecutionPolicy Bypass -File tools\adapters\egodex\convert_test_set.ps1
```

For a small preview, add `-Limit 5`. Source data and converted local bundles are ignored by Git and must not be uploaded without checking the EgoDex dataset license.
