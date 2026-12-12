"""Run Bearing locally, optionally with an isolated evaluation database."""

import argparse
from pathlib import Path

import uvicorn

from app.main import create_app
from app.storage import DEFAULT_DATABASE

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    uvicorn.run(create_app(args.database), host="127.0.0.1", port=args.port, access_log=False)
