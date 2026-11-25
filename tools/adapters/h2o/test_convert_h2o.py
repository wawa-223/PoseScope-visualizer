import argparse
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from convert_h2o import convert


def write_row(path: Path, values) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(" ".join(map(str, values)), encoding="utf-8")


class H2OAdapterTest(unittest.TestCase):
    def test_converts_aligned_synthetic_sequence_without_video(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "subject1" / "h1" / "0" / "cam4"
            output = root / "out"
            for index, action in enumerate((0, 5, 5)):
                stem = f"{index:06d}"
                image = source / "rgb256" / f"{stem}.png"
                image.parent.mkdir(parents=True, exist_ok=True)
                image.write_bytes(b"\x89PNG\r\n\x1a\n" + (13).to_bytes(4, "big") + b"IHDR" + (455).to_bytes(4, "big") + (256).to_bytes(4, "big"))
                write_row(source / "hand_pose" / f"{stem}.txt", np.arange(128))
                write_row(source / "hand_pose_MANO" / f"{stem}.txt", np.arange(124))
                write_row(source / "cam_pose" / f"{stem}.txt", np.eye(4).reshape(-1))
                write_row(source / "obj_pose" / f"{stem}.txt", np.arange(64))
                write_row(source / "obj_pose_RT" / f"{stem}.txt", np.arange(17))
                write_row(source / "action_label" / f"{stem}.txt", [action])
                write_row(source / "verb_label" / f"{stem}.txt", [0 if action == 0 else 1])
            write_row(source / "cam_intrinsics.txt", [100, 100, 50, 50, 455, 256])

            manifest_path = convert(argparse.Namespace(
                source=source, output=output, sequence_id="synthetic-test", fps=30.0,
                start_frame=0, end_frame=None, skip_video=True,
            ))

            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["frameCount"], 3)
            self.assertFalse(manifest["isSyntheticDemo"])
            self.assertTrue(manifest["capabilities"]["mano"])
            # NpzFile keeps the underlying zip handle open. Use a context manager
            # so Windows can remove the temporary directory after the test.
            with np.load(output / "hands.npz") as hands:
                self.assertEqual(hands["keypoints3d"].shape, (3, 2, 21, 3))
                self.assertEqual(hands["mano_pose"].shape, (3, 2, 48))
            actions = json.loads((output / "actions.json").read_text(encoding="utf-8"))
            self.assertEqual([(x["startFrame"], x["endFrame"]) for x in actions], [(0, 0), (1, 2)])


if __name__ == "__main__":
    unittest.main()
