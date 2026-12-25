"""Shared feature pipeline and hot-swappable TabPFN cloud model loader."""

from __future__ import annotations

from collections import defaultdict
import json
import os
from pathlib import Path
import re
from typing import Any

from dotenv import load_dotenv
import numpy as np
import pandas as pd

os.environ.setdefault("TABPFN_CLIENT_API_URL", "https://api.priorlabs.ai")

from tabpfn_client import TabPFNRegressor, set_access_token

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

TEXT_FEATURE_COLS = [
    "brand",
    "model",
    "fuel_type",
    "ext_col",
    "int_col",
    "clean_title",
    "direct_injection",
    "valvetype",
]

INT_FEATURE_COLS = [
    "milage",
    "transmissiontype",
    "accidents",
    "brandtype",
    "car_age",
]

FLOAT_FEATURE_COLS = [
    "horsepower",
    "volume",
    "cylinder",
    "vol_per_cylinder",
    "horsepower_per_vol",
    "horsepower_per_cylinder",
    "miles_per_year",
]

FEATURES = [
    "brand",
    "model",
    "milage",
    "fuel_type",
    "ext_col",
    "int_col",
    "clean_title",
    "horsepower",
    "volume",
    "cylinder",
    "direct_injection",
    "valvetype",
    "transmissiontype",
    "accidents",
    "brandtype",
    "car_age",
    "vol_per_cylinder",
    "horsepower_per_vol",
    "horsepower_per_cylinder",
    "miles_per_year",
]

EXOTIC_BRANDS = [
    "McLaren",
    "Ferrari",
    "Maybach",
    "Rolls-Royce",
    "Bentley",
    "Aston",
    "Bugatti",
    "Lexus",
    "Maserati",
    "Lamborghini",
    "Porsche",
]

LUXUS_BRANDS = [
    "Mercedes-Benz",
    "Tesla",
    "Audi",
    "Jaguar",
    "Cadillac",
    "BMW",
    "Hummer",
    "Polestar",
]

BRAND_MAP = {**{b: 2 for b in EXOTIC_BRANDS}, **{b: 1 for b in LUXUS_BRANDS}}

REFERENCE_YEAR = 2026

PATTERN_HORSEPOWER = r"\d+\.\d*HP"
PATTERN_VOLUME = r"\d+\.\d*\s*L[iter]*"
PATTERN_CYLINDER = r"V?\d+\s+[Cc]ylinder"
PATTERN_DIRECTINJECT = r"(?i)\w*di\b"
PATTERN_VALVE = r"\w*OH\w*"
PATTERN_TRANSMISSION = r"A[\/]*T|Automatic|Dual\s+Shift|CVT|\S*F"

_DOTENV_LOADED = False


def _clean_str_series(series: pd.Series) -> pd.Series:
    """Normalize string values while preserving missing entries as NaN."""
    s = series.where(series.notna(), "").astype(str).str.strip()
    return s.mask(s.isin({"", "nan", "None"}), np.nan)


def _natural_key(value: str) -> list[tuple[int, int | str]]:
    """Return a case-insensitive natural sort key for alphabetical dropdown order."""
    return [
        (0, int(part)) if part.isdigit() else (1, part)
        for part in re.split(r"(\d+)", value.casefold())
    ]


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


def load_catalog_and_suggestions(data_dir: Path) -> dict[str, Any]:
    """Load dropdown suggestions and cascading vehicle catalog from used_cars.csv."""
    orig_path = data_dir / "used_cars.csv"
    if not orig_path.is_file():
        return {"catalog": {}, "suggestions": {}}

    df = pd.read_csv(orig_path)
    suggestions: dict[str, list[str]] = {}
    for col in CAT_COLS:
        cleaned = _clean_str_series(df[col])
        counts = cleaned.value_counts(dropna=True)
        limit = None if col == "brand" else 40
        suggestions[col] = sorted(
            (str(v) for v in counts.head(limit).index.tolist()), key=_natural_key
        )

    return {
        "catalog": build_vehicle_catalog(df),
        "suggestions": suggestions,
    }


def _first_match(series: pd.Series, pattern: str) -> pd.Series:
    """Return the first regex match per row or NaN if no match exists."""
    return series.str.findall(pattern).apply(
        lambda x: x[0] if isinstance(x, list) and x else np.nan
    )


