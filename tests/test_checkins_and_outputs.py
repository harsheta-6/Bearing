from datetime import date, timedelta
from io import BytesIO
import socket
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.main import create_app


@pytest.fixture
def api(tmp_path):
    clock = [date(2026, 12, 11)]
    with TestClient(create_app(tmp_path / "checkins.db", today=lambda: clock[0])) as client:
        yield client, clock


def profile(client, **extra):
    response = client.post("/api/users", json={
        "nickname": "Invented check-in record", "dob": "1981-01-01", "consent": True,
        "consent_version": "test", "period_status": "menstruating", "pregnancy_status": "not_pregnant",
        "medication_context": ["none"],
    } | extra)
    assert response.status_code == 201, response.text
    return "/api/users/" + response.json()["user"]["id"]


def checkin(**extra):
    return {"request_id": str(uuid4()), "event_date": "2026-12-11", "cadence": "daily",
            "answers": {"energy": 3}, "symptoms": [{"name": "cramps", "severity": 2}]} | extra


def test_checkin_atomic_retry_and_no_clinical_activation(api):
    client, _ = api
    root = profile(client)
    body = checkin(flow="light")
    result = client.post(root + "/checkins", json=body)
    assert result.status_code == 201, result.text
    assert len(result.json()["events"]) == 3
    assert client.post(root + "/checkins", json=body).json() == result.json()
    assert len(client.get(root + "/timeline").json()["events"]) == 3
    assert client.post(root + "/checkins", json=body | {"answers": {"energy": 4}}).status_code == 409
    run = client.post(root + "/inference").json()
    assert run["plan"] == run["alerts"] == []
    assert run["result"]["result_json"]["top_stage"] is None


@pytest.mark.parametrize("change", [
    {"answers": {"energy": True}}, {"answers": {"energy": 3.5}},
    {"answers": {"sleep_hours": 25}}, {"event_date": "2099-01-01"},
    {"symptoms": [{"name": "made_up", "severity": 3}]},
    {"symptoms": [{"name": "pain", "severity": 6}]},
    {"flow": "not-a-flow"},
])
def test_invalid_checkin_never_partially_writes(api, change):
    client, _ = api
    root = profile(client)
    assert client.post(root + "/checkins", json=checkin(**change)).status_code == 422
    assert client.get(root + "/timeline").json()["events"] == []


def test_wave1_reading_stays_educational_for_severe_fictional_logs(api):
    client, _ = api
    root = profile(client, medication_context=["copper_iud"])
    saved = client.post(root + "/checkins", json=checkin(flow="very_heavy", symptoms=[
        {"name": "pain", "severity": 5}, {"name": "dizziness", "severity": 5},
    ]))
    assert saved.status_code == 201, saved.text
    response = client.post(root + "/reading", json={})
    assert response.is_success, response.text
    reading = {card["id"]: card for card in response.json()}
    assert reading["copper_bleeding_diary"]["observation_days"] == ["2026-12-11"]
    assert "hormonal_bleeding_diary" not in reading
    assert all(not card["enabled"] for card in reading.values())
    run = client.get(root + "/overview").json()
    assert run["alerts"] == run["plan"] == []
    assert run["result"]["result_json"]["top_stage"] is None


def test_checkin_conflict_scope_and_monthly_review(api):
    client, _ = api
    root = profile(client)
    client.post(root + "/events", json={"type": "symptom", "event_date": "2026-12-11", "payload_json": {"name": "cramps"}})
    assert client.post(root + "/checkins", json=checkin()).status_code == 409
    assert len(client.get(root + "/timeline").json()["events"]) == 1
    monthly = checkin(cadence="monthly", answers={}, symptoms=[], reviewed_dates=True)
    assert client.post(root + "/checkins", json=monthly).status_code == 201
    blocked = profile(client, pregnancy_status="pregnant")
    assert client.post(blocked + "/checkins", json=checkin()).status_code == 403
    assert client.post(blocked + "/prompts/next").status_code == 403


