"""Shared feature engineering pipeline for offline training and single-row inference."""

from __future__ import annotations

from collections import defaultdict
import json
from pathlib import Path
import re

from autogluon.tabular import TabularPredictor
import lightgbm as lgb
import numpy as np
import pandas as pd

RAW_COLS = [
    "brand",
    "model",
    "model_year",
    "milage",
    "fuel_type",
    "engine",
    "transmission",
    "ext_col",
    "int_col",
    "accident",
    "clean_title",
]

CAT_COLS = [
    "brand",
    "model",
    "fuel_type",
    "engine",
    "transmission",
    "ext_col",
    "int_col",
    "accident",
    "clean_title",
]

NOISE_COLS = ["model", "engine", "transmission", "ext_col", "int_col"]

BASE_FEATURE_COLS = RAW_COLS + [
    "Vehicle_Age",
    "Mileage_per_Year",
    "milage_with_age",
    "Mileage_per_Year_with_age",
    "Is_Luxury_Brand",
]

LUXURY_BRANDS = [
    "Mercedes-Benz",
    "BMW",
    "Audi",
    "Porsche",
    "Land",
    "Lexus",
    "Jaguar",
    "Bentley",
    "Maserati",
    "Lamborghini",
    "Rolls-Royce",
    "Ferrari",
    "McLaren",
    "Aston",
    "Maybach",
]

REFERENCE_YEAR = 2024
NOISE_THRESHOLD = 100


def _clean_str_series(series: pd.Series) -> pd.Series:
    """Normalize string values while preserving missing entries as NaN."""
    s = series.where(series.notna(), "").astype(str).str.strip()
    return s.mask(s.isin({"", "nan", "None"}), np.nan)


def _natural_key(value: str) -> list[tuple[int, int | str]]:
    """Return a case-insensitive natural sort key for alphabetical dropdown order."""
    return [(0, int(part)) if part.isdigit() else (1, part) for part in re.split(r"(\d+)", value.casefold())]


def build_vehicle_catalog(df: pd.DataFrame) -> dict[str, dict[str, list[str]]]:
    """Build an alphabetically sorted brand -> model -> engines hierarchy from real vehicle rows."""
    ignored = {"", "–", "-", "missing"}
    brands = _clean_str_series(df["brand"]).fillna("").tolist()
    models = _clean_str_series(df["model"]).fillna("").tolist()
    engines = _clean_str_series(df["engine"]).fillna("").tolist()

    bm_map: dict[str, set[str]] = defaultdict(set)
    bme_map: dict[tuple[str, str], set[str]] = defaultdict(set)

    for b, m, e in zip(brands, models, engines):
        if b in ignored or m in ignored:
            continue
        bm_map[b].add(m)
        if e not in ignored:
            bme_map[(b, m)].add(e)

    return {
        b: {
            m: sorted(bme_map[(b, m)], key=_natural_key)
            for m in sorted(bm_map[b], key=_natural_key)
        }
        for b in sorted(bm_map, key=_natural_key)
    }


def fit_lookup_stats(df: pd.DataFrame, catalog_df: pd.DataFrame | None = None) -> dict:
    """Fit age-group means, rare-category thresholds, and ordered categories on training data."""
    model_year = df["model_year"].astype("int64")
    milage = df["milage"].astype("float64")
    age = (REFERENCE_YEAR - model_year).clip(lower=1)
    mpy = milage / age

    age_df = pd.DataFrame({"age": age, "milage": milage, "mpy": mpy})
    age_milage_mean = {
        str(int(k)): float(v)
        for k, v in age_df.groupby("age")["milage"].mean().items()
    }
    age_mpy_mean = {
        str(int(k)): float(v)
        for k, v in age_df.groupby("age")["mpy"].mean().items()
    }

    frequent_categories: dict[str, list[str]] = {}
    all_categories: dict[str, list[str]] = {}
    suggestions: dict[str, list[str]] = {}

    for col in CAT_COLS:
        cleaned = _clean_str_series(df[col])
        counts = cleaned.value_counts(dropna=True)

        if col in NOISE_COLS:
            freq = sorted(counts[counts >= NOISE_THRESHOLD].index.astype(str).tolist())
            frequent_categories[col] = freq
            all_categories[col] = sorted(set(freq) | {"noise", "missing"})
        else:
            uniq = sorted(counts.index.astype(str).tolist())
            all_categories[col] = sorted(set(uniq) | {"missing"})

        limit = None if col == "brand" else 40
        suggestions[col] = sorted((str(v) for v in counts.head(limit).index.tolist()), key=_natural_key)

    return {
        "reference_year": REFERENCE_YEAR,
        "noise_threshold": NOISE_THRESHOLD,
        "luxury_brands": LUXURY_BRANDS,
        "global_milage_mean": float(milage.mean()),
        "global_mpy_mean": float(mpy.mean()),
        "age_milage_mean": age_milage_mean,
        "age_mpy_mean": age_mpy_mean,
        "frequent_categories": frequent_categories,
        "all_categories": all_categories,
        "suggestions": suggestions,
        "catalog": build_vehicle_catalog(catalog_df if catalog_df is not None else df),
    }


