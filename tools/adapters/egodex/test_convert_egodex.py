import argparse
import json
import tempfile
import unittest
from pathlib import Path

import h5py
import numpy as np

from convert_egodex import BODY_JOINTS, hand_names, convert


class EgoDexAdapterTest(unittest.TestCase):
    def test_converts_real_schema_without_inventing_mano(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "task" / "0.hdf5"
            source.parent.mkdir()
            frames = 3
            identity = np.repeat(np.eye(4, dtype=np.float32)[None], frames, axis=0)
            with h5py.File(source, "w") as file:
                file.create_dataset("camera/intrinsic", data=np.array([[700, 0, 960], [0, 700, 540], [0, 0, 1]], np.float32))
                file.create_dataset("transforms/camera", data=identity)
                for name in [*hand_names("left"), *hand_names("right"), *BODY_JOINTS]:
                    file.create_dataset(f"transforms/{name}", data=identity)
                    file.create_dataset(f"confidences/{name}", data=np.ones(frames, np.float32))
                file.attrs["task"] = "Test Task"
                file.attrs["llm_description"] = "Do the test task."
                file.attrs["llm_type"] = "one-way"
            output = root / "bundle"
            manifest_path = convert(argparse.Namespace(source=source, output=output, sequence_id=None, split="test", fps=30.0, skip_video=True, copy_video=False))
            manifest = json.loads(manifest_path.read_text("utf-8"))
            self.assertTrue(manifest["capabilities"]["handKeypoints3D"])
            self.assertTrue(manifest["capabilities"]["bodyPose"])
            self.assertFalse(manifest["capabilities"]["mano"])
            with np.load(output / "hands.npz") as hands:
                self.assertEqual(hands["keypoints3d"].shape, (frames, 2, 21, 3))
                self.assertEqual(hands["confidence"].shape, (frames, 2, 21))


if __name__ == "__main__":
    unittest.main()