def test_opt_in_prompt_cap_replay_dismiss_and_week_reset(api):
    client, clock = api
    root = profile(client)
    assert client.post(root + "/prompts/next").json() is None
    prefs = {"enabled": True, "weekday": 0, "weekly_cap": 3}
    assert client.put(root + "/prompt-preferences", json=prefs).json() == prefs
    first = client.post(root + "/prompts/next").json()
    assert first["kind"] == "weekly"
    assert client.post(root + "/prompts/next").json() == first
    assert client.post(root + "/prompts/dismiss", json={"kind": first["kind"], "period_key": first["period_key"]}).status_code == 204
    assert client.post(root + "/prompts/next").json() is None
    # A legacy three-card preference cannot allow a second reminder when a period window opens.
    for day in ("2026-07-25", "2026-08-23", "2026-09-20", "2026-10-18", "2026-11-15"):
        assert client.post(root + "/events", json={"type": "period_start", "event_date": day}).is_success
    clock[0] += timedelta(days=2)
    assert client.post(root + "/prompts/next").json() is None
    clock[0] += timedelta(days=1)
    assert client.post(root + "/prompts/next").json()["kind"] == "period"
    client.put(root + "/prompt-preferences", json=prefs | {"enabled": False})
    assert client.post(root + "/prompts/next").json() is None


def test_logging_window_requires_resolved_exact_history_and_known_context(api):
    client, _ = api
    for medication, should_predict in ((["none"], True), (["hormonal_contraception"], False), (["unknown"], False)):
        root = profile(client, medication_context=medication)
        for day in ("2026-08-21", "2026-09-18", "2026-10-16", "2026-11-13"):
            assert client.post(root + "/events", json={"type": "period_start", "event_date": day}).status_code == 201
        client.put(root + "/prompt-preferences", json={"enabled": True})
        result = client.post(root + "/prompts/next").json()
        assert (result["kind"] == "period") == should_predict
        if should_predict:
            assert result["window_start"] == result["window_end"] == "2026-12-11"
            assert "not a clinical or fertility forecast" in result["reason"]


@pytest.mark.parametrize("uncertain_latest", [True, False], ids=["recalled-start", "unresolved-gap"])
def test_period_prompt_stays_hidden_despite_three_usable_intervals(api, uncertain_latest):
    client, _ = api
    root = profile(client)
    dates = ["2026-07-24", "2026-08-21", "2026-09-18", "2026-10-16"]
    if not uncertain_latest:
        dates = ["2026-05-01", *dates, "2026-11-13"]
    for day in dates:
        assert client.post(root + "/events", json={"type": "period_start", "event_date": day}).is_success
    if uncertain_latest:
        preview = client.post(root + "/imports/recall/preview", json={
            "earliest_date": "2026-11-12", "latest_date": "2026-11-14",
        }).json()
        assert client.post(root + "/imports/confirm", json={
            "preview_id": preview["id"], "confirmed": True,
        }).is_success

    assert client.put(root + "/prompt-preferences", json={"enabled": True}).is_success
    assert client.post(root + "/prompts/next").json()["kind"] == "weekly"


def test_demo_three_personas_and_isolation(api):
    client, _ = api
    for scenario, stage in (("hero", "perimenopause"), ("adolescent", "adolescent"), ("reproductive_pcos", "reproductive")):
        full = client.post("/api/demo/inference", json={"scenario": scenario}).json()
        assert full["result"]["result_json"]["top_stage"] == stage
        if scenario == "adolescent":
            assert full["decision_context"]["trusted_adult"]
            assert all(item["adolescent_safe"] for item in full["plan"])
        if scenario == "reproductive_pcos":
            assert "not inferred" in full["decision_context"]["observation"]
    assert client.post("/api/demo/inference", json={"scenario": "hero", "user_id": str(uuid4())}).status_code == 422