def transform_features(df: pd.DataFrame) -> pd.DataFrame:
    """Apply the exact 20-feature transformation from tabpfn_model/cars.ipynb (without price)."""
    out = pd.DataFrame(index=df.index)

    for col in (
        "brand",
        "model",
        "fuel_type",
        "engine",
        "transmission",
        "ext_col",
        "int_col",
        "accident",
        "clean_title",
    ):
        out[col] = _clean_str_series(df[col])

    model_year = df["model_year"].astype("int64")
    out["milage"] = df["milage"].astype("int64")

    engine = out["engine"].astype("object")
    transmission = out["transmission"].astype("object")

    hp_raw = _first_match(engine, PATTERN_HORSEPOWER).apply(
        lambda x: x.replace("HP", "").strip() if isinstance(x, str) else np.nan
    )
    vol_raw = _first_match(engine, PATTERN_VOLUME).apply(
        lambda x: x.replace("Liter", "").replace("L", "").strip()
        if isinstance(x, str)
        else np.nan
    )
    cyl_raw = _first_match(engine, PATTERN_CYLINDER).apply(
        lambda x: x.replace("V", "").replace("Cylinder", "").replace("cylinder", "").strip()
        if isinstance(x, str)
        else np.nan
    )
    di_raw = _first_match(engine, PATTERN_DIRECTINJECT).apply(
        lambda x: x.upper() if isinstance(x, str) else np.nan
    )
    valve_raw = _first_match(engine, PATTERN_VALVE)

    out["horsepower"] = pd.to_numeric(hp_raw, errors="coerce")
    out["volume"] = pd.to_numeric(vol_raw, errors="coerce").replace(0, np.nan)
    out["cylinder"] = pd.to_numeric(cyl_raw, errors="coerce").replace(0, np.nan)
    out["direct_injection"] = di_raw
    out["valvetype"] = valve_raw

    out["transmissiontype"] = transmission.str.findall(PATTERN_TRANSMISSION).apply(
        lambda x: 1 if isinstance(x, list) and x else 0
    )
    out["accidents"] = out["accident"].apply(lambda x: 0 if x == "None reported" else 1)
    out["brandtype"] = out["brand"].map(BRAND_MAP).fillna(0)

    out["car_age"] = (REFERENCE_YEAR - model_year).clip(lower=1)
    out["vol_per_cylinder"] = out["volume"] / out["cylinder"]
    out["horsepower_per_vol"] = out["horsepower"] / out["volume"]
    out["horsepower_per_cylinder"] = out["horsepower"] / out["cylinder"]
    out["miles_per_year"] = out["milage"].astype("float64") / out["car_age"]

    for col in TEXT_FEATURE_COLS:
        out[col] = out[col].astype("object")
    for col in INT_FEATURE_COLS:
        out[col] = out[col].astype("int64")
    for col in FLOAT_FEATURE_COLS:
        out[col] = out[col].astype("float64")

    return out[FEATURES]


def resolve_token() -> str:
    """Resolve the Prior Labs API token from environment or local .env file."""
    global _DOTENV_LOADED
    if not _DOTENV_LOADED:
        load_dotenv()
        _DOTENV_LOADED = True

    token = (os.getenv("TABPFN_TOKEN") or os.getenv("TABPFN_ACCESS_TOKEN") or "").strip()
    if not token:
        raise RuntimeError("TABPFN_TOKEN fehlt (bitte in .env setzen).")
    return token


def load_or_refresh_bundle(
    model_path: Path,
    current: dict[str, Any] | None = None,
    ui_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Load tabpfn_model.pkl metadata and reload automatically when the file or token changes."""
    token = resolve_token()
    if not model_path.is_file():
        raise FileNotFoundError(f"Modelldatei nicht gefunden: {model_path}")

    st = model_path.stat()
    sig = (st.st_mtime_ns, st.st_size, token)
    if current is not None and current.get("sig") == sig:
        return current

    record = json.loads(model_path.read_text(encoding="utf-8"))
    if record.get("fit_status") != "completed":
        raise ValueError(
            f"Modell in {model_path.name} ist nicht abgeschlossen "
            f"(fit_status={record.get('fit_status')!r})."
        )

    set_access_token(token)
    # Validate record schema and task compatibility without making a network request.
    TabPFNRegressor.load_model(record)

    params = record.get("params") or {}
    return {
        "sig": sig,
        "record": record,
        "model_id": str(record.get("model_id", "")),
        "model_version": str(params.get("model_path") or "TabPFN"),
        "n_train_rows": record.get("n_train_rows"),
        "ui_meta": ui_meta or {"catalog": {}, "suggestions": {}},
    }


def _format_engine_details(row: pd.Series) -> str:
    """Format parsed engine metrics for the UI details list."""
    parts: list[str] = []
    if pd.notna(row["horsepower"]):
        parts.append(f"{row['horsepower']:.0f} HP")
    if pd.notna(row["volume"]):
        parts.append(f"{row['volume']:.1f} L")
    if pd.notna(row["cylinder"]):
        parts.append(f"{row['cylinder']:.0f} Zyl.")
    return " · ".join(parts) if parts else "– (kein Verbrenner-Match)"


def predict_one(raw_row: dict[str, Any], bundle: dict[str, Any]) -> dict[str, Any]:
    """Run feature transformation and a single-row TabPFN cloud prediction."""
    X_row = transform_features(pd.DataFrame([raw_row]))

    # Deep-copy record per request so concurrent calls never share _pending_predict state.
    estimator = TabPFNRegressor.load_model(bundle["record"])
    price = float(estimator.predict(X_row)[0])
    if not np.isfinite(price):
        raise RuntimeError("Ungültige Vorhersage von TabPFN erhalten.")

    model_id = bundle["model_id"]
    short_id = f"{model_id[:8]}…" if len(model_id) > 8 else model_id

    return {
        "predicted_price": price,
        "details": {
            "TabPFN Model-ID": short_id,
            "Motor-Parsing": _format_engine_details(X_row.iloc[0]),
            "Laufleistung / Jahr": round(float(X_row["miles_per_year"].iloc[0]), 1),
        },
    }
