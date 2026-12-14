from datetime import date
import json
import runpy
import sqlite3

import pytest
from cryptography.exceptions import InvalidTag
from fastapi.testclient import TestClient

from app.ingestion.dates import readings
from app.main import create_app
from app.vault import decode, validate_snapshot
from scripts.vault_backup import main as backup_command

PASSPHRASE = "fictional test passphrase"


def test_default_launch_opens_local_workspace_without_passphrase(tmp_path, monkeypatch):
    def check_server(app, *, host, **options):
        assert host == "127.0.0.1"
        with TestClient(app, base_url="http://127.0.0.1") as client:
            assert client.get("/", follow_redirects=False).status_code == 200
            assert not client.get("/api/runtime").json()["vault"]
            assert client.get("/unlock", follow_redirects=False).headers["location"] == "/"

    monkeypatch.setattr("app.storage.DEFAULT_DATABASE", tmp_path / "records.db")
    monkeypatch.setattr("uvicorn.run", check_server)
    monkeypatch.setattr("sys.argv", ["app"])
    runpy.run_module("app.__main__", run_name="__main__")


def test_vault_unlock_write_lock_and_reopen(tmp_path, monkeypatch):
    path = tmp_path / "records.vault"
    now = [100.0]
    monkeypatch.setattr("app.vault.monotonic", lambda: now[0])
    app = create_app(vault_path=path, today=lambda: date(2026, 12, 14))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        assert client.post("/api/users", json={}).status_code == 401
        assert client.get("/api/vault/backup").status_code == 401
        assert client.get("/", follow_redirects=False).headers["location"] == "/unlock"
        assert client.post("/unlock", data={"passphrase": PASSPHRASE},
                           headers={"origin": "https://other.invalid"}).status_code == 403
        assert client.post("/unlock", data={"passphrase": PASSPHRASE}, follow_redirects=False).status_code == 303
        profile = client.post("/api/users", json={"consent": True, "consent_version": "test",
                                                  "dob": "2000-01-01", "nickname": "Secret fixture"})
        assert profile.status_code == 201, profile.text
        root = "/api/users/" + profile.json()["user"]["id"]
        assert b"Secret fixture" not in path.read_bytes()
        assert client.get(root).is_success
        exported = client.get("/api/vault/backup")
        assert exported.content == path.read_bytes()
        assert exported.headers["cache-control"] == "no-store"
        assert "connect-src 'self'" in exported.headers["content-security-policy"]
        assert "attachment;" in exported.headers["content-disposition"]
        assert b"Secret fixture" not in exported.content
        preview = client.post(root + "/imports/text/preview", json={
            "text": "3 de febrero de 2026: empezó mi período\n10 août 2026: mes règles ont commencé",
            "regional_order": "day_first",
        })
        assert preview.is_success
        assert [row["event"]["event_date"] for row in preview.json()["proposed_events"]] == [
            "2026-02-03", "2026-08-10",
        ]
        assert client.post("/lock", follow_redirects=False).status_code == 303
        assert client.get(root).status_code == 401
        assert client.get("/api/vault/backup").status_code == 401
        now[0] += 4
        assert client.post("/unlock", data={"passphrase": "incorrect passphrase"}).status_code == 401
        assert client.post("/unlock", data={"passphrase": PASSPHRASE}).status_code == 401
        now[0] += 4
        assert client.post("/unlock", data={"passphrase": PASSPHRASE}, follow_redirects=False).status_code == 303
        assert client.get(root).json()["user"]["nickname"] == "Secret fixture"
        now[0] += 901
        assert client.get(root).status_code == 401
    restored = tmp_path / "another.vault"
    backup = tmp_path / "backup.json"
    monkeypatch.setattr("getpass.getpass", lambda _: PASSPHRASE)
    monkeypatch.setattr("sys.argv", ["vault_backup", "export", str(path), str(backup)])
    backup_command()
    monkeypatch.setattr("sys.argv", ["vault_backup", "restore", str(restored), str(backup)])
    backup_command()
    with TestClient(create_app(vault_path=restored), base_url="http://127.0.0.1") as client:
        assert client.post("/unlock", data={"passphrase": PASSPHRASE}, follow_redirects=False).status_code == 303
        assert client.get(root).json()["user"]["nickname"] == "Secret fixture"
    envelope = json.loads(restored.read_bytes())
    envelope["ciphertext"] = ("A" if envelope["ciphertext"][0] != "A" else "B") + envelope["ciphertext"][1:]
    corrupted = tmp_path / "corrupted.json"
    corrupted.write_text(json.dumps(envelope), encoding="utf-8")
    with pytest.raises(InvalidTag):
        decode(corrupted.read_bytes(), PASSPHRASE)
    old = restored.read_bytes()
    monkeypatch.setattr("sys.argv", ["vault_backup", "restore", str(restored), str(corrupted),
                                       "--replace", "--previous", str(tmp_path / "previous.json")])
    with pytest.raises(SystemExit):
        backup_command()
    assert restored.read_bytes() == old
    with sqlite3.connect(":memory:") as db:
        db.execute("CREATE TABLE unrelated(id TEXT)")
        with pytest.raises(ValueError, match="schema"):
            validate_snapshot(db.serialize())


def test_sample_mode_has_no_local_database(tmp_path):
    database = tmp_path / "sample.db"
    with TestClient(create_app(db_path=database, sample_only=True)) as client:
        assert client.get("/api/runtime").json() == {"sample_only": True, "vault": False, "locked": False}
        assert client.post("/api/users", json={}).status_code == 404
        assert client.get("/api/users/123/brief.pdf").status_code == 404
        assert client.post("/api/demo/inference", json={"scenario": "hero"}).is_success
        assert client.get("/api/demo/brief.pdf?scenario=hero").is_success
        assert client.post("/api/demo/feedback", json={"answer": "clear"}).status_code == 204
        assert client.post("/api/demo/feedback", json={"answer": "free text"}).status_code == 422
    assert not database.exists()


@pytest.mark.parametrize("text,expected", [
    ("3 de febrero de 2026", date(2026, 2, 3)),
    ("10 août 2026", date(2026, 8, 10)),
    ("ayer", date(2026, 12, 13)),
    ("hier", date(2026, 12, 13)),
])
def test_spanish_and_french_dates(text, expected):
    assert readings(text, date(2026, 12, 14))[0].day == expected


def test_fictional_meal_preview_and_soy_exclusion(tmp_path):
    with TestClient(create_app(sample_only=True, db_path=tmp_path / "demo.db")) as client:
        path = "/api/demo/meal-preview"
        adolescent = client.get(path, params={"scenario": "adolescent"}).json()
        assert adolescent["focus"] == "Iron-rich meals"
        assert len(adolescent["meals"]) == 7
        assert len({meal["title"] for meal in adolescent["meals"] + adolescent["swaps"]}) == 38
        assert adolescent["review_status"] == "pending"
        assert all(not ch.isdigit() for ch in " ".join(adolescent["movement"]))
        hero = client.get(path).json()
        assert hero["focus"] == "Bone and muscle"
        assert "calcium-set tofu" in hero["shopping"]
        assert len(hero["meals"] + hero["swaps"]) == 42
        soy_free = client.get(path, params={"exclude_soy": "true"}).json()
        assert all("tofu" not in meal["title"].lower() for meal in soy_free["meals"] + soy_free["swaps"])
        assert sum(hero["shopping"].values()) == sum(
            sum(meal["ingredients"].values()) for meal in hero["meals"]
        )
        assert client.get(path, params={"scenario": "sparse"}).status_code == 422
