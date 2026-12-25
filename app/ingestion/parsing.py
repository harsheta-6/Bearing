"""CSV and explicit-date text proposals, with input-row accounting."""

import base64
import binascii
import codecs
import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.ingestion.dates import MONTHS, WEEKDAYS, YESTERDAY, infer_order, readings
from app.ingestion.models import CandidateEvent, CsvPreviewRequest
from app.ingestion.validation import IDENTIFIER, flow_level, identifier

CsvKind = Literal["starts", "daily", "wide"]
MONTH = "(?:" + "|".join(MONTHS) + ")"
DAY = r"\d{1,2}(?:st|nd|rd|th)?"
TEXT_DATE = re.compile(
    rf"""(?<![\w/])(?:
        \d{{4}}-\d{{2}}-\d{{2}}
        |\d{{1,2}}[/.-]\d{{1,2}}(?:[/.-](?:\d{{4}}|\d{{2}}))?
        |(?:{DAY}\s+(?:(?:de|of)\s+)?{MONTH}|{MONTH}\s+{DAY}|(?:early|mid|end)(?:\s+of)?\s+{MONTH})
            (?:,?\s+(?:de\s+)?(?:\d{{4}}|\d{{2}}))?
        |{"|".join(sorted(YESTERDAY))}|last\s+(?:{"|".join(WEEKDAYS)})|\d{{1,4}}\s+(?:day|week)s?\s+ago
    )(?![\w/])""", re.I | re.X,
)
DELIMITERS = ",;\t"
SYMPTOMS = {
    "heavy_training", "restricted_eating", "missed_three_periods", "no_period_three_months",
    "low_mood", "high_stress", "irregular_cycles", "dizziness", "acne", "bloating", "cramps", "fatigue", "headache", "mood_changes", "night_sweats",
    "pain", "poor_sleep", "sleep_disruption", "tiredness", "hot_flashes",
}
ALIASES = {
    "date": ("date", "event_date", "period_start", "period_start_date", "start_date", "day", "log_date", "timestamp"),
    "flow": ("flow", "flow_level", "bleeding", "bleeding_level", "intensity", "flow_intensity"),
    "period_start": ("period_start", "started", "start", "is_period_start"),
    "period_end": ("period_end", "ended", "end", "is_period_end"),
    "notes": ("notes", "note", "comment", "comments"),
    "symptom": ("symptom", "symptom_name"),
    "severity": ("severity", "symptom_severity"),
    "tags": ("symptoms", "tags", "symptom_tags"),
    "sleep_hours": ("sleep_hours", "sleep"),
}
YES = {"1", "y", "yes", "true", "x"}
NO = {"", "0", "n", "no", "false"}


class CsvMappingRequired(ValueError):
    guesses: dict[str, str] | None = None
    """Expose exact column names so the interface can recover without reparsing CSV."""

    def __init__(self, headers: list[str]):
        self.headers = headers
        super().__init__("Choose the column that contains the date, then preview again.")


@dataclass
class ParsedRow:
    number: int
    events: list[CandidateEvent] = field(default_factory=list)
    issues: list[dict] = field(default_factory=list)

    alternatives: list[CandidateEvent] = field(default_factory=list)
    hint: str = ""
    raw: str = ""
    date_text: str = ""

    def issue(self, code: str, message: str, **context):
        self.issues.append({"row": self.number, "code": code, "message": message} | context)


@dataclass
class CsvInput:
    rows: list[ParsedRow]
    filename: str
    shape: CsvKind
    encoding: str
    delimiter: str
    headers: list[str]
    mapping: dict[str, str]