def test_brief_single_page_local_data_only_and_no_persisted_inference(api):
    client, _ = api
    root = profile(client, nickname="A long nickname & <safe markup> " + "x" * 25)
    other = profile(client, nickname="Other record - must not leak")
    client.post(root + "/checkins", json=checkin())
    result = client.get(root + "/brief.pdf")
    assert result.status_code == 200 and result.headers["content-type"] == "application/pdf"
    assert result.headers["cache-control"] == "no-store"
    reader = PdfReader(BytesIO(result.content))
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert len(reader.pages) == 1
    assert "LOCAL RECORD" in text and "no clinical assessment" in text
    assert "Cramps: 1 logged day" in text and "Other record" not in text
    assert "Stage estimates and clinical alerts were not assessed" in text
    assert "Questions" in text or "questions" in text
    assert "Cramps" not in PdfReader(BytesIO(client.get(other + "/brief.pdf").content)).pages[0].extract_text()
    assert client.get(f"/api/users/{uuid4()}/brief.pdf").status_code == 404
    with client.app.state.store.transaction() as connection:
        assert connection.execute("SELECT COUNT(*) FROM inference_results").fetchone()[0] == 0


def test_same_day_cadences_have_distinct_identity_and_each_remains_deduplicated(api):
    client, _ = api
    root = profile(client)
    first = client.post(root + "/checkins", json=checkin(cadence="weekly"))
    assert first.status_code == 201
    monthly = checkin(cadence="monthly", answers={}, symptoms=[], reviewed_dates=True)
    assert client.post(root + "/checkins", json=monthly).status_code == 201
    assert client.post(root + "/checkins", json=monthly | {"request_id": str(uuid4())}).status_code == 409
    events = client.get(root + "/timeline").json()["events"]
    assert len(events) == 3
    assert {event["payload_json"]["cadence"] for event in events if event["type"] == "checkin"} == {"weekly", "monthly"}


@pytest.mark.parametrize("scenario", ["hero", "adolescent", "reproductive_pcos", "urgent_out_of_scope"])
def test_demo_brief_is_clearly_invented_single_page(api, scenario):
    client, _ = api
    response = client.get("/api/demo/brief.pdf", params={"scenario": scenario})
    reader = PdfReader(BytesIO(response.content))
    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    assert "INVENTED EXAMPLE" in text and "pending clinical review" in text
    assert "All people and observations are invented" in text


def test_reading_matches_logs_without_enabling_assessment(api):
    client, clock = api
    root = profile(client, condition_context=["pcos"])
    body = checkin(flow="heavy", symptoms=[{"name": "tiredness", "severity": 3}])
    assert client.post(root + "/checkins", json=body).is_success
    items = client.post(root + "/reading", json={}).json()
    ids = [item["id"] for item in items]
    assert ids[:2] == ["iron_pair", "heavy_help"]
    assert all("heavy flow" in item["matched_because"] for item in items[:2])
    comparison = profile(client, condition_context=["pcos"])
    assert client.post(comparison + "/checkins", json=checkin()).is_success
    comparison_items = client.post(comparison + "/reading", json={}).json()
    assert "iron_pair" not in {item["id"] for item in comparison_items}
    movement = next(item for item in comparison_items if item["id"] == "gentle_period_movement")
    assert "cramps or pain" in movement["matched_because"]
    assert all(item["source_citation"].startswith("https://") for item in comparison_items
               if item["matched_because"])
    assert {"pcos_plate", "pcos_activity", "regular_strength", "bone_d", "bone_protein"} <= set(ids)
    assert "adult_fish" not in ids and "teen_sleep" not in ids
    assert all(i["source_citation"].startswith("https://") and i["checked_at"] for i in items)
    assert all(i["source_status"] == "source_checked" and not i["enabled"] for i in items)
    assert client.get(root + "/overview").json()["plan"] == []
    pause = client.post(root + "/reading", json={"missed_with_training_or_restriction": True}).json()
    assert [item["id"] for item in pause] == ["care"]
    clock[0] = date(2027, 1, 12)
    later = client.post(root + "/reading", json={"diet": "omnivore"}).json()
    assert "adult_fish" in {i["id"] for i in later}
    assert "iron_pair" not in {i["id"] for i in later}


