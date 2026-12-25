"""Check the two local CSV files, optionally downloading missing files with Kaggle CLI."""

import argparse
import csv
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, is_zipfile

DATA = Path(__file__).resolve().parent / "data"
SOURCES = {
    "train.csv": ("competitions", "playground-series-s4e9", 188_533),
    "used_cars.csv": ("datasets", "taeefnajib/used-car-price-prediction-dataset", 4_009),
}
COLUMNS = {
    "brand", "model", "model_year", "milage", "fuel_type", "engine",
    "transmission", "ext_col", "int_col", "accident", "clean_title", "price",
}


def check(path: Path) -> int:
    required = COLUMNS | ({"id"} if path.name == "train.csv" else set())
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.reader(stream)
        header = next(rows, [])
        missing = required.difference(header)
        if missing:
            raise ValueError(f"{path.name}: Spalten fehlen: {', '.join(sorted(missing))}")
        count = 0
        for line, row in enumerate(rows, 2):
            if len(row) != len(header):
                raise ValueError(f"{path.name}: falsche Spaltenzahl in Zeile {line}")
            count += 1
    expected = SOURCES[path.name][2]
    if count != expected:
        raise ValueError(f"{path.name}: {count} Zeilen, erwartet werden {expected}. Version prüfen.")
    return count


def download(path: Path) -> None:
    command, source, _ = SOURCES[path.name]
    if not shutil.which("kaggle"):
        raise ValueError("Kaggle CLI fehlt. Installation oder manueller Download siehe data/README.md.")
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent) as tmp:
        subprocess.run(["kaggle", command, "download", source, "-f", path.name, "-p", tmp], check=True)
        csv_file = Path(tmp) / path.name
        if not csv_file.is_file():
            archive = next((p for p in Path(tmp).iterdir() if is_zipfile(p)), None)
            if archive is None:
                raise ValueError(f"{path.name} fehlt im Download.")
            with ZipFile(archive) as z:
                if path.name not in z.namelist():
                    raise ValueError(f"{path.name} fehlt im Archiv.")
                with z.open(path.name) as src, csv_file.open("xb") as dest:
                    shutil.copyfileobj(src, dest)
        check(csv_file)
        csv_file.rename(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Fehlende Dateien über Kaggle laden")
    args = parser.parse_args()
    for name in SOURCES:
        path = DATA / name
        try:
            if not path.is_file():
                if not args.download:
                    parser.error(f"data/{name} fehlt. Siehe data/README.md oder --download.")
                download(path)
            print(f"{name}: {check(path)} Zeilen, Spalten vollständig.")
        except subprocess.CalledProcessError:
            parser.error(f"{name}: Kaggle-Login und Zugriff auf die Daten prüfen. Siehe data/README.md.")
        except (OSError, ValueError, csv.Error) as exc:
            parser.error(str(exc))


if __name__ == "__main__":
    main()
