"""Offline pretraining script for lookup stats, 10x LightGBM, and AutoGluon (Mileage_ratio)."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil

from autogluon.tabular import TabularPredictor
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import mean_squared_error
from sklearn.model_selection import KFold

from pipeline import fit_lookup_stats, load_bundle, predict_one, transform_features


def load_original_data(data_dir: Path) -> pd.DataFrame:
    """Load real-world used_cars.csv without synthetic cross-brand noise."""
    orig = pd.read_csv(data_dir / "used_cars.csv")
    orig[["milage", "price"]] = orig[["milage", "price"]].replace(r"\D+", "", regex=True).astype("int64")
    return orig


def load_training_data(data_dir: Path) -> pd.DataFrame:
    """Load competition train.csv and original used_cars.csv without test/submission files."""
    train = pd.read_csv(data_dir / "train.csv").drop(columns=["id"])
    return pd.concat([train, load_original_data(data_dir)], ignore_index=True)


def train_stage2(
    X_base: pd.DataFrame,
    y: pd.Series,
    objective: str,
    prefix: str,
    stage2_dir: Path,
) -> np.ndarray:
    """Train 5-fold LightGBM models on X_base without nested OOF leakage."""
    oof_preds = np.zeros(len(X_base), dtype="float64")
    kf = KFold(n_splits=5, shuffle=True, random_state=1)
    rmse_scores: list[float] = []

    params = {
        "objective": objective,
        "n_estimators": 1000,
        "random_state": 1,
        "verbosity": -1,
    }

    for fold, (tr_idx, va_idx) in enumerate(kf.split(X_base)):
        X_tr, X_va = X_base.iloc[tr_idx], X_base.iloc[va_idx]
        y_tr, y_va = y.iloc[tr_idx], y.iloc[va_idx]

        tr_ds = lgb.Dataset(X_tr, label=y_tr)
        va_ds = lgb.Dataset(X_va, label=y_va, reference=tr_ds)

        model = lgb.train(
            params,
            tr_ds,
            valid_sets=[va_ds],
            callbacks=[lgb.early_stopping(200, verbose=False)],
        )
        pred = model.predict(X_va, num_iteration=model.best_iteration)
        oof_preds[va_idx] = pred

        rmse = float(np.sqrt(mean_squared_error(y_va, pred)))
        rmse_scores.append(rmse)
        print(f"[Stage 2 - {objective}] Fold {fold + 1}/5 RMSE: {rmse:.2f} (best_iter={model.best_iteration})")

        out_file = stage2_dir / f"{prefix}_fold{fold}.txt"
        model.save_model(str(out_file), num_iteration=model.best_iteration)

    print(f"[Stage 2 - {objective}] Mean OOF RMSE: {np.mean(rmse_scores):.4f}")
    return oof_preds


def run_self_test(artifacts_dir: Path, sample_row: dict) -> None:
    """Verify saved artifacts load cleanly and predict finite prices on normal & edge-case rows."""
    bundle = load_bundle(artifacts_dir, persist=False)
    edge_row = {
        "brand": "BMW",
        "model": "BrandNewUnknownModel",
        "model_year": 2024,
        "milage": 5000,
        "fuel_type": None,
        "engine": "UnknownEngineXYZ",
        "transmission": "A/T",
        "ext_col": "Blue",
        "int_col": "Black",
        "accident": None,
        "clean_title": None,
    }

    for label, raw in [("train_row0", sample_row), ("edge_2024", edge_row)]:
        res = predict_one(raw, bundle)
        price = res["predicted_price"]
        assert np.isfinite(price) and price > 0, f"Invalid prediction for {label}: {price}"
        print(
            f"[Self-Test] {label}: predicted_price={price:.2f} "
            f"(mileage_ratio={res['mileage_ratio']:.3f}, LGBM_MAE={res['lgbm_mae']:.2f})"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Pretrain Mileage_ratio used-car pricing pipeline.")
    parser.add_argument("--data-dir", type=Path, default=Path(os.getenv("DATA_DIR", "/app/data")))
    parser.add_argument("--artifacts-dir", type=Path, default=Path(os.getenv("ARTIFACTS_DIR", "/app/artifacts")))
    parser.add_argument("--time-limit", type=int, default=600)
    args = parser.parse_args()

    if args.time_limit < 1:
        parser.error("--time-limit muss positiv sein.")
    missing = [f for f in ("train.csv", "used_cars.csv") if not (args.data_dir / f).is_file()]
    if missing:
        parser.error(f"Fehlt in {args.data_dir}: {', '.join(missing)}. Siehe data/README.md.")

    args.artifacts_dir.mkdir(parents=True, exist_ok=True)
    stage2_dir = args.artifacts_dir / "stage2_lgbm"
    stage2_dir.mkdir(parents=True, exist_ok=True)

    print(f"Loading training data from {args.data_dir} ...")
    full_train = load_training_data(args.data_dir)
    orig_catalog = load_original_data(args.data_dir)
    print(f"Loaded {len(full_train)} training rows.")

    stats = fit_lookup_stats(full_train, catalog_df=orig_catalog)
    (args.artifacts_dir / "lookup_stats.json").write_text(
        json.dumps(stats, indent=2), encoding="utf-8"
    )

    X_base = transform_features(full_train, stats)
    y = full_train["price"].astype("float64")

    oof_mae = train_stage2(X_base, y, "MAE", "mae", stage2_dir)
    oof_mse = train_stage2(X_base, y, "MSE", "mse", stage2_dir)

    X_stage2 = X_base.copy()
    X_stage2["LGBM_MAE"] = oof_mae
    X_stage2["LGBM_MSE_diff"] = oof_mse - oof_mae

    ag_df = X_stage2.copy()
    ag_df["price"] = y.values

    tmp_ag = args.artifacts_dir / "_tmp_ag_train"
    if tmp_ag.exists():
        shutil.rmtree(tmp_ag)

    print(f"Training AutoGluon (time_limit={args.time_limit}s) ...")
    predictor = TabularPredictor(
        label="price",
        eval_metric="rmse",
        problem_type="regression",
        path=str(tmp_ag),
    ).fit(
        ag_df,
        presets="best_quality",
        time_limit=args.time_limit,
        verbosity=2,
        num_gpus=0,
        included_model_types=["GBM", "CAT"],
    )

    deploy_dir = args.artifacts_dir / "deploy_model"
    if deploy_dir.exists():
        shutil.rmtree(deploy_dir)

    predictor.clone_for_deployment(path=str(deploy_dir))
    shutil.rmtree(tmp_ag, ignore_errors=True)

    run_self_test(args.artifacts_dir, full_train.iloc[0].drop(labels=["price"]).to_dict())
    print(f"Done. Deployment artifacts saved to {args.artifacts_dir}")


if __name__ == "__main__":
    main()
