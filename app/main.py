"""Phase 0 read-only app. No inference or health records are collected here."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse

from app import __version__
from app.config import load_foundation_config
from app.contracts import CONTRACT_VERSION, CONTRACTS


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.foundation_config = load_foundation_config()
    yield


app = FastAPI(title="Bearing", version=__version__, lifespan=lifespan)


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def home():
    return """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bearing | Foundations</title>
<style>body{font:18px/1.6 system-ui,sans-serif;background:#f8f6f2;color:#243c38;
max-width:720px;margin:8vh auto;padding:24px}h1{font-size:48px;margin-bottom:0}
a{color:#185f55}li{margin:12px 0}small{display:block;margin-top:40px}</style>
<main><p>PHASE 0 / FOUNDATIONS</p><h1>Bearing</h1>
<p>A life-stage-aware women's health companion.</p>
<p>The foundation is running. Data capture, stage estimates and weekly plans will arrive in later phases.</p>
<ul><li><a href="/docs">Explore the API</a></li>
<li><a href="/api/contracts">View the schema contracts</a></li>
<li><a href="/health">Check app health</a></li></ul>
<small>Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.</small>
</main></html>"""


@app.get("/health")
def health():
    return {"status": "ok", "project": "Bearing", "phase": 0, "version": __version__}


@app.get("/api/contracts")
def contract_index():
    return {"contract_version": CONTRACT_VERSION,
            "contracts": {name: f"/api/contracts/{name}" for name in CONTRACTS}}


@app.get("/api/contracts/{name}")
def contract_schema(name: str):
    if name not in CONTRACTS:
        raise HTTPException(status_code=404, detail="Unknown contract")
    return CONTRACTS[name].model_json_schema()
