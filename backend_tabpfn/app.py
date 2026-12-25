"""FastAPI inference server for a hot-swappable TabPFN cloud model record."""

from __future__ import annotations

from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
import threading
import time
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from pipeline import load_catalog_and_suggestions, load_or_refresh_bundle, predict_one

ROOT_DIR = Path(__file__).resolve().parent
DEFAULT_MODEL_DIR = (
    Path("/app/model") if Path("/app/model").exists() else (ROOT_DIR.parent / "tabpfn_model" / "artifacts")
)
DEFAULT_DATA_DIR = (
    Path("/app/data") if Path("/app/data").exists() else (ROOT_DIR.parent / "data")
)

MODEL_DIR = Path(os.getenv("MODEL_DIR", str(DEFAULT_MODEL_DIR)))
MODEL_FILE = os.getenv("MODEL_FILE", "tabpfn_model.pkl")
MODEL_PATH = Path(os.getenv("MODEL_PATH", str(MODEL_DIR / MODEL_FILE)))
DATA_DIR = Path(os.getenv("DATA_DIR", str(DEFAULT_DATA_DIR)))
DIAGRAMS_DIR = Path(os.getenv("DIAGRAMS_DIR", str(ROOT_DIR / "diagrams")))
BACKEND_ID = os.getenv("BACKEND_ID", "tabpfn-v35")
BACKEND_NAME = os.getenv("BACKEND_NAME", "TabPFN v3.5 (Prior Labs API)")
ALLOWED_DIAGRAM_SUFFIXES = {
    ".mmd": "text/plain; charset=utf-8",
    ".drawio": "application/xml; charset=utf-8",
}

STATE_LOCK = threading.Lock()
STATE: dict[str, Any] = {
    "ready": False,
    "error": None,
    "bundle": None,
    "ui_meta": None,
}


def _refresh_state() -> None:
    """Load catalog once and hot-reload tabpfn_model.pkl when file mtime/size or token changes."""
    with STATE_LOCK:
        if STATE["ui_meta"] is None:
            STATE["ui_meta"] = load_catalog_and_suggestions(DATA_DIR)
        try:
            STATE["bundle"] = load_or_refresh_bundle(
                MODEL_PATH,
                current=STATE["bundle"],
                ui_meta=STATE["ui_meta"],
            )
            STATE["ready"] = True
            STATE["error"] = None
        except Exception:
            # Never forward client exceptions or account details to the browser.
            STATE["ready"] = False
            STATE["error"] = "Eigene Modellreferenz und TABPFN_TOKEN prüfen."


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _refresh_state()
    yield


app = FastAPI(title="Used Car Price Backend (TabPFN)", lifespan=lifespan)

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
    _refresh_state()
    bundle = STATE["bundle"] if STATE["ready"] else None
    ui_meta = STATE["ui_meta"] or {}
    best_model = (
        f"{bundle['model_version']} · {bundle['model_id'][:8]}"
        if bundle is not None
        else None
    )
    return {
        "id": BACKEND_ID,
        "name": BACKEND_NAME,
        "status": "ready" if STATE["ready"] else "not_trained",
        "error": STATE["error"],
        "currency": "USD",
        "distance_unit": "mi",
        "best_model": best_model,
        "diagrams_url": "/diagrams" if (DIAGRAMS_DIR / "manifest.json").is_file() else None,
        "suggestions": ui_meta.get("suggestions", {}),
        "catalog": ui_meta.get("catalog", {}),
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
    _refresh_state()
    if not STATE["ready"]:
        raise HTTPException(
            status_code=503,
            detail=STATE["error"] or "TabPFN model record is not loaded yet.",
        )

    bundle = STATE["bundle"]
    t0 = time.perf_counter()
    try:
        res = predict_one(payload.model_dump(), bundle)
    except Exception:
        raise HTTPException(
            status_code=502, detail="TabPFN-Anfrage fehlgeschlagen. Verbindung und Zugang prüfen."
        ) from None
    latency_ms = (time.perf_counter() - t0) * 1000.0

    return {
        "predicted_price": round(res["predicted_price"], 2),
        "currency": "USD",
        "backend_id": BACKEND_ID,
        "model_name": BACKEND_NAME,
        "latency_ms": round(latency_ms, 1),
        "details": res["details"],
    }
