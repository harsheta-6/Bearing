from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

TODAY = date(2026, 12, 1)
SYNTHETIC = Path(__file__).resolve().parent.parent / "data" / "synthetic"
PROFILE = {
    "consent": True,
    "consent_version": "ingestion-demo",
    "nickname": "Synthetic test profile",
    "dob": "1998-12-01",
    "period_status": "menstruating",
    "pregnancy_status": "not_pregnant",
}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "bearing.db", today=lambda: TODAY)) as api:
        yield api


def onboard(api, **updates):
    response = api.post("/api/users", json=PROFILE | updates)
    assert response.status_code == 201, response.text
    return "/api/users/" + response.json()["user"]["id"]


def preview(api, user, kind, fields):
    response = api.post(f"{user}/imports/{kind}/preview", json=fields)
    assert response.status_code == 200, response.text
    return response.json()


def confirm(api, user, proposal, **updates):
    body = {"preview_id": proposal["id"], "confirmed": True} | updates
    return api.post(f"{user}/imports/confirm", json=body)


def log(api, user, day, kind="period_start", **payload):
    response = api.post(f"{user}/events", json={
        "type": kind, "event_date": day, "payload_json": payload,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_onboarding_consent_exact_age_scope_and_declarations(client):
    assert client.post("/api/users", json=PROFILE | {"consent": False}).status_code == 422
    assert client.post("/api/users", json=PROFILE | {"dob": "2026-12-02"}).status_code == 422
    underage = client.post("/api/users", json=PROFILE | {"dob": "2013-12-02"})
    assert underage.status_code == 200
    assert underage.json()["user"] is None
    assert underage.json()["scope_reasons"] == ["under_13"]
    adolescent = onboard(client, dob="2013-12-01", medication_context=["unknown"])
    profile = client.get(adolescent).json()
    assert profile["age"] == 13 and profile["user"]["adolescent_mode"]
    assert profile["reliability_hints"] == ["medication_status_unknown"]
    assert {context["valid_from"] for context in profile["contexts"]} == {TODAY.isoformat()}
    adult = onboard(client, dob="2008-12-01", medication_context=["copper_iud", "hormone_therapy"])
    profile = client.get(adult).json()
    assert profile["age"] == 18 and not profile["user"]["adolescent_mode"]
    assert set(profile["reliability_hints"]) == {"hormonal_medication_declared", "copper_iud_declared"}
    blocked = onboard(client, pregnancy_status="postpartum", period_status="stopped_12_months",
                      surgery_context=["hysterectomy"], last_period_start="2025-09-01")
    assert set(client.get(blocked).json()["scope_reasons"]) == {
        "postpartum", "stopped_12_months", "hysterectomy",
    }
    assert client.post(f"{blocked}/events", json={"type": "period_start", "event_date": "2026-11-01"}).status_code == 403
    assert client.get(f"{blocked}/timeline").json()["events"] == []


def test_starts_csv_mapping_encoding_dates_and_row_accounting(client):
    user = onboard(client)
    raw = (
        "When;Remarks\r\n2026-03-01;café\r\n2026-03-01;café\r\n2026-03-01;different\r\n"
        "02/03/2026;ambiguous\r\n13/04/2026;clear\r\n2026-12-02;future\r\n"
        "2026-02-30;invalid\r\n;\r\n2026-10-30;outlier\r\n"
    ).encode("cp1252")
    fields = {"filename": "starts.csv", "base64_data": b64encode(raw).decode()}
    missing_mapping = client.post(f"{user}/imports/csv/preview", json=fields)
    assert missing_mapping.status_code == 422
    assert missing_mapping.json()["detail"]["code"] == "csv_date_mapping_required"
    assert missing_mapping.json()["detail"]["headers"] == ["When", "Remarks"]
    fields["mapping"] = {"date": "When", "notes": "Remarks"}
    proposed = preview(client, user, "csv", fields)
    assert proposed["encoding"] == "cp1252" and proposed["delimiter"] == ";"
    assert proposed["csv_shape"] == "starts"
    report = proposed["report"]
    assert (report["rows_read"], report["rows_ok"], report["dupes_removed"], report["rejected"]) == (9, 4, 1, 4)
    assert report["flagged"] <= report["rows_ok"]
    assert {"invalid_date", "future_date", "duplicate", "conflicting_observation",
            "long_outlier", "empty_row"} <= {issue["code"] for issue in report["issues"]}
    resolved = preview(client, user, "csv", fields | {"date_order": "day_first"})
    assert resolved["report"]["rows_ok"] == 4
    assert client.get(f"{user}/timeline").json() == {"events": [], "starts": []}
    assert client.get(f"{user}/imports").json() == []
    result = confirm(client, user, resolved)
    assert result.status_code == 200, result.text
    assert result.json()["report"] == result.json()["batch"]["quality_report_json"]
    assert {event["source"] for event in result.json()["events"]} == {"imported"}
    assert {event["quality_weight"] for event in result.json()["events"]} == {0.8}


def test_confirm_is_user_scoped_atomic_and_retryable_after_restart(tmp_path):
    db = tmp_path / "persist.db"
    with TestClient(create_app(db, today=lambda: TODAY)) as api:
        user = onboard(api)
        other = onboard(api)
        proposed = preview(api, user, "csv", {"filename": "starts.csv", "text": "date\n2026-10-12\n2026-11-11"})
        assert confirm(api, other, proposed).status_code == 404
        assert confirm(api, user, proposed, confirmed=False).status_code == 422
        assert confirm(api, user, proposed, confirmed=1).status_code == 422
        first, second = proposed["proposed_events"]
        edit = first["event"] | {"event_date": "2026-10-13"}
        invalid = second["event"] | {"event_date": "2026-12-02"}
        edits = {str(first["id"]): edit, str(second["id"]): invalid}
        assert confirm(api, user, proposed, edits=edits).status_code == 422
        assert confirm(api, user, proposed, edits={"99": edit}).status_code == 422
        assert confirm(api, user, proposed, edits={"1": edit | {"quality_weight": 1}}).status_code == 422
        assert not api.get(f"{user}/timeline").json()["events"]
        assert not api.get(f"{user}/imports").json()
        edits = {str(first["id"]): edit}
        with ThreadPoolExecutor(max_workers=2) as workers:
            calls = [workers.submit(confirm, api, user, proposed, edits=edits) for _ in range(2)]
            results = [call.result() for call in calls]
        assert [result.status_code for result in results] == [200, 200]
        persisted = results[0].json()
        assert persisted == results[1].json()
        assert len(api.get(f"{user}/imports").json()) == 1
        assert len(api.get(f"{user}/timeline").json()["events"]) == 2
        assert confirm(api, user, proposed).status_code == 409
        unconfirmed = preview(api, user, "text", {"text": "2026-11-24 period started"})
    with TestClient(create_app(db, today=lambda: TODAY)) as api:
        assert confirm(api, user, unconfirmed).status_code == 404
        assert confirm(api, user, proposed, edits=edits).json() == persisted


def test_csv_wide_tags_timestamp_and_distinct_same_day_symptoms(client):
    user = onboard(client)
    csv = (
        "Timestamp\tFlow\tCramps\tAcne\tTags\tSleep hours\n"
        "2026-11-01T23:00:00-05:00\t4\t3\t2\tpoor sleep;night sweats\t6.5\n"
        "2026-11-01\theavy\t3\t2\tpoor sleep;night sweats\t6.5\n"
        "2026-11-02\t1\t0\t6\t\t27\n"
    )
    fields = {"filename": "wide.tsv", "base64_data": b64encode(csv.encode("utf-8-sig")).decode()}
    proposed = preview(client, user, "csv", fields)
    assert proposed["csv_shape"] == "wide" and proposed["delimiter"] == "\t"
    assert proposed["encoding"] == "utf-8-sig"
    report = proposed["report"]
    assert (report["rows_ok"], report["dupes_removed"], report["flagged"], report["rejected"]) == (2, 1, 1, 0)
    assert {"invalid_symptom_severity", "invalid_sleep_hours"} <= {issue["code"] for issue in report["issues"]}
    assert confirm(client, user, proposed).status_code == 200
    result = client.get(f"{user}/timeline").json()
    assert {event["payload_json"]["name"] for event in result["events"] if event["type"] == "symptom"} == {
        "acne", "cramps", "poor_sleep", "night_sweats",
    }
    assert [event["payload_json"] for event in result["events"] if event["type"] == "checkin"] == [
        {"answers": {"sleep_hours": 6.5}},
    ]
    assert result["starts"][0]["date"] == "2026-11-01"


def test_daily_flow_order_spotting_and_cross_source_start_provenance(client):
    starts_in_either_order = []
    earlier = "date,flow\n2026-09-02,spotting\n2026-09-03,L\n2026-09-04,2\n2026-10-10,spotting"
    later = "date,flow\n2026-09-06,3\n2026-09-07,4\n2026-10-11,0\n2026-10-12,2"
    for parts in [(later, earlier), (earlier, later)]:
        user = onboard(client)
        for part in parts:
            proposed = preview(client, user, "csv", {"filename": "daily.csv", "text": part})
            assert proposed["csv_shape"] == "daily"
            assert confirm(client, user, proposed).status_code == 200
        logged = log(client, user, "2026-09-03")
        note = preview(client, user, "text", {"text": "2026-09-03: period started; heavy flow"})
        assert "cross_source_conflict" in {issue["code"] for issue in note["report"]["issues"]}
        assert confirm(client, user, note).status_code == 200
        result = client.get(f"{user}/timeline").json()
        starts_in_either_order.append([start["date"] for start in result["starts"]])
        boundary = result["starts"][0]
        assert logged["id"] in boundary["event_ids"]
        assert len(boundary["event_ids"]) == 4
        assert set(boundary["sources"]) == {"imported", "logged_late", "extracted_text"}
        assert boundary["quality_weight"] == 0.7
        assert not boundary["from_flow"]
    assert starts_in_either_order == [["2026-09-03", "2026-10-12"]] * 2


def test_text_recall_and_stale_preview(client):
    user = onboard(client)
    note = preview(client, user, "text", {"text": (
        "2026-11-20: period started; heavy flow; cramps 4/5; no headache; strange description\n"
        "My period started yesterday\n2026-12-02: acne"
    )})
    assert note["report"]["rows_ok"] == 4
    issues = note["report"]["issues"]
    assert len([issue for issue in issues if issue["code"] == "unsupported_text"]) == 2
    assert any("negated clause" in issue["message"] for issue in issues)
    assert "future_date" in {issue["code"] for issue in issues}
    recall_fields = {"earliest_date": "2026-10-03", "latest_date": "2026-10-16"}
    recalled = preview(client, user, "recall", recall_fields)
    candidate = recalled["proposed_events"][0]["event"]
    assert candidate["event_date"] == "2026-10-09" and candidate["date_uncertainty_days"] == 7
    assert confirm(client, user, recalled, edits={"1": candidate | {"date_uncertainty_days": 0}}).status_code == 422
    assert confirm(client, user, note, edits={"2": None}).status_code == 200
    assert confirm(client, user, recalled).status_code == 409
    recalled = preview(client, user, "recall", recall_fields)
    saved = confirm(client, user, recalled).json()["events"][0]
    assert saved["source"] == "recalled" and saved["quality_weight"] == 0.5
    assert saved["payload_json"] == recall_fields
    assert client.get(f"{user}/cycles").json()[0]["quality_weight"] == 0.5


def test_gap_boundaries_resolution_provenance_and_append_only_corrections(client):
    user = onboard(client)
    other = onboard(client)
    log(client, user, "2026-01-01")
    log(client, user, "2026-02-15")
    third = log(client, user, "2026-04-02")
    log(client, user, "2026-09-02")
    intervals = client.get(f"{user}/cycles").json()
    assert [(c["length_days"], c["gap_status"], c["eligible"]) for c in intervals] == [
        (45, "confirmed", True), (46, "unconfirmed", False), (153, "unconfirmed", False),
    ]
    assert intervals[-1]["flags"] == ["long_interval", "long_outlier"]
    cycle_route = f"{user}/cycles/{intervals[1]['id']}/resolve"
    assert client.post(cycle_route, json={"resolution": "skipped_confirmed"}).json()[1]["eligible"]
    corrected_fields = {"type": "period_start", "event_date": "2026-04-02", "payload_json": {"notes": "checked"}}
    assert client.post(f"{other}/events/{third['id']}/corrections", json=corrected_fields).status_code == 404
    correction = f"{user}/events/{third['id']}/corrections"
    replacement = client.post(correction, json=corrected_fields)
    assert replacement.status_code == 201
    assert replacement.json()["supersedes_id"] == third["id"]
    assert client.post(correction, json=corrected_fields).status_code == 409
    intervals = client.get(f"{user}/cycles").json()
    assert intervals[1]["gap_status"] == "skipped_confirmed"
    assert intervals[1]["next_start_event_id"] == replacement.json()["id"]
    split_route = f"{user}/cycles/{intervals[-1]['id']}/resolve"
    assert client.post(split_route, json={"missing_start_date": "2026-04-02"}).status_code == 422
    split = client.post(split_route, json={"missing_start_date": "2026-04-20"}).json()
    assert [(c["length_days"], c["gap_status"]) for c in split[-2:]] == [
        (18, "confirmed"), (135, "unconfirmed"),
    ]
    assert len(client.get(f"{user}/timeline?history=true").json()["events"]) == 6
    assert len(client.get(f"{user}/timeline").json()["events"]) == 5
    moved = client.post(f"{user}/events/{replacement.json()['id']}/corrections", json={
        "type": "period_start", "event_date": "2026-04-03",
    })
    assert moved.status_code == 201
    intervals = client.get(f"{user}/cycles").json()
    assert intervals[1]["length_days"] == 47 and intervals[1]["gap_status"] == "unconfirmed"
    assert intervals[2]["length_days"] == 17


@pytest.mark.parametrize("fields", [
    {"text": ""},
    {"text": "date\n"},
    {"base64_data": "invalid!"},
    {"text": 'date,notes\n2026-11-12,"unclosed'},
    {"text": "date\n2026-12-02", "as_of_date": "2026-12-02"},
])
def test_invalid_csv_inputs_return_input_errors(client, fields):
    user = onboard(client)
    response = client.post(f"{user}/imports/csv/preview", json={"filename": "bad.csv"} | fields)
    assert response.status_code == 422


@pytest.mark.parametrize(("persona", "filename", "shape"), [
    ("perimenopause", "noisy_starts_missing_30pct.csv", "starts"),
    ("reproductive", "daily_flow.csv", "daily"),
    ("adolescent", "wide_symptoms.csv", "wide"),
])
def test_checked_in_synthetic_fixtures_complete_ingestion(client, persona, filename, shape):
    user = onboard(client)
    payload = (SYNTHETIC / persona / filename).read_bytes()
    proposed = preview(client, user, "csv", {
        "filename": filename,
        "base64_data": b64encode(payload).decode(),
        "date_order": "day_first",
        "as_of_date": TODAY.isoformat(),
    })
    assert proposed["csv_shape"] == shape
    report = proposed["report"]
    assert report["rows_read"] == report["rows_ok"] + report["dupes_removed"] + report["rejected"]
    assert report["rows_ok"] > 0
    assert client.get(f"{user}/timeline").json()["events"] == []
    response = confirm(client, user, proposed)
    assert response.status_code == 200, response.text
    timeline = client.get(f"{user}/timeline").json()
    assert {event["source"] for event in timeline["events"]} == {"imported"}
    assert {event["date_uncertainty_days"] for event in timeline["events"]} == {0}
    if shape == "starts":
        assert report["dupes_removed"] > 0 and report["rejected"] > 0
        assert len(timeline["starts"]) == report["rows_ok"]
        assert any(cycle["gap_status"] == "unconfirmed" for cycle in client.get(f"{user}/cycles").json())
    elif shape == "daily":
        assert proposed["derived_start_dates"]
        assert {event["type"] for event in timeline["events"]} == {"flow"}
        assert all(start["from_flow"] for start in timeline["starts"])
    else:
        assert timeline["starts"] == []
        assert {event["type"] for event in timeline["events"]} == {"symptom", "checkin"}


def test_typed_date_options_are_read_only(client):
    user = onboard(client)

    def options(text):
        response = client.post(f"{user}/date-readings", json={"text": text})
        assert response.status_code == 200
        return response.json()

    assert [r["day"] for r in options("31 Feb")] == ["2026-02-28", "2026-03-03"]
    assert [r["day"] for r in options("03/04")] == ["2026-04-03", "2026-03-04"]
    assert options("mid March")[0]["uncertainty_days"] == 5
    assert options("2 weeks ago")[0]["day"] == "2026-11-17"
    assert options("after exams") == []
    assert client.get(f"{user}/timeline").json()["events"] == []


def test_flexible_dated_notes(client):
    user = onboard(client)
    note = preview(client, user, "text", {"text": (
        "3rd March 2026: period started; heavy flow; cramps 3/5\n"
        "last Tuesday headache 2/5\nperiod ended on 2 weeks ago\n"
        "03/04/26\n31 Feb; acne\nmid March"
    )})
    events = [item["event"] for item in note["proposed_events"]]
    assert [e["event_date"] for e in events] == [
        "2026-03-03", "2026-03-03", "2026-03-03", "2026-11-24", "2026-11-17", "2026-04-03"
    ]
    assert events[2]["payload_json"]["severity"] == 3
    assert events[-1]["type"] == "period_start"
    assert note["report"]["rejected"] == 3
    assert len(confirm(client, user, note).json()["events"]) == 6
    swapped = preview(client, user, "text", {"text": "03/04", "date_order": "month_first"})
    assert swapped["proposed_events"][0]["event"]["event_date"] == "2026-03-04"


def flexible(client, user, text, **fields):
    return preview(client, user, "text", {"text": text, "regional_order": "day_first", **fields})


def test_mixed_paste_and_undo(client):
    user = onboard(client)
    lines = [
        "1 Jan 2026", "1 January 2026", "31 Feb 2026", "03/04/2026", "mid March",
        "2 weeks ago", "around Diwali", "period 5 days heavy, cramps bad", "28, 29, 31, 26",
        "...", "", "An unrelated paragraph about a train.", "after exams", "yesterday",
        "early May", "end of June", "7th July 2026", "last Tuesday", "15 Aug", "2026-09-01",
    ]
    batch = flexible(client, user, "\n".join(lines))
    assert batch["report"]["dupes_removed"] == 1
    assert batch["report"]["rejected"] == 0
    proposals = batch["proposed_events"]
    repair = next(p for p in proposals if p["hint"] == "repair")
    assert [e["event_date"] for e in repair["alternatives"]] == ["2026-02-28", "2026-03-03"]
    swap = next(p for p in proposals if p["hint"] == "ambiguous")
    assert swap["event"]["event_date"] == "2026-04-03"
    assert swap["alternatives"][0]["event_date"] == "2026-03-04"
    holiday = next(p for p in proposals if p["event"]["payload_json"].get("text") == "around Diwali")
    holiday["event"]["payload_json"]["month"] = "2026-11"
    saved = confirm(client, user, batch, edits={
        str(swap["id"]): swap["alternatives"][0], str(holiday["id"]): holiday["event"],
    })
    assert saved.status_code == 200, saved.text
    data = client.get(user + "/timeline").json()
    events = data["events"]
    assert len(events) == 19
    assert len({e["batch_id"] for e in events}) == 1 and events[0]["batch_id"]
    payloads = [e["payload_json"] for e in events]
    assert any(p.get("lengths") == [28, 29, 31, 26] for p in payloads)
    assert any(p.get("month") == "2026-11" for p in payloads)
    assert any(p.get("duration_days") == 5 for p in payloads)
    assert {"name": "cramps", "severity": 5} in payloads
    assert {"level": "heavy"} in payloads
    assert {lines[2], lines[11], lines[12]} <= {p.get("text") for p in payloads}
    assert any(e["source"] == "recalled" and e["event_date"] == "2026-03-15"
               and e["date_uncertainty_days"] == 5 for e in events)
    assert any(e["event_date"] == "2026-11-17" for e in events)
    url = f"{user}/imports/{batch['id']}/undo"
    assert client.post(url).json()["removed"] == len(events)
    assert client.post(url).json()["removed"] == 0
    assert client.get(user + "/timeline").json()["events"] == []
    assert confirm(client, user, flexible(client, user, "1 Jan")).status_code == 200


def test_gap_answers_survive_reloads(client):
    user = onboard(client)
    batch = flexible(client, user, "Jan 1, Mar 1\nMay 1\nJuly 1")
    assert confirm(client, user, batch).status_code == 200
    cycles = client.get(user + "/cycles").json()
    assert len(cycles) == 3 and cycles[0]["length_days"] == 59
    for cycle, answer in zip(cycles, [{"resolution": "unknown"}, {"resolution": "skipped_confirmed"},
                                      {"missing_start_date": "2026-06-01"}]):
        response = client.post(f"{user}/cycles/{cycle['id']}/resolve", json=answer)
        assert response.status_code == 200, response.text
    current = client.get(user + "/cycles").json()
    assert len(current) == 4
    assert current[0]["answered_unknown"] and not current[0]["eligible"]
    assert all(c["eligible"] for c in current[1:])
    assert confirm(client, user, flexible(client, user, "1 Feb")).status_code == 200
    assert all(not c["answered_unknown"] for c in client.get(user + "/cycles").json())


def test_interactive_csv_and_regional_dates(client):
    user = onboard(client)
    fields = {"filename": "sample.csv", "regional_order": "month_first",
              "text": "Day,Bleeding,Tags\n03/04/2026,heavy,cramps"}
    parsed = preview(client, user, "csv", fields)
    assert parsed["mapping"] == {"date": "Day", "flow": "Bleeding", "tags": "Tags"}
    assert parsed["proposed_events"][0]["event"]["event_date"] == "2026-03-04"
    foreign = fields | {"text": "Fecha;Sangrado;Etiquetas\n13/04/2026;heavy;cramps"}
    detail = client.post(user + "/imports/csv/preview", json=foreign).json()["detail"]
    assert detail["guesses"] == {"date": "Fecha", "flow": "Sangrado", "tags": "Etiquetas"}
    parsed = preview(client, user, "csv", foreign | {"mapping": detail["guesses"]})
    assert parsed["delimiter"] == ";" and len(parsed["proposed_events"]) == 2
    parsed = preview(client, user, "csv", fields | {"text": "date\n31 Feb\nmid March\ninvalid\n13/04\n03/04"})
    assert [p["hint"] for p in parsed["proposed_events"]] == ["repair", "approximate", "note", "exact", "ambiguous"]
    assert parsed["proposed_events"][-1]["event"]["event_date"] == "2026-04-03"
    assert confirm(client, user, parsed).status_code == 200


def test_note_fallback_and_silent_merges(client):
    user = onboard(client)
    first = flexible(client, user, "1 Jan 2026 / 1 January 2026")
    assert len(confirm(client, user, first).json()["events"]) == 1
    repeat = flexible(client, user, "1 Jan")
    assert confirm(client, user, repeat).json()["events"] == []
    fields = {"filename": "notes.csv", "regional_order": "day_first", "mapping": {},
              "text": "Unmapped;Fields\nAlpha;Beta\nGamma;Delta"}
    unmapped = preview(client, user, "csv", fields)
    assert [p["event"]["payload_json"]["text"] for p in unmapped["proposed_events"]] == [
        "Alpha;Beta", "Gamma;Delta",
    ]
    assert len(confirm(client, user, unmapped).json()["events"]) == 2
    mixed = flexible(client, user, "1 Jan\n2 Feb\n31 Feb: cramps 3/5\nno pain")
    repair = mixed["proposed_events"][2]
    assert all(e["type"] == "symptom" for e in repair["alternatives"])
    assert len(repair["alternatives"]) == 2
    saved = confirm(client, user, mixed, edits={str(repair["id"]): repair["alternatives"][0]})
    assert len(saved.json()["events"]) == 3
    undo = f"{user}/imports/{mixed['id']}/undo"
    other = onboard(client, nickname="Other")
    assert client.post(undo.replace(user, other)).status_code == 404
    assert client.post(undo).json()["removed"] == 3
    assert len(client.get(user + "/timeline").json()["events"]) == 3


def test_interactive_csv_does_not_discard_bad_rows(client):
    user = onboard(client)
    fields = {"filename": "dates.csv", "regional_order": "day_first",
              "text": "date,flow\n31 Feb,heavy\n2026-01-03,unsure\n2026-01-04,heavy\n,\n"}
    batch = preview(client, user, "csv", fields)
    assert len(batch["proposed_events"]) == 3
    choices = batch["proposed_events"][0]["alternatives"]
    assert len(choices) == 2 and choices[0]["type"] == "flow"
    saved = confirm(client, user, batch).json()["events"]
    assert sum(e["type"] == "note" for e in saved) == 2
    assert flexible(client, user, "...\n\n!!")["proposed_events"] == []