def parse_csv(request: CsvPreviewRequest, anchor: date) -> CsvInput:
    content, encoding = _decode(request)
    if not content.strip():
        raise ValueError("CSV is empty")
    if "\x00" in content:
        raise ValueError("CSV contains NUL characters")
    delimiter = _delimiter(content)
    try:
        reader = csv.reader(io.StringIO(content, newline=""), delimiter=delimiter, strict=True)
        raw_rows = [row for row in reader]
    except csv.Error as error:
        raise ValueError(f"malformed CSV: {error}") from None
    first = next((i for i, row in enumerate(raw_rows) if row), len(raw_rows))
    raw_rows = raw_rows[first:]
    if not raw_rows:
        raise ValueError("CSV needs a header or a single column of dates")
    headers = [name.strip() for name in raw_rows[0]]
    headerless = len(headers) == 1 and bool(
        readings(headers[0], anchor),
    )
    if headerless:
        headers = ["date"]
    if not all(headers) or len(headers) != len(set(headers)) or len(headers) > 80:
        raise ValueError("CSV needs 1–80 unique, nonblank column names")
    data_rows = raw_rows if headerless else raw_rows[1:]
    if not data_rows:
        raise ValueError("CSV contains no data rows")
    if len(data_rows) > 5000:
        raise ValueError("CSV accepts at most 5000 data rows")
    mapping = _mapping(headers) if request.mapping is None else request.mapping
    if request.regional_order and request.mapping is not None and "date" not in mapping:
        rows = [ParsedRow(i, raw=delimiter.join(fields)) for i, fields in enumerate(data_rows, 2)]
        return CsvInput(rows, request.filename, "starts", encoding, delimiter, headers, {})
    if request.regional_order and request.mapping is None:
        detected = dict(mapping)
        aliases = {
            "date": {"fecha", "datum", "data", "jour", "día", "dia", "tag", "when", "तारीख"},
            "flow": {"sangrado", "flujo", "blutung", "flux", "saignement", "fluss"},
            "tags": {"etiquetas", "síntomas", "symptômes", "symptome"},
            "notes": {"notas", "comentarios", "notizen"},
        }
        for field_name, names in aliases.items():
            for header in headers:
                if header.casefold() in names and header not in mapping.values():
                    mapping.setdefault(field_name, header)
        if "date" not in mapping:
            scores = {h: sum(bool(readings(row[i], anchor)) for row in data_rows[:20] if i < len(row))
                      for i, h in enumerate(headers) if h not in mapping.values()}
            if scores and max(scores.values()):
                mapping["date"] = max(scores, key=scores.get)
        if "date" not in mapping or mapping != detected:
            error = CsvMappingRequired(headers)
            error.guesses = mapping
            raise error
    shape = _shape(request.shape, mapping, headers)
    if request.date_order == "auto":
        column = headers.index(mapping["date"])
        order = infer_order(row[column] for row in data_rows if len(row) == len(headers))
        if order == "auto" and request.regional_order:
            order = request.regional_order
        request = request.model_copy(update={"date_order": order})
    rows = [
        _parse_csv_row(number, fields, headers, mapping, shape, request, anchor)
        for number, fields in enumerate(data_rows, start=1 if headerless else 2)
    ]
    if request.regional_order:
        for row, fields in zip(rows, data_rows):
            row.raw = delimiter.join(fields)
            if len(fields) == len(headers):
                column = headers.index(mapping["date"])
                row.date_text = fields[column]
                options = readings(row.date_text, anchor, request.date_order)
                if options:
                    row.hint = options[0].kind
                    if row.hint == "repair":
                        for option in options:
                            fixed = fields.copy()
                            fixed[column] = option.day.isoformat()
                            repaired = _parse_csv_row(row.number, fixed, headers, mapping, shape, request, anchor)
                            if len(repaired.events) == 1 and not repaired.issues:
                                row.alternatives.extend(repaired.events)
                    if row.hint == "ambiguous":
                        row.alternatives = [event.model_copy(update={"event_date": options[1].day})
                                            for event in row.events]
    return CsvInput(rows, request.filename, shape, encoding, delimiter, headers, mapping)


