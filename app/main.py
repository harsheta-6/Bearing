from asyncio import CancelledError, create_task, sleep
from collections.abc import Callable
from contextlib import suppress
from sqlite3 import DatabaseError
from threading import Lock
from typing import Literal
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs

from cryptography.exceptions import InvalidTag

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.api import router
from app.checkins import router as checkin_router
from app.prompts import router as prompt_router
from app.privacy import router as privacy_router
from app.briefs import router as brief_router
from app.config import CONFIG_DIR, load_foundation_config
from app.contracts import CONTRACT_VERSION, CONTRACTS, Contract
from app.ingestion.workflows import Ingestion
from app.intelligence.api import router as inference_router
from app.intelligence.config import load_intelligence_config
from app.storage import DEFAULT_DATABASE, Store
from app.vault import Vault

shell = APIRouter()
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app(
    db_path: Path | str = DEFAULT_DATABASE, *, today: Callable[[], date] = date.today,
    config_dir: Path | str = CONFIG_DIR,
    frontend_dir: Path | str = FRONTEND_DIR,
    vault_path: Path | str | None = None, sample_only: bool = False,
) -> FastAPI:
    if vault_path is not None and sample_only:
        raise ValueError("Choose either the local vault or the sample server.")
    vault = Vault(vault_path) if vault_path is not None else None

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        application.state.foundation_config = load_foundation_config(Path(config_dir))
        application.state.intelligence = load_intelligence_config(Path(config_dir), application.state.foundation_config)
        if vault is not None:
            vault.acquire_file_lock()
            application.state.store = vault
        elif not sample_only:
            application.state.store = Store(Path(db_path))
            application.state.store.initialize()
        application.state.ingestion = Ingestion(application.state.foundation_config["quality"])
        application.state.today = today
        async def expire_vault():
            was_open = False
            while True:
                await sleep(1)
                with vault.lock:
                    vault.expire_if_idle()
                    is_open = vault.token is not None
                    if was_open and not is_open:
                        application.state.ingestion = Ingestion(application.state.foundation_config["quality"])
                    was_open = is_open

        expiry = create_task(expire_vault()) if vault else None
        try:
            yield
        finally:
            if expiry is not None:
                expiry.cancel()
                with suppress(CancelledError):
                    await expiry
                vault.close()

    application = FastAPI(title="Bearing", version=__version__, lifespan=lifespan)
    application.state.frontend_dir = Path(frontend_dir)
    application.state.sample_only = sample_only

    @application.middleware("http")
    async def local_privacy(request: Request, call_next):
        path = request.url.path
        if sample_only and path.startswith("/api/users"):
            return JSONResponse({"detail": "Only fictional samples are available."}, 404)
        if vault is not None:
            if request.url.hostname not in {"localhost", "127.0.0.1"}:
                return JSONResponse({"detail": "Vault access is local only."}, 403)
            if request.method not in {"GET", "HEAD", "OPTIONS"}:
                origin = request.headers.get("origin")
                if origin and origin != f"{request.url.scheme}://{request.url.netloc}":
                    return JSONResponse({"detail": "Cross-origin request rejected."}, 403)
            if path == "/" or path.startswith(("/api/users", "/api/vault/")):
                if not vault.authorize(request.cookies.get("bearing_vault")):
                    if path == "/":
                        return RedirectResponse("/unlock", 303, headers={"Cache-Control": "no-store"})
                    return JSONResponse({"detail": "Workspace locked. Reload and unlock to continue."},
                                        401, headers={"Cache-Control": "no-store"})
        response = await call_next(request)
        if path.startswith(("/api/users", "/unlock", "/lock")) or (vault is not None and path == "/"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "connect-src 'self'; form-action 'self'; base-uri 'self'"
        if sample_only:
            response.headers["X-Robots-Tag"] = "noindex"
        return response

    if vault is not None:
        @application.get("/api/vault/backup", include_in_schema=False)
        def encrypted_backup(request: Request):
            with vault.lock:
                if not vault.authorize(request.cookies.get("bearing_vault"), refresh=False):
                    raise HTTPException(401, "Workspace locked.")
                if not vault.path.is_file():
                    raise HTTPException(404, "No vault is available.")
                return Response(vault.path.read_bytes(), media_type="application/json", headers={
                    "Content-Disposition": 'attachment; filename="bearing-vault-backup.json"',
                    "Cache-Control": "no-store",
                })

        @application.get("/unlock", response_class=HTMLResponse, include_in_schema=False)
        def unlock_page():
            return vault_page("Enter your passphrase" if vault.path.exists() else "Create a passphrase")

        @application.post("/unlock", include_in_schema=False)
        async def unlock(request: Request):
            from starlette.concurrency import run_in_threadpool

            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > 4096:
                    return HTMLResponse(vault_page("Request too large"), status_code=413)
            try:
                password = parse_qs(body.decode("utf-8"), max_num_fields=4).get("passphrase", [""])[0]
                token = await run_in_threadpool(vault.unlock, password)
            except (ValueError, TypeError, KeyError, DatabaseError, InvalidTag):
                return HTMLResponse(vault_page("Could not unlock. Check your passphrase and wait a few seconds."),
                                    status_code=401)
            response = RedirectResponse("/", 303)
            response.set_cookie("bearing_vault", token, httponly=True, samesite="strict",
                                secure=request.url.scheme == "https")
            return response

        @application.get("/lock", response_class=HTMLResponse, include_in_schema=False)
        def lock_page():
            return """<!doctype html><title>Lock Bearing</title><h1>Lock Bearing</h1>
                <form method="post"><button>Lock workspace</button></form>"""

        @application.post("/lock", include_in_schema=False)
        def lock(request: Request):
            with vault.lock:
                if vault.authorize(request.cookies.get("bearing_vault"), refresh=False):
                    vault.clear()
                    request.app.state.ingestion = Ingestion(request.app.state.foundation_config["quality"])
            response = RedirectResponse("/unlock", 303)
            response.delete_cookie("bearing_vault")
            return response
    elif not sample_only:
        @application.get("/unlock", include_in_schema=False)
        def resume_workspace():
            return RedirectResponse("/", 303, headers={"Cache-Control": "no-store"})

    if sample_only:
        feedback_counts = {"clear": 0, "unclear": 0}
        feedback_lock = Lock()

        @application.post("/api/demo/feedback", status_code=204)
        def sample_feedback(body: SampleFeedback):
            with feedback_lock:
                feedback_counts[body.answer] += 1

    application.include_router(shell)
    if not sample_only:
        application.include_router(privacy_router)
        application.include_router(router)
        application.include_router(checkin_router)
        application.include_router(prompt_router)
    application.include_router(inference_router)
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


def vault_page(heading: str) -> str:
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Bearing workspace</title><style>body{{background:#ffe8d6;color:#2e1a2f;font:1rem system-ui;
    max-width:34rem;margin:12vh auto;padding:1rem}} button,input{{min-height:44px;font:inherit}}</style>
    <main><h1>{heading}</h1><p>Use fictional data. Keep your passphrase with your encrypted backup.</p>
    <form method="post" action="/unlock"><label>Passphrase <input type="password" name="passphrase"
    required minlength="12" maxlength="256"></label> <button>Open workspace</button></form></main></html>"""


class SampleFeedback(Contract):
    answer: Literal["clear", "unclear"]


@shell.get("/api/runtime", include_in_schema=False)
def runtime(request: Request):
    sample_only = request.app.state.sample_only
    store = getattr(request.app.state, "store", None)
    vault = isinstance(store, Vault)
    return JSONResponse({
        "sample_only": sample_only, "vault": vault,
        "locked": vault and not store.authorize(request.cookies.get("bearing_vault"), refresh=False),
    }, headers={"Cache-Control": "no-store"})


@shell.get("/health")
def health():
    return {"status": "ok", "project": "Bearing", "version": __version__}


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