def test_new_profile_suggestions_change_after_dates_and_observations(api):
    client, _ = api
    root = profile(client, dob="1996-04-15")

    def suggestions():
        response = client.post(root + "/reading", json={})
        assert response.is_success
        return {item["id"]: item for item in response.json() if item["matched_because"]}

    assert suggestions() == {}
    imported = client.post(root + "/imports/text/preview", json={
        "text": "2026-08-23\n2026-09-20\n2026-10-19\n2026-11-19",
        "regional_order": "day_first",
    })
    assert imported.is_success
    assert client.post(root + "/imports/confirm", json={
        "preview_id": imported.json()["id"], "confirmed": True,
    }).is_success
    assert [cycle["length_days"] for cycle in client.get(root + "/cycles").json()] == [28, 29, 31]
    assert suggestions() == {}

    assert client.post(root + "/checkins", json=checkin(event_date="2026-12-08")).is_success
    after_cramps = suggestions()
    assert after_cramps["gentle_period_movement"]["source_citation"] == (
        "https://www.cochrane.org/evidence/CD004142_exercise-dysmenorrhoea"
    )
    movement = after_cramps["gentle_period_movement"]
    assert movement["observation_days"] == ["2026-12-08"]
    assert movement["evidence"]["kind"] == "Systematic review"
    assert "low certainty" in movement["evidence"]["limitation"]
    assert after_cramps["cramp_help"]["source_citation"] == "https://www.nhs.uk/symptoms/period-pain/"
    assert "iron_pair" not in after_cramps

    assert client.post(root + "/checkins", json=checkin(
        event_date="2026-12-10", flow="heavy",
        symptoms=[{"name": "tiredness", "severity": 3}],
    )).is_success
    after_heavy_flow = suggestions()
    assert after_heavy_flow["iron_pair"]["source_citation"] == "https://ods.od.nih.gov/factsheets/iron-consumer/"
    assert after_heavy_flow["iron_pair"]["additional_source"] == "https://www.nhs.uk/conditions/heavy-periods/"
    assert after_heavy_flow["iron_pair"]["observation_days"] == ["2026-12-10"]
    assert "Tiredness reached 3 out of 5" in after_heavy_flow["iron_pair"]["observation_note"]
    assert "sleep_routine" not in after_heavy_flow

    assert client.post(root + "/checkins", json=checkin(
        answers={"sleep": 1}, symptoms=[{"name": "poor_sleep", "severity": 3}],
    )).is_success
    assert suggestions()["sleep_routine"]["source_citation"] == "https://www.cdc.gov/sleep/about/index.html"


def test_reading_uses_repeated_completed_cycles_outside_28_days(api):
    client, _ = api
    root = profile(client)
    for start in ("2026-07-01", "2026-07-31", "2026-08-30", "2026-09-29", "2026-10-29"):
        assert client.post(root + "/events", json={
            "type": "period_start", "event_date": start, "payload_json": {},
        }).is_success
    for day in ("2026-08-30", "2026-09-29"):
        assert client.post(root + "/checkins", json=checkin(
            event_date=day, flow="heavy",
            symptoms=[{"name": "tiredness", "severity": 3}, {"name": "cramps", "severity": 3}],
        )).is_success
    response = client.post(root + "/reading", json={})
    assert response.is_success, response.text
    reading = {item["id"]: item for item in response.json()}
    assert "2 of 3 comparable recent cycles" in reading["iron_pair"]["matched_because"]
    assert reading["iron_pair"]["observation_days"] == ["2026-08-30", "2026-09-29"]
    assert "cycle day(s) 1" in reading["gentle_period_movement"]["matched_because"]
    assert "ranged from 30 to 30 days" in reading["iron_pair"]["history_note"]
    assert not reading["iron_pair"]["enabled"]


