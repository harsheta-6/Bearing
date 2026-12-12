from datetime import date

from fastapi.testclient import TestClient

from app import __version__
from app.main import create_app


def test_built_interface_and_assets_do_not_swallow_api_routes(tmp_path):
    front = tmp_path / "dist"
    (front / "assets").mkdir(parents=True)
    (front / "index.html").write_text('<html><div id="root">Bearing interface</div></html>')
    (front / "assets" / "app-test.js").write_text("export const bearing = true;")
    with TestClient(create_app(tmp_path / "app.db", frontend_dir=front)) as client:
        assert "Bearing interface" in client.get("/").text
        assert client.get("/").headers["cache-control"] == "no-cache"
        asset = client.get("/assets/app-test.js")
        assert asset.status_code == 200 and "bearing" in asset.text
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/api/missing").status_code == 404
        assert client.get("/health").json() == {"status": "ok", "project": "Bearing", "version": __version__}
        assert len(client.get("/api/contracts").json()["contracts"]) == 11
        assert client.get("/docs").status_code == 200
        assert client.get("/app/main.py").status_code == 404


def test_api_still_runs_before_interface_is_built(tmp_path):
    with TestClient(create_app(tmp_path / "app.db", frontend_dir=tmp_path / "missing")) as client:
        assert "npm run build" in client.get("/").text
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/health").status_code == 200


def test_unknown_csv_headers_can_be_mapped_without_any_preview_writes(tmp_path):
    with TestClient(create_app(tmp_path / "app.db", today=lambda: date(2026, 12, 10))) as client:
        created = client.post("/api/users", json={
            "consent": True, "consent_version": "mapping-test", "nickname": "Synthetic mapping test",
            "dob": "1981-01-01", "period_status": "menstruating", "pregnancy_status": "not_pregnant",
        })
        route = "/api/users/" + created.json()["user"]["id"]
        body = {"filename": "custom.csv", "text": '"Date, recalled",Memo\n2026-10-01,first\n2026-11-01,next\n'}
        failed = client.post(route + "/imports/csv/preview", json=body)
        assert failed.status_code == 422
        assert failed.json()["detail"]["headers"] == ["Date, recalled", "Memo"]
        assert client.get(route + "/timeline").json()["events"] == []
        mapped = client.post(route + "/imports/csv/preview", json=body | {
            "mapping": {"date": "Date, recalled", "notes": "Memo"},
        })
        assert mapped.status_code == 200 and mapped.json()["report"]["rows_ok"] == 2
        assert client.get(route + "/timeline").json()["events"] == []
