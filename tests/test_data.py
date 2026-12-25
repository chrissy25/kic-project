"""Offline checks for plain and ZIP downloads. No Kaggle credentials required."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import prepare_data as data


class DataTests(unittest.TestCase):
    def test_missing_columns(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "train.csv"
            path.write_text("model,price\nA,123\n")
            with self.assertRaisesRegex(ValueError, "Spalten"):
                data.check(path)

    def test_zip_and_plain_csv(self):
        for name, (group, ref, _) in data.SOURCES.items():
            with self.subTest(name=name), TemporaryDirectory() as tmp:
                columns = sorted(data.COLUMNS) + (["id"] if name == "train.csv" else [])
                csv_text = ",".join(columns) + "\n" + ",".join(["1"] * len(columns)) + "\n"

                def fake_cli(cmd, check):
                    self.assertTrue(check)
                    self.assertEqual(cmd[1:-1], [group, "download", ref, "-f", name, "-p"])
                    folder = Path(cmd[-1])
                    if group == "competitions":
                        with ZipFile(folder / "download.zip", "w") as z:
                            z.writestr(name, csv_text)
                    else:
                        (folder / name).write_text(csv_text)

                with patch.dict(data.SOURCES, {name: (group, ref, 1)}), \
                     patch("shutil.which", return_value="kaggle"), \
                     patch("subprocess.run", side_effect=fake_cli):
                    target = Path(tmp) / name
                    data.download(target)
                    self.assertEqual(data.check(target), 1)
