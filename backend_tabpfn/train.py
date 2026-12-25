"""Prepare the notebook split locally. Only --upload contacts Prior Labs."""

import argparse
import os
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

if __package__:
    from . import pipeline
else:
    import pipeline


def prepare(csv_path: Path):
    if not csv_path.is_file():
        raise FileNotFoundError(f"{csv_path} fehlt. Siehe data/README.md.")
    rows = pd.read_csv(csv_path, nrows=180_000)
    X = pipeline.transform_features(rows[pipeline.RAW_COLS])
    y = pd.to_numeric(rows["price"], errors="raise")
    return train_test_split(X, y, test_size=0.2, random_state=42)


def upload_and_evaluate(split, output: Path):
    """Send training and test features to the provider and save the local reference."""
    X_train, X_test, y_train, y_test = split
    pipeline.set_access_token(pipeline.resolve_token())
    model = pipeline.TabPFNRegressor(
        n_estimators=8, model_path="v3.5_default", random_state=42
    )
    output.mkdir(parents=True, exist_ok=True)
    model.fit(X_train, y_train)
    # Save the successful fit even if the subsequent evaluation fails.
    model.save_model(str(output / "tabpfn_model.pkl"))
    predictions = model.predict(X_test)
    errors = y_test.to_numpy() - predictions
    print(f"RMSE: {np.sqrt(np.mean(errors**2)):.2f} USD, MAE: {np.mean(abs(errors)):.2f} USD")
    X_test.assign(price=y_test, prediction=predictions).to_csv(
        output / "predictions.csv", sep=";", decimal=",", index=False
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upload", action="store_true", help="Daten kostenpflichtig oder gegen Kontingent an Prior Labs senden")
    args = parser.parse_args()
    try:
        split = prepare(Path(os.getenv("DATA_DIR", "/app/data")) / "train.csv")
    except FileNotFoundError as exc:
        parser.error(str(exc))
    print(f"Training: {len(split[0])}, Test: {len(split[1])}, Merkmale: {split[0].shape[1]}")
    if args.upload:
        upload_and_evaluate(split, Path(os.getenv("MODEL_DIR", "/app/model")))
    else:
        print("Lokale Prüfung abgeschlossen. Kein Upload. Siehe docs/TRAINING.md.")


if __name__ == "__main__":
    main()
