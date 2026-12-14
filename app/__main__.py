"""Run Bearing locally, optionally with an isolated evaluation database."""

import argparse
from pathlib import Path

import uvicorn

from app.main import create_app
from app.storage import DEFAULT_DATABASE

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, help="Use plaintext SQLite for fictional development data")
    parser.add_argument("--vault", type=Path, help="Open a separate passphrase-protected vault")
    parser.add_argument("--public-samples", action="store_true", help="Serve fictional examples only")
    parser.add_argument("--bind-public", action="store_true", help="Bind the sample server on all interfaces")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if args.vault and (args.public_samples or args.database):
        parser.error("Use a separate vault path with local mode.")
    if args.bind_public and not args.public_samples:
        parser.error("--bind-public requires --public-samples.")
    vault_path = args.vault
    if not args.public_samples and args.database is None and vault_path is None:
        vault_path = DEFAULT_DATABASE.with_suffix(".vault")
    uvicorn.run(create_app(args.database or DEFAULT_DATABASE, vault_path=vault_path, sample_only=args.public_samples),
                host="0.0.0.0" if args.bind_public else "127.0.0.1",
                port=args.port, access_log=False)
