"""Leakage-free 80/20 holdout evaluation to compare model backends fairly."""

from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path
import tempfile

from autogluon.tabular import TabularPredictor
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    median_absolute_error,
    r2_score,
)
from sklearn.model_selection import KFold, train_test_split


def load_dataset(data_dir: Path) -> pd.DataFrame:
    """Load competition train.csv and original used_cars.csv without test/submission files."""
    train = pd.read_csv(data_dir / "train.csv").drop(columns=["id"])
    orig = pd.read_csv(data_dir / "used_cars.csv")
    orig[["milage", "price"]] = orig[["milage", "price"]].replace(r"\D+", "", regex=True).astype("int64")
    return pd.concat([train, orig], ignore_index=True)


def load_pipeline_module(backend_dir: Path):
    """Load a backend's pipeline.py under a unique module name to avoid cache collisions."""
    mod_name = f"pipeline_{backend_dir.name}"
    spec = importlib.util.spec_from_file_location(mod_name, backend_dir / "pipeline.py")
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load pipeline.py from {backend_dir}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def fit_stage2_features(
    X_tr: pd.DataFrame, y_tr: pd.Series, X_ho: pd.DataFrame, objective: str
) -> tuple[np.ndarray, np.ndarray]:
    """Train 5-fold LightGBM on X_tr only and return (train_oof, holdout_mean)."""
    oof_tr = np.zeros(len(X_tr), dtype="float64")
    pred_ho = np.zeros(len(X_ho), dtype="float64")
    kf = KFold(n_splits=5, shuffle=True, random_state=1)
    params = {"objective": objective, "n_estimators": 1000, "random_state": 1, "verbosity": -1}

    for tr_idx, va_idx in kf.split(X_tr):
        tr_ds = lgb.Dataset(X_tr.iloc[tr_idx], label=y_tr.iloc[tr_idx])
        va_ds = lgb.Dataset(X_tr.iloc[va_idx], label=y_tr.iloc[va_idx], reference=tr_ds)
        model = lgb.train(
            params,
            tr_ds,
            valid_sets=[va_ds],
            callbacks=[lgb.early_stopping(200, verbose=False)],
        )
        oof_tr[va_idx] = model.predict(X_tr.iloc[va_idx], num_iteration=model.best_iteration)
        pred_ho += model.predict(X_ho, num_iteration=model.best_iteration) / kf.n_splits

    return oof_tr, pred_ho


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Compute regression accuracy, relative error, and hit-rate metrics."""
    assert np.all(np.isfinite(y_pred)), "Non-finite predictions encountered"
    rel_err = np.abs(y_true - y_pred) / y_true
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    w10 = float(np.mean(rel_err <= 0.10) * 100.0)
    w20 = float(np.mean(rel_err <= 0.20) * 100.0)
    assert rmse > 0 and 0.0 <= w10 <= w20 <= 100.0

    buckets = {
        "mae_under_20k": float(mean_absolute_error(y_true[y_true < 20_000], y_pred[y_true < 20_000])),
        "mae_20k_to_60k": float(
            mean_absolute_error(
                y_true[(y_true >= 20_000) & (y_true <= 60_000)],
                y_pred[(y_true >= 20_000) & (y_true <= 60_000)],
            )
        ),
        "mae_over_60k": float(mean_absolute_error(y_true[y_true > 60_000], y_pred[y_true > 60_000])),
    }

    return {
        "rmse": round(rmse, 2),
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 2),
        "median_ae": round(float(median_absolute_error(y_true, y_pred)), 2),
        "mape_pct": round(float(np.mean(rel_err) * 100.0), 2),
        "r2": round(float(r2_score(y_true, y_pred)), 5),
        "within_10pct": round(w10, 2),
        "within_20pct": round(w20, 2),
        **{k: round(v, 2) for k, v in buckets.items()},
    }


def evaluate_backend(
    backend_dir: Path, train_df: pd.DataFrame, holdout_df: pd.DataFrame, time_limit: int
) -> dict:
    """Train a backend's pipeline strictly on train_df and score on holdout_df."""
    print(f"\n=== Evaluating {backend_dir.name} (time_limit={time_limit}s) ===")
    mod = load_pipeline_module(backend_dir)

    stats = mod.fit_lookup_stats(train_df)
    X_tr = mod.transform_features(train_df, stats)
    X_ho = mod.transform_features(holdout_df, stats)
    y_tr = train_df["price"].astype("float64").reset_index(drop=True)
    y_ho = holdout_df["price"].to_numpy(dtype="float64")

    mae_tr, mae_ho = fit_stage2_features(X_tr, y_tr, X_ho, "MAE")
    mse_tr, mse_ho = fit_stage2_features(X_tr, y_tr, X_ho, "MSE")

    X_tr_ag = X_tr.copy()
    X_tr_ag["LGBM_MAE"] = mae_tr
    X_tr_ag["LGBM_MSE_diff"] = mse_tr - mae_tr
    X_tr_ag["price"] = y_tr.values

    X_ho_ag = X_ho.copy()
    X_ho_ag["LGBM_MAE"] = mae_ho
    X_ho_ag["LGBM_MSE_diff"] = mse_ho - mae_ho

    with tempfile.TemporaryDirectory(prefix=f"ag_eval_{backend_dir.name}_") as tmp_dir:
        predictor = TabularPredictor(
            label="price",
            eval_metric="rmse",
            problem_type="regression",
            path=tmp_dir,
        ).fit(
            X_tr_ag,
            presets="best_quality",
            time_limit=time_limit,
            verbosity=1,
            num_gpus=0,
            included_model_types=["GBM", "CAT"],
        )
        y_pred = predictor.predict(X_ho_ag).to_numpy(dtype="float64")
        best_model = predictor.model_best

    metrics = compute_metrics(y_ho, y_pred)
    print(f"[{backend_dir.name}] best={best_model} -> {metrics}")
    return {"backend": backend_dir.name, "best_model": best_model, "metrics": metrics}


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare pricing backends on a leakage-free holdout split.")
    backends = ["backend_autogluon", "backend_mileage_ratio"]
    parser.add_argument("--backends", nargs="+", choices=backends, default=backends)
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--time-limit", type=int, default=180)
    parser.add_argument("--holdout-ratio", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=Path("results/local.json"))
    args = parser.parse_args()

    missing = [f for f in ("train.csv", "used_cars.csv") if not (args.data_dir / f).is_file()]
    if missing:
        parser.error(f"Fehlt in {args.data_dir}: {', '.join(missing)}. Siehe data/README.md.")
    df = load_dataset(args.data_dir)
    bins = pd.qcut(df["price"], q=10, labels=False, duplicates="drop")
    train_df, holdout_df = train_test_split(
        df, test_size=args.holdout_ratio, random_state=args.seed, stratify=bins
    )
    print(f"Split: {len(train_df)} train / {len(holdout_df)} holdout (seed={args.seed})")

    results = [
        evaluate_backend(Path(name), train_df, holdout_df, args.time_limit)
        for name in args.backends
    ]

    winner_rmse = min(results, key=lambda r: r["metrics"]["rmse"])["backend"]
    winner_mae = min(results, key=lambda r: r["metrics"]["mae"])["backend"]
    summary = {
        "train_rows": len(train_df),
        "holdout_rows": len(holdout_df),
        "time_limit_sec": args.time_limit,
        "seed": args.seed,
        "winner_by_rmse": winner_rmse,
        "winner_by_mae": winner_mae,
        "results": results,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== SUMMARY (Holdout Metrics) ===")
    for r in results:
        m = r["metrics"]
        print(
            f"{r['backend']:24s} | RMSE={m['rmse']:9.2f} | MAE={m['mae']:8.2f} | "
            f"MedAE={m['median_ae']:7.2f} | MAPE={m['mape_pct']:5.2f}% | "
            f"R2={m['r2']:.5f} | ±10%={m['within_10pct']:5.2f}% | ±20%={m['within_20pct']:5.2f}%"
        )
    print(f"Winner by RMSE: {winner_rmse} | Winner by MAE: {winner_mae}")


if __name__ == "__main__":
    main()