def test_local_food_context_persists_skip_and_updates_reading(api):
    client, clock = api
    root = profile(client)
    endpoint = root + "/reading-context"
    assert client.get(endpoint).json() == {"diet": None, "answered": False}
    assert client.put(endpoint, json={"diet": None}).json() == {"diet": None, "answered": True}
    assert client.get(endpoint).json() == {"diet": None, "answered": True}
    assert client.put(endpoint, json={"diet": "omnivore"}).is_success
    clock[0] += timedelta(days=1)
    assert client.get(endpoint).json() == {"diet": "omnivore", "answered": True}
    assert "adult_fish" in {i["id"] for i in client.post(root + "/reading", json={}).json()}
    assert client.put(endpoint, json={"diet": "vegan"}).is_success
    assert "adult_fish" not in {i["id"] for i in client.post(root + "/reading", json={}).json()}
    assert client.get(profile(client) + "/reading-context").json() == {"diet": None, "answered": False}


def test_dated_sleep_and_energy_notes_preview_before_saving(api, monkeypatch):
    client, _ = api

    def offline(*args, **kwargs):
        pytest.fail("Local profile operations attempted to open a network connection")

    monkeypatch.setattr(socket.socket, "connect", offline)
    monkeypatch.setattr(socket.socket, "connect_ex", offline)
    root = profile(client)
    preview = client.post(root + "/imports/text/preview", json={
        "text": "2026-12-09: slept 6.5 hours\n2026-12-10: energy 2/5\n2026-12-11: no cramps",
        "regional_order": "day_first",
    })
    assert preview.is_success, preview.text
    events = [row["event"] for row in preview.json()["proposed_events"]]
    assert [event["type"] for event in events] == ["checkin", "checkin", "note"]
    assert [event["payload_json"]["answers"] for event in events[:2]] == [{"sleep_hours": 6.5}, {"energy": 2}]
    assert client.get(root + "/timeline").json()["events"] == []
    assert client.post(root + "/imports/confirm", json={
        "preview_id": preview.json()["id"], "confirmed": True,
    }).is_success
    assert client.post(root + "/reading", json={}).is_success


def test_ordinal_note_extracts_tiredness_and_saved_period_can_be_corrected(api):
    client, _ = api
    root = profile(client)
    preview = client.post(root + "/imports/text/preview", json={
        "text": "9th of December 2026\n10th December 2026: I felt really tired; heavy flow; I was not exhausted",
        "regional_order": "day_first",
    })
    assert preview.is_success, preview.text
    events = [proposal["event"] for proposal in preview.json()["proposed_events"]]
    assert [event["type"] for event in events] == ["period_start", "symptom", "flow", "note"]
    assert events[1]["event_date"] == "2026-12-10"
    assert events[1]["payload_json"] == {"name": "tiredness"}
    saved = client.post(root + "/imports/confirm", json={
        "preview_id": preview.json()["id"], "confirmed": True,
    })
    assert saved.is_success, saved.text
    original = next(event for event in saved.json()["events"] if event["type"] == "period_start")
    corrected = client.post(f"{root}/events/{original['id']}/corrections", json={
        "type": "period_start", "event_date": "2026-12-08",
    })
    assert corrected.is_success, corrected.text
    starts = client.get(root + "/timeline").json()["starts"]
    assert [(start["date"], start["from_flow"]) for start in starts] == [
        ("2026-12-08", False), ("2026-12-10", True),
    ]
    assert any(item["id"] == "iron_pair" for item in client.post(root + "/reading", json={}).json())