def _decode(request: CsvPreviewRequest) -> tuple[str, str]:
    if request.text is not None:
        return request.text.removeprefix("\ufeff"), "text"
    try:
        data = base64.b64decode(request.base64_data, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("base64_data must contain valid base64") from None
    if len(data) > 1_000_000:
        raise ValueError("decoded CSV must be at most 1000000 bytes")
    if data.startswith(codecs.BOM_UTF8):
        encodings = ("utf-8-sig",)
    elif data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        encodings = ("utf-16",)
    else:
        encodings = ("utf-8", "cp1252")
    for encoding in encodings:
        try:
            return data.decode(encoding), encoding
        except UnicodeDecodeError:
            continue
    raise ValueError("CSV encoding is unsupported or malformed")


def _delimiter(content: str) -> str:
    header = next(line for line in content.splitlines() if line.strip())
    # Only sniff the header so irregular data rows cannot hide a recoverable delimiter.
    try:
        return csv.Sniffer().sniff(header, delimiters=DELIMITERS).delimiter
    except csv.Error:
        return ","


def _mapping(headers: list[str]) -> dict[str, str]:
    by_slug = {identifier(header): header for header in headers}
    result = {}
    for field_name, aliases in ALIASES.items():
        for alias in aliases:
            if alias in by_slug and by_slug[alias] not in result.values():
                result[field_name] = by_slug[alias]
                break
    for slug, header in by_slug.items():
        name = slug.removeprefix("symptom_")
        if header not in result.values() and (name in SYMPTOMS or slug.startswith("symptom_")):
            if IDENTIFIER.fullmatch(name):
                result[f"symptom.{name}"] = header
    return result


def _shape(requested: str, mapping: dict[str, str], headers: list[str]) -> CsvKind:
    symptom_fields = {key for key in mapping if _is_wide_symptom(key)}
    if mapping.keys() - (ALIASES.keys() | symptom_fields):
        raise ValueError("mapping contains an unsupported field")
    if "date" not in mapping:
        raise CsvMappingRequired(headers)
    if set(mapping.values()) - set(headers) or len(set(mapping.values())) != len(mapping):
        raise ValueError("map fields to distinct existing CSV column names")
    found_symptoms = bool(symptom_fields or mapping.keys() & {"symptom", "tags", "sleep_hours"})
    if requested == "auto":
        return "wide" if found_symptoms else ("daily" if "flow" in mapping else "starts")
    if requested == "daily" and "flow" not in mapping:
        raise ValueError("daily flow CSV requires a mapped flow column")
    if requested == "wide" and not found_symptoms:
        raise ValueError("wide CSV requires a mapped symptom, tag or sleep column")
    if requested == "starts" and ("flow" in mapping or found_symptoms):
        raise ValueError("starts CSV mapping must omit flow and symptom fields")
    return requested


def _is_wide_symptom(key: str) -> bool:
    return key.startswith("symptom.") and bool(IDENTIFIER.fullmatch(key.removeprefix("symptom.")))


def _parse_csv_row(
    number: int, fields: list[str], headers: list[str], mapping: dict[str, str],
    shape: CsvKind, request: CsvPreviewRequest, anchor: date,
) -> ParsedRow:
    row = ParsedRow(number)
    if not any(field.strip() for field in fields):
        row.issue("empty_row", "row is empty")
        return row
    if len(fields) != len(headers):
        row.issue("column_count", "row has a different number of fields from the header")
        return row
    by_header = dict(zip(headers, fields))
    values = {key: by_header[header].strip() for key, header in mapping.items()}
    options = readings(values["date"], anchor, request.date_order)
    if not options:
        row.issue("invalid_date", "Could not read this date.")
        return row
    best = options[0]
    if best.kind == "ambiguous" and request.date_order == "auto":
        row.issue("ambiguous_date", "Choose day first or month first to interpret this date.")
        return row
    if best.kind in ("repair", "approximate"):
        suggestions = " or ".join(str(option.day) for option in options)
        row.issue("invalid_date", f"Check this date. Possible reading: {suggestions}")
        return row
    event_date = best.day
    start_payload = {"notes": values["notes"]} if values.get("notes") else {}
    for kind in ("period_start", "period_end"):
        marker = values.get(kind, "").casefold()
        if marker not in YES | NO:
            row.issue("invalid_marker", "expected yes/no or 1/0", field=kind)
        elif marker in YES or (shape == "starts" and kind == "period_start" and kind not in values):
            row.events.append(CandidateEvent(type=kind, event_date=event_date, payload_json=start_payload))
    if values.get("flow"):
        try:
            level = flow_level(values["flow"], request.flow_scale)
        except ValueError as error:
            row.issue("invalid_flow", str(error), field="flow")
        else:
            row.events.append(CandidateEvent(type="flow", event_date=event_date, payload_json={"level": level}))
    if values.get("symptom"):
        _add_symptom(row, event_date, values["symptom"], values.get("severity") or "yes")
    for tag in re.split(r"[;,]", values.get("tags", "")):
        if tag.strip():
            _add_symptom(row, event_date, tag.strip(), "yes")
    for key, value in values.items():
        if _is_wide_symptom(key) and value.casefold() not in NO:
            _add_symptom(row, event_date, key.removeprefix("symptom."), value)
    if values.get("sleep_hours"):
        value = values["sleep_hours"]
        if re.fullmatch(r"\d{1,2}(?:\.\d+)?", value) and 0 <= float(value) <= 24:
            row.events.append(CandidateEvent(
                type="checkin", event_date=event_date,
                payload_json={"answers": {"sleep_hours": float(value)}},
            ))
        else:
            row.issue("invalid_sleep_hours", "expected sleep duration from 0 to 24 hours", field="sleep_hours")
    if values.get("notes") and not any(event.type in {"period_start", "period_end"} for event in row.events):
        row.events.append(CandidateEvent(type="note", event_date=event_date, payload_json={"text": values["notes"]}))
    if not row.events and not row.issues:
        row.issue("no_events", "row does not contain a supported observation")
    return row


def _add_symptom(row: ParsedRow, day: date, name: str, value: str) -> None:
    payload = {"name": name}
    value = value.casefold()
    if value in {"1", "2", "3", "4", "5"}:
        payload["severity"] = int(value)
    elif value not in YES:
        row.issue("invalid_symptom_severity", "expected yes or a severity from 1 to 5", field=name)
        return
    row.events.append(CandidateEvent(type="symptom", event_date=day, payload_json=payload))


def _date_matches(clause: str):
    for match in TEXT_DATE.finditer(clause):
        prefix = clause[:match.start()].strip().casefold()
        if "." in match.group() and re.search(r"\b(?:slept|sleep)$", prefix) and re.match(
            r"\s*(?:hours?|h)\b", clause[match.end():], re.I,
        ):
            continue
        if re.fullmatch(r"[1-5]/5", match.group()) and (
            re.search(r"\benergy$", prefix) or any(
                identifier(prefix.removesuffix(" severity")).endswith(name) for name in SYMPTOMS
            )
        ):
            continue
        yield match


def parse_text(note: str, anchor: date, order: str = "auto") -> list[ParsedRow]:
    if order == "auto":
        order = infer_order(
            match.group() for line in note.splitlines()
            for clause in line.split(";") for match in _date_matches(clause)
        )
    rows = []
    for line_number, line in enumerate(note.splitlines(), start=1):
        day = None
        current = ""
        clauses = line.split(";")
        for clause_number, clause in enumerate(clauses, start=1):
            clause = clause.strip()
            if not clause:
                continue
            row = ParsedRow(len(rows) + 1)
            position = {"line": line_number, "clause": clause_number}
            row.raw = clause
            dates = list(_date_matches(clause))
            if dates:
                current = dates[0].group() if len(dates) == 1 else ""
            row.date_text = current
            if len(dates) > 1:
                row.issue("multiple_dates", "use one explicit date per clause", **position)
                day = None
            elif dates:
                match = dates[0]
                day = None
                options = readings(" ".join(match.group().split()), anchor, order)
                if not options:
                    row.issue("invalid_date", "Check the date on this line.", **position)
                elif options[0].kind == "repair":
                    choices = " or ".join(str(option.day) for option in options)
                    row.issue("invalid_date", f"Did you mean {choices}?", **position)
                elif options[0].kind == "approximate":
                    row.issue("approximate_date", f"Use a date range for a start around {options[0].day}.", **position)
                else:
                    day = options[0].day
                before = re.sub(r"\bon\s*$", "", clause[:match.start()], flags=re.I)
                clause = (before.rstrip(" ,:-") + " " + clause[match.end():].lstrip(" ,:-")).strip(" ,:-.")
                if not clause and not row.issues:
                    if clause_number < len(clauses) and clauses[clause_number].strip() and not list(_date_matches(clauses[clause_number])):
                        continue
                    clause = "period started"
            if not row.issues:
                try:
                    if day is None:
                        raise ValueError("Add a date on this line, like 3 March or yesterday.")
                    row.events.append(_text_event(clause, day))
                except ValueError as error:
                    row.issue("unsupported_text", str(error), **position)
            rows.append(row)
    return rows


LOCALIZED_OBSERVATIONS = {
    "empezó mi periodo": "period started",
    "empezó mi período": "period started",
    "terminó mi periodo": "period ended",
    "terminó mi período": "period ended",
    "sangrado abundante": "heavy bleeding",
    "cansancio": "tiredness",
    "dolor de cabeza": "headache",
    "mes règles ont commencé": "period started",
    "mes règles sont terminées": "period ended",
    "saignement abondant": "heavy bleeding",
    "fatigue": "fatigue",
    "mal de tête": "headache",
    "crampes": "cramps",
}


def _text_event(clause: str, day: date) -> CandidateEvent:
    clause = clause.casefold().strip().rstrip(".")
    clause = LOCALIZED_OBSERVATIONS.get(clause, clause)
    if re.search(r"\b(?:no|not|never|without|denies|denied)\b", clause):
        raise ValueError("negated clause was not extracted")
    if re.fullmatch(r"(?:(?:i )?(?:felt|feel|was|am) )?(?:(?:very|really|quite|so) )?(?:tired|exhausted|fatigued|fatigue|tiredness)", clause):
        return CandidateEvent(type="symptom", event_date=day, payload_json={"name": "tiredness"})
    clause = re.sub(r"^(?:i (?:had|have|got)|had) ", "", clause)
    if clause in {"period started", "my period started", "period start", "period began", "started my period"}:
        return CandidateEvent(type="period_start", event_date=day)
    if clause in {"period ended", "my period ended", "period end", "period stopped", "ended my period"}:
        return CandidateEvent(type="period_end", event_date=day)
    sleep = re.fullmatch(r"(?:slept|sleep)\s+(\d{1,2}(?:\.\d+)?)\s*(?:hours?|h)", clause)
    if sleep and 0 <= (hours := float(sleep[1])) <= 24:
        return CandidateEvent(type="checkin", event_date=day, payload_json={"answers": {"sleep_hours": hours}})
    energy = re.fullmatch(r"energy\s+([1-5])/5", clause)
    if energy:
        return CandidateEvent(type="checkin", event_date=day, payload_json={"answers": {"energy": int(energy[1])}})
    match = re.fullmatch(r"(.+) (?:flow|bleeding)|(?:flow|bleeding)(?: was)?\s*:?\s+(.+)", clause)
    if match or clause in {"spotting", "spotted"}:
        level = flow_level((match[1] or match[2]) if match else "spotting")
        return CandidateEvent(type="flow", event_date=day, payload_json={"level": level})
    match = re.fullmatch(r"([a-z_ ]+?)(?: (?:severity )?([1-5])(?:/5)?)?", clause)
    if match and identifier(match[1]) in SYMPTOMS:
        payload = {"name": identifier(match[1])}
        if match[2]:
            payload["severity"] = int(match[2])
        return CandidateEvent(type="symptom", event_date=day, payload_json=payload)
    raise ValueError("Could not identify an observation in this phrase.")
