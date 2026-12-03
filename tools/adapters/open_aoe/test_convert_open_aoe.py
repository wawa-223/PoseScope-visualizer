import argparse
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from convert_open_aoe import ConversionError, convert


class OpenAoEAdapterTest(unittest.TestCase):
    def create_source(self, root: Path, frames: int = 4) -> Path:
        source = root / "aoe_test_p000"
        recon = source / "ego_process" / "ego_hands_reconstruction"
        annotations = source / "ego_annotation"
        recon.mkdir(parents=True)
        annotations.mkdir(parents=True)
        (source / "raw_video.mp4").write_bytes(b"test-video")
        (source / "video_info.json").write_text(json.dumps({
            "deviceInfo": {"brand": "test", "model": "camera"},
            "cameraParams": {"resolution": "1920x1080", "lensDistortion": "[]"},
        }), encoding="utf-8")
        (annotations / "ego_action_annotation.json").write_text(json.dumps([{
            "id": 1, "start_ts": "0", "end_ts": "1", "start_frame": "0", "end_frame": "4",
            "scene": "kitchen", "atomic_action": [{
                "verb": "wash", "object": "cup", "hand": "right",
                "description": "Wash a cup", "bbox": [1, 2, 30, 40], "confidence": 0.9,
            }],
        }]), encoding="utf-8")
        np.savez(recon / "hands.npz",
            pred_valid=np.ones((2, frames), dtype=np.float32),
            pred_trans=np.zeros((2, frames, 3), dtype=np.float32),
            pred_rot=np.zeros((2, frames, 3), dtype=np.float32),
            pred_trans_cam=np.zeros((2, frames, 3), dtype=np.float32),
            pred_rot_cam=np.zeros((2, frames, 3), dtype=np.float32),
            pred_hand_pose=np.zeros((2, frames, 45), dtype=np.float32),
            pred_betas=np.zeros((2, frames, 10), dtype=np.float32),
        )
        intrinsic = np.array([[800, 0, 960], [0, 800, 540], [0, 0, 1]], dtype=np.float64)
        np.savez(recon / "camera_traj.npz", cam_c2w=np.repeat(np.eye(4)[None], frames, axis=0), intrinsic=intrinsic)
        undistorted = source / "ego_process" / "ego_undistorted_video"
        visualization = recon / "visualization"
        undistorted.mkdir(parents=True)
        visualization.mkdir(parents=True)
        (undistorted / "raw_video_undistorted.mp4").write_bytes(b"undistorted-video")
        (undistorted / "undistorted_video_info.json").write_text('{"cameraParams": {}}', encoding="utf-8")
        (visualization / "hands_combined.mp4").write_bytes(b"official-hands")
        (visualization / "overview.png").write_bytes(b"overview")
        return source

    def test_converts_real_fields_without_generating_mesh_or_joints(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = self.create_source(root)
            output = root / "out"
            manifest_path = convert(argparse.Namespace(
                source=source, output=output, sequence_id=None, fps=30.0, skip_video=False,
            ))
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["source"]["dataset"], "OpenAoE-2000h")
            self.assertEqual(manifest["frameCount"], 4)
            self.assertTrue(manifest["capabilities"]["manoParameters"])
            self.assertFalse(manifest["capabilities"]["manoMesh"])
            self.assertFalse(manifest["capabilities"]["handKeypoints3D"])
            self.assertEqual((output / "video.mp4").read_bytes(), b"test-video")
            self.assertEqual((output / "video_undistorted.mp4").read_bytes(), b"undistorted-video")
            self.assertEqual((output / "hands_visualization.mp4").read_bytes(), b"official-hands")
            self.assertTrue(manifest["capabilities"]["officialHandVisualization"])
            with np.load(output / "hands.npz") as hands:
                self.assertEqual(hands["mano_pose"].shape, (4, 2, 45))
                self.assertEqual(hands["mano_translation_world"].shape, (4, 2, 3))
            actions = json.loads((output / "actions.json").read_text(encoding="utf-8"))
            self.assertEqual(actions[0]["endFrame"], 3)
            self.assertEqual(actions[0]["bbox"], [1, 2, 30, 40])

    def test_rejects_misaligned_camera_frames(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = self.create_source(root)
            recon = source / "ego_process" / "ego_hands_reconstruction"
            np.savez(recon / "camera_traj.npz", cam_c2w=np.repeat(np.eye(4)[None], 3, axis=0), intrinsic=np.eye(3))
            with self.assertRaises(ConversionError):
                convert(argparse.Namespace(source=source, output=root / "out", sequence_id=None, fps=30.0, skip_video=True))


if __name__ == "__main__":
    unittest.main()