def test_generic_pain_requires_menstrual_context_for_education(api):
    client, _ = api
    root = profile(client)

    def reading():
        result = client.post(root + "/reading", json={})
        assert result.is_success
        return {item["id"]: item for item in result.json()}

    assert client.post(root + "/checkins", json=checkin(
        symptoms=[{"name": "pain", "severity": 3}],
    )).is_success
    assert "cramp_help" not in reading()
    assert client.post(root + "/events", json={
        "type": "flow", "event_date": "2026-12-11", "payload_json": {"level": "light"},
    }).is_success
    assert reading()["cramp_help"]["observation_days"] == ["2026-12-11"]


def test_same_symptoms_preserve_different_timing(api):
    client, _ = api
    separate = profile(client, nickname="Separate dates")
    together = profile(client, nickname="Same date")
    for root in (separate, together):
        assert client.post(root + "/events", json={
            "type": "flow", "event_date": "2026-12-01", "payload_json": {"level": "heavy"},
        }).is_success
    for root, day in ((separate, "2026-12-10"), (together, "2026-12-01")):
        assert client.post(root + "/events", json={
            "type": "symptom", "event_date": day, "payload_json": {"name": "tiredness"},
        }).is_success
    first, second = (
        next(item for item in client.post(root + "/reading", json={}).json() if item["id"] == "iron_pair")
        for root in (separate, together)
    )
    assert first["observation_groups"] == [
        {"label": "Heavy flow", "dates": ["2026-12-01"]},
        {"label": "Tiredness", "dates": ["2026-12-10"]},
    ]
    assert "different dates" in first["timing_note"]
    assert "together on 1 day" in second["timing_note"]


def test_education_boundaries(api):
    client, _ = api
    teen = profile(client, dob="2011-01-01")
    assert client.post(teen + "/checkins", json=checkin()).is_success
    items = client.post(teen + "/reading", json={}).json()
    assert all(i["adolescent_safe"] and "adolescent" in i["stage_tags"] for i in items)
    assert "gentle_period_movement" in {i["id"] for i in items}
    assert "pcos_plate" not in {i["id"] for i in items}
    for name in ("heavy_training", "missed_three_periods"):
        assert client.post(teen + "/events", json={
            "type": "symptom", "event_date": "2026-12-11", "payload_json": {"name": name},
        }).is_success
    assert [i["id"] for i in client.post(teen + "/reading", json={}).json()] == ["care"]
    other = profile(client)
    assert client.post(other + "/checkins", json=checkin(
        answers={"sleep": 1, "stress": 5}, symptoms=[{"name": "night_sweats", "severity": 3}],
    )).is_success
    ids = [i["id"] for i in client.post(other + "/reading", json={}).json()]
    assert {"cool_room", "evening_drink", "sleep_routine", "mood_help"} <= set(ids)
    assert "care" not in ids


def test_age_only_profile_and_completion(api):
    client, _ = api
    body = {"consent": True, "consent_version": "test", "dob": "2001-01-01"}
    response = client.post("/api/users", json=body)
    assert response.status_code == 201
    profile_data = response.json()
    assert profile_data["user"]["nickname"] == "Me"
    assert profile_data["contexts"] == []
    root = "/api/users/" + profile_data["user"]["id"]
    assert client.get(root + "/cycles").json() == []
    assert client.get(root + "/overview").json()["plan"] == []
    assert client.post(root + "/reading", json={}).json()
    assert client.get(root + "/export").json()["contexts"] == []
    update = body | {"period_status": "menstruating", "last_period_start": "2026-12-01"}
    assert client.patch(root + "/profile", json=update).is_success
    assert client.patch(root + "/profile", json=update).is_success
    assert len(client.get(root + "/timeline").json()["starts"]) == 1
    contexts = client.get(root + "/export").json()["contexts"]
    assert [(item["kind"], item["value_json"]) for item in contexts] == [("period_status", "menstruating")]
    assert client.patch(root + "/profile", json=body | {"dob": "2002-01-01"}).status_code == 422