def transform_features(df: pd.DataFrame, stats: dict) -> pd.DataFrame:
    """Apply deterministic feature engineering and fixed category vocabularies."""
    out = df[RAW_COLS].copy()
    out["model_year"] = out["model_year"].astype("int64")
    out["milage"] = out["milage"].astype("int64")

    # Clip age >= 1 so model_year >= reference_year never produces inf.
    out["Vehicle_Age"] = (int(stats["reference_year"]) - out["model_year"]).clip(lower=1).astype("int64")
    out["Mileage_per_Year"] = (out["milage"].astype("float64") / out["Vehicle_Age"]).astype("float64")

    age_key = out["Vehicle_Age"].astype(str)
    out["milage_with_age"] = (
        age_key.map(stats["age_milage_mean"])
        .fillna(float(stats["global_milage_mean"]))
        .astype("float64")
    )
    out["Mileage_per_Year_with_age"] = (
        age_key.map(stats["age_mpy_mean"])
        .fillna(float(stats["global_mpy_mean"]))
        .astype("float64")
    )

    frequent = stats["frequent_categories"]
    all_cats = stats["all_categories"]
    luxury_set = set(stats["luxury_brands"])

    for col in CAT_COLS:
        s = _clean_str_series(out[col]).fillna("missing")
        if col == "brand":
            out["Is_Luxury_Brand"] = s.isin(luxury_set).astype("int64")
        if col in frequent:
            allowed = set(frequent[col]) | {"missing"}
            s = s.where(s.isin(allowed), "noise")
        else:
            allowed = set(all_cats[col])
            s = s.where(s.isin(allowed), "missing")
        out[col] = pd.Categorical(s, categories=all_cats[col])

    return out[BASE_FEATURE_COLS]


def load_bundle(artifacts_dir: Path, persist: bool = True) -> dict:
    """Load lookup stats, 10 LightGBM boosters, and AutoGluon deploy model."""
    stats_path = artifacts_dir / "lookup_stats.json"
    stage2_dir = artifacts_dir / "stage2_lgbm"
    deploy_dir = artifacts_dir / "deploy_model"

    if not stats_path.exists() or not stage2_dir.exists() or not deploy_dir.exists():
        raise FileNotFoundError("Artifacts not found. Run train.py first.")

    stats = json.loads(stats_path.read_text(encoding="utf-8"))
    mae_models = [lgb.Booster(model_file=str(stage2_dir / f"mae_fold{i}.txt")) for i in range(5)]
    mse_models = [lgb.Booster(model_file=str(stage2_dir / f"mse_fold{i}.txt")) for i in range(5)]
    predictor = TabularPredictor.load(str(deploy_dir))
    if persist:
        predictor.persist()

    return {
        "stats": stats,
        "mae_models": mae_models,
        "mse_models": mse_models,
        "predictor": predictor,
    }


def predict_one(raw_row: dict, bundle: dict) -> dict[str, float]:
    """Run full Stage 1 -> Stage 2 -> Stage 3 prediction for a single vehicle dict."""
    X_row = transform_features(pd.DataFrame([raw_row]), bundle["stats"])
    mae_pred = float(np.mean([m.predict(X_row)[0] for m in bundle["mae_models"]]))
    mse_pred = float(np.mean([m.predict(X_row)[0] for m in bundle["mse_models"]]))

    X_row["LGBM_MAE"] = mae_pred
    X_row["LGBM_MSE_diff"] = mse_pred - mae_pred

    price = float(bundle["predictor"].predict(X_row).iloc[0])
    return {
        "predicted_price": price,
        "lgbm_mae": mae_pred,
        "lgbm_mse_diff": mse_pred - mae_pred,
    }
