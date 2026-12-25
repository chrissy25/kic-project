"""FastAPI inference server for the pretrained LGBM + AutoGluon (Mileage_ratio) pipeline."""

from __future__ import annotations

from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
import time
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from pipeline import load_bundle, predict_one

ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", "/app/artifacts"))
DIAGRAMS_DIR = Path(os.getenv("DIAGRAMS_DIR", Path(__file__).resolve().parent / "diagrams"))
BACKEND_ID = os.getenv("BACKEND_ID", "autogluon-mileage-ratio")
BACKEND_NAME = os.getenv("BACKEND_NAME", "LGBM + AutoGluon (Mileage_ratio)")
ALLOWED_DIAGRAM_SUFFIXES = {
    ".mmd": "text/plain; charset=utf-8",
    ".drawio": "application/xml; charset=utf-8",
}

STATE: dict[str, Any] = {"ready": False, "error": None, "bundle": None}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        STATE["bundle"] = load_bundle(ARTIFACTS_DIR, persist=True)
        STATE["ready"] = True
        STATE["error"] = None
    except Exception as exc:  # Keep server reachable so /info reports diagnostic state.
        STATE["ready"] = False
        STATE["error"] = str(exc)
    yield


app = FastAPI(title="Used Car Price Backend (Mileage_ratio)", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8180", "http://127.0.0.1:8180"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class VehicleInput(BaseModel):
    brand: str = Field(..., min_length=1, max_length=100)
    model: str = Field(..., min_length=1, max_length=150)
    model_year: int = Field(..., ge=1950, le=2030)
    milage: int = Field(..., ge=0, le=2_000_000)
    fuel_type: str | None = Field(default=None, max_length=100)
    engine: str | None = Field(default=None, max_length=200)
    transmission: str | None = Field(default=None, max_length=100)
    ext_col: str | None = Field(default=None, max_length=100)
    int_col: str | None = Field(default=None, max_length=100)
    accident: str | None = Field(default=None, max_length=120)
    clean_title: str | None = Field(default=None, max_length=40)


@app.get("/info")
def get_info() -> dict[str, Any]:
    bundle = STATE["bundle"] or {}
    stats = bundle.get("stats") or {}
    predictor = bundle.get("predictor")
    return {
        "id": BACKEND_ID,
        "name": BACKEND_NAME,
        "status": "ready" if STATE["ready"] else "not_trained",
        "error": STATE["error"],
        "currency": "USD",
        "distance_unit": "mi",
        "best_model": predictor.model_best if predictor is not None else None,
        "diagrams_url": "/diagrams" if (DIAGRAMS_DIR / "manifest.json").is_file() else None,
        "suggestions": stats.get("suggestions", {}),
        "catalog": stats.get("catalog", {}),
    }


@app.get("/diagrams")
def get_diagrams_manifest() -> dict[str, Any]:
    manifest_path = DIAGRAMS_DIR / "manifest.json"
    if not manifest_path.is_file():
        raise HTTPException(status_code=404, detail="Diagram manifest not found.")
    return json.loads(manifest_path.read_text(encoding="utf-8"))


@app.get("/diagrams/{filename}")
def get_diagram_file(filename: str, download: bool = False) -> FileResponse:
    if "/" in filename or "\\" in filename:
        raise HTTPException(status_code=404, detail="Diagram file not found.")
    suffix = Path(filename).suffix.lower()
    media_type = ALLOWED_DIAGRAM_SUFFIXES.get(suffix)
    if media_type is None:
        raise HTTPException(status_code=404, detail="Diagram file not found.")

    base_dir = DIAGRAMS_DIR.resolve()
    target = (DIAGRAMS_DIR / filename).resolve()
    if target.parent != base_dir or not target.is_file():
        raise HTTPException(status_code=404, detail="Diagram file not found.")

    if download:
        return FileResponse(path=target, media_type=media_type, filename=target.name)
    return FileResponse(path=target, media_type=media_type)


@app.post("/predict")
def predict_price(payload: VehicleInput) -> dict[str, Any]:
    if not STATE["ready"]:
        raise HTTPException(
            status_code=503,
            detail=STATE["error"] or "Model artifacts are not loaded yet.",
        )

    t0 = time.perf_counter()
    res = predict_one(payload.model_dump(), STATE["bundle"])
    latency_ms = (time.perf_counter() - t0) * 1000.0

    return {
        "predicted_price": round(res["predicted_price"], 2),
        "currency": "USD",
        "backend_id": BACKEND_ID,
        "model_name": BACKEND_NAME,
        "latency_ms": round(latency_ms, 1),
        "details": {
            "mileage_ratio": round(res["mileage_ratio"], 3),
            "lgbm_mae": round(res["lgbm_mae"], 2),
            "lgbm_mse_diff": round(res["lgbm_mse_diff"], 2),
        },
    }
