"""Interactive import preparation. Preserve unparsed observations as notes."""

import re
from datetime import date, timedelta

from app.ingestion.dates import infer_order, readings
from app.ingestion.models import CandidateEvent, RecallRequest
from app.ingestion.parsing import ParsedRow, _date_matches, parse_text
from app.ingestion.validation import event_identity, validate_candidate
from app.ingestion.workflows import recall_rows


def note(raw, today, **details):
    return CandidateEvent(type="note", event_date=today,
                          payload_json={"text": raw, "undated": True, **details})


def meaningful(text):
    return any(c.isalnum() for c in text)


def text_rows(body, today):
    lines = [line.strip() for line in body.text.splitlines() if meaningful(line)]
    order = body.date_order
    if order == "auto":
        order = infer_order(m.group() for line in lines for m in _date_matches(line))
        if order == "auto":
            order = body.regional_order
    for line in lines:
        if re.fullmatch(r"\d{1,3}(?:\s*,\s*\d{1,3})+", line):
            lengths = [int(x) for x in line.split(",")]
            if all(lengths):
                yield ParsedRow(0, [note(line, today, lengths=lengths)], raw=line, hint="lengths")
                continue
        parts = [part.strip() for part in re.split(r",| / ", line)]
        if len(parts) > 1 and all(readings(part, today, order) for part in parts):
            for part in parts:
                yield from _line(part, today, order)
        else:
            yield from _line(line, today, order)


def _line(line, today, order):
    duration = re.fullmatch(
        r"(?:my )?period\s+([1-9]\d?)\s+days?\s+(light|medium|heavy)(?: flow)?[ ,]+(?:cramps?|cramping) (bad|severe|mild|moderate)[.!]?",
        line.casefold(),
    )
    if duration:
        severity = {"bad": 5, "severe": 5, "moderate": 3, "mild": 1}[duration[3]]
        yield ParsedRow(0, [
            CandidateEvent(type="period_start", event_date=today, payload_json={"duration_days": int(duration[1])}),
            CandidateEvent(type="flow", event_date=today, payload_json={"level": duration[2]}),
            CandidateEvent(type="symptom", event_date=today, payload_json={"name": "cramps", "severity": severity}),
        ], raw=line, hint="assumed")
        return
    cleaned = re.sub(r"\b(?:cramping|cramp|period pain)\b", "cramps", line, flags=re.I)
    cleaned = re.sub(r"\bcramps (bad|severe)\b", "cramps 5/5", cleaned, flags=re.I)
    cleaned = re.sub(r"\b(?:tired|exhausted)\b", "fatigue", cleaned, flags=re.I)
    clauses = line.split(";")
    for row in parse_text(cleaned, today, order):
        if row.issues:
            row.raw = clauses[row.issues[0]["clause"] - 1].strip()
        options = readings(row.date_text, today, order)
        if options:
            row.hint = options[0].kind
            if row.hint == "repair" and row.date_text in row.raw:
                for option in options:
                    repaired = parse_text(row.raw.replace(row.date_text, option.day.isoformat(), 1), today, order)
                    if len(repaired) == 1 and len(repaired[0].events) == 1:
                        row.alternatives.extend(repaired[0].events)
            if row.hint == "ambiguous":
                row.alternatives = [e.model_copy(update={"event_date": options[1].day}) for e in row.events]
        yield row


def prepare(rows, today, dob, active):
    result = []
    seen = {event_identity(e): e for e in active}
    for row in rows:
        if not meaningful(row.raw):
            continue
        options = readings(row.date_text, today)
        if row.hint == "approximate" and options:
            center = options[0].day
            delta = timedelta(days=options[0].uncertainty_days)
            if dob <= center <= today and row.raw.strip().casefold() in {
                row.date_text.casefold(), row.date_text.casefold() + ": period started",
                row.date_text.casefold() + " period started",
            }:
                bounds = RecallRequest(earliest_date=max(dob, center - delta), latest_date=min(today, center + delta))
                row.events = recall_rows(bounds)[0].events
                row.issues.clear()
        if row.issues or not row.events:
            alternatives = row.alternatives if row.hint == "repair" else []
            if row.hint == "repair" and row.raw.strip().casefold() == row.date_text.strip().casefold():
                alternatives = [CandidateEvent(type="period_start", event_date=option.day)
                                for option in options if dob <= option.day <= today]
            row.events.append(note(row.raw, today))
            row.alternatives = alternatives
            row.hint = "repair" if alternatives else "note"
        for index, event in enumerate(row.events):
            choices = row.alternatives
            if row.hint == "ambiguous":
                choices = choices[index:index + 1]
            valid_choices = []
            for choice in choices:
                try:
                    valid_choices.append(validate_candidate(choice, dob, today))
                except ValueError:
                    continue
            choices = valid_choices
            hint = row.hint
            try:
                event = validate_candidate(event, dob, today, recalled=bool(event.date_uncertainty_days))
            except ValueError:
                event = note(row.raw, today)
                hint = "note"
            identity = event_identity(event)
            prior = seen.get(identity)
            if prior and prior.payload_json != event.payload_json and event.type != "note":
                if event.payload_json or event.type != "period_start":
                    event = note(row.raw, today)
                    identity = event_identity(event)
                    hint, choices = "note", []
            repeated = identity in seen
            seen.setdefault(identity, event)
            result.append(ParsedRow(len(result) + 1, [event], alternatives=choices,
                                    hint="duplicate" if repeated else hint))
    return result
