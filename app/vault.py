"""Encrypted SQLite snapshots and a single local session."""

import base64
import hashlib
import json
import os
import secrets
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import RLock
from time import monotonic

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FORMAT = "bearing-vault-v1"
IDLE_SECONDS = 900
MAX_BYTES = 64 * 1024 * 1024
SCHEMA = Path(__file__).with_name("db_schema.sql").read_text(encoding="utf-8")


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**16, r=8, p=1, dklen=32, maxmem=128 * 1024**2)


def encode(data, key, salt):
    nonce = os.urandom(12)
    fields = (salt, nonce, AESGCM(key).encrypt(nonce, data, FORMAT.encode()))
    return json.dumps(dict(zip(("salt", "nonce", "ciphertext"),
                               [base64.b64encode(field).decode("ascii") for field in fields])) |
                      {"format": FORMAT}).encode()


def decode(blob, password):
    if len(blob) > MAX_BYTES:
        raise ValueError("Vault exceeds its size limit.")
    doc = json.loads(blob)
    if not isinstance(doc, dict) or doc.get("format") != FORMAT or set(doc) != {
        "format", "salt", "nonce", "ciphertext",
    }:
        raise ValueError("Unsupported vault.")
    salt, nonce, data = (base64.b64decode(doc[field], validate=True)
                         for field in ("salt", "nonce", "ciphertext"))
    if len(salt) != 16 or len(nonce) != 12:
        raise ValueError("Invalid vault parameters.")
    key = derive(password, salt)
    return AESGCM(key).decrypt(nonce, data, FORMAT.encode()), key, salt


def atomic_save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        pending = Path(file.name)
    try:
        with pending.open("wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        os.replace(pending, path)
    finally:
        pending.unlink(missing_ok=True)


def schema_signature(connection):
    return connection.execute(
        "SELECT type, name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()


def validate_snapshot(data):
    with closing(sqlite3.connect(":memory:")) as restored, closing(sqlite3.connect(":memory:")) as blank:
        blank.executescript(SCHEMA)
        restored.deserialize(data)
        restored.execute("PRAGMA trusted_schema=OFF")
        if schema_signature(restored) != schema_signature(blank):
            raise ValueError("Backup schema differs from this build.")
        if restored.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("Backup integrity check failed.")
        if restored.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Backup contains invalid references.")


class Vault:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = RLock()
        self.key = self.salt = self.token = None
        self.expires = self.retry_at = 0

    def acquire_file_lock(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        lockfile = self.path.with_suffix(self.path.suffix + ".lock")
        self.file_lock = lockfile.open("a+b")
        try:
            if os.name == "nt":
                import msvcrt
                self.file_lock.seek(0)
                msvcrt.locking(self.file_lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                from fcntl import LOCK_EX, LOCK_NB, flock
                flock(self.file_lock.fileno(), LOCK_EX | LOCK_NB)
        except BaseException:
            self.file_lock.close()
            raise

    def close(self):
        self.clear()
        self.file_lock.close()

    def clear(self):
        self.key = self.salt = self.token = None
        self.expires = 0

    def expire_if_idle(self):
        with self.lock:
            if self.token is not None and monotonic() >= self.expires:
                self.clear()

    def unlock(self, password):
        with self.lock:
            now = monotonic()
            if now < self.retry_at:
                raise ValueError("Wait before trying again.")
            self.retry_at = now + 3
            if not 12 <= len(password) <= 256:
                raise ValueError("Passphrase must be 12 to 256 characters.")
            if self.path.exists():
                if self.path.stat().st_size > MAX_BYTES:
                    raise ValueError("Vault exceeds its size limit.")
                data, key, salt = decode(self.path.read_bytes(), password)
                validate_snapshot(data)
            else:
                salt = os.urandom(16)
                key = derive(password, salt)
                with closing(sqlite3.connect(":memory:")) as connection:
                    connection.executescript(SCHEMA)
                    atomic_save(self.path, encode(connection.serialize(), key, salt))
            self.key, self.salt = key, salt
            self.token = secrets.token_urlsafe(32)
            self.expires = monotonic() + IDLE_SECONDS
            return self.token

    def authorize(self, token, *, refresh=True):
        with self.lock:
            now = monotonic()
            if now >= self.expires:
                self.clear()
            if not self.token or not token or not secrets.compare_digest(self.token, token):
                return False
            if refresh:
                self.expires = now + IDLE_SECONDS
            return True

    @contextmanager
    def transaction(self, *, write=False):
        from fastapi import HTTPException

        with self.lock, closing(sqlite3.connect(":memory:")) as connection:
            if self.key is None or monotonic() >= self.expires:
                self.clear()
                raise HTTPException(401, "Workspace locked.")
            envelope = json.loads(self.path.read_bytes())
            nonce = base64.b64decode(envelope["nonce"])
            encrypted = base64.b64decode(envelope["ciphertext"])
            connection.deserialize(AESGCM(self.key).decrypt(nonce, encrypted, FORMAT.encode()))
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("PRAGMA temp_store=MEMORY")
            connection.row_factory = sqlite3.Row
            with connection:
                connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield connection
            if write:
                payload = encode(connection.serialize(), self.key, self.salt)
                if len(payload) > MAX_BYTES:
                    raise HTTPException(507, "Vault size limit reached.")
                atomic_save(self.path, payload)
