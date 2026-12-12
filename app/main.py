"""Bearing local API and versioned contract routes."""

from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.api import router
from app.checkins import router as checkin_router
from app.prompts import router as prompt_router
from app.privacy import router as privacy_router
from app.briefs import router as brief_router
from app.config import CONFIG_DIR, load_foundation_config
from app.contracts import CONTRACT_VERSION, CONTRACTS
from app.ingestion.workflows import Ingestion
from app.intelligence.api import router as inference_router
from app.intelligence.config import load_intelligence_config
from app.storage import DEFAULT_DATABASE, Store

shell = APIRouter()
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app(
    db_path: Path | str = DEFAULT_DATABASE, *, today: Callable[[], date] = date.today,
    config_dir: Path | str = CONFIG_DIR,
    frontend_dir: Path | str = FRONTEND_DIR,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        application.state.foundation_config = load_foundation_config(Path(config_dir))
        application.state.intelligence = load_intelligence_config(Path(config_dir), application.state.foundation_config)
        application.state.store = Store(Path(db_path))
        application.state.store.initialize()
        application.state.ingestion = Ingestion(application.state.foundation_config["quality"])
        application.state.today = today
        yield

    application = FastAPI(title="Bearing", version=__version__, lifespan=lifespan)
    application.state.frontend_dir = Path(frontend_dir)

    @application.middleware("http")
    async def local_privacy(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/api/users"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    application.include_router(shell)
    application.include_router(privacy_router)
    application.include_router(router)
    application.include_router(inference_router)
    application.include_router(checkin_router)
    application.include_router(prompt_router)
    application.include_router(brief_router)
    assets = Path(frontend_dir) / "assets"
    if assets.is_dir():
        application.mount("/assets", StaticFiles(directory=assets), name="frontend-assets")
    licenses = Path(frontend_dir) / "font-licenses"
    if licenses.is_dir():
        application.mount("/font-licenses", StaticFiles(directory=licenses), name="font-licenses")
    return application


@shell.get("/", response_class=HTMLResponse, include_in_schema=False)
def home(request: Request):
    index = request.app.state.frontend_dir / "index.html"
    if index.is_file():
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bearing | Interface setup</title>
<style>body{font:18px/1.6 'Trebuchet MS',system-ui,sans-serif;background:#FFE8D6;color:#2E1A2F;
max-width:720px;margin:8vh auto;padding:24px}h1{font-size:48px;margin-bottom:0}
a{color:#185f55}li{margin:12px 0}small{display:block;margin-top:40px}</style>
<main><h1>Bearing</h1>
<p>A life-stage-aware women's health companion.</p>
<p>Build the interface once from the repository root, then restart Bearing:</p>
<pre>cd frontend
npm ci
npm run build</pre>
<p>The API is available while the interface is being prepared.</p>
<ul><li><a href="/docs">Explore the API</a></li>
<li><a href="/api/contracts">View the schema contracts</a></li>
<li><a href="/health">Check app health</a></li></ul>
<small>Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.</small>
</main></html>"""


@shell.get("/health")
def health():
    return {"status": "ok", "project": "Bearing", "phase": 5, "version": __version__}


@shell.get("/api/contracts")
def contract_index():
    return {"contract_version": CONTRACT_VERSION,
            "contracts": {name: f"/api/contracts/{name}" for name in CONTRACTS}}


@shell.get("/api/contracts/{name}")
def contract_schema(name: str):
    if name not in CONTRACTS:
        raise HTTPException(status_code=404, detail="Unknown contract")
    return CONTRACTS[name].model_json_schema()


app = create_app()
