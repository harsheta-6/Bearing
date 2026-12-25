import { useState } from "react";
import type { FormEvent } from "react";
import type { CandidateEvent, JsonValue } from "../api/types";
import { Button, Message } from "../components/common";
import { daysBetween, eventTypes, inputText, titleCase } from "../display";

const flowLevels = ["none", "spotting", "light", "medium", "heavy", "very_heavy"];
const ratings = ["sleep", "energy", "stress", "activity", "sleep_hours"] as const;

export function ProposalEditor({ initial, recalled, minDate, maxDate, onApply, onCancel, busy = false, submitLabel = "Apply changes" }: {
  initial: CandidateEvent; recalled: boolean; minDate: string; maxDate: string;
  onApply: (updated: CandidateEvent) => void; onCancel: () => void;
  busy?: boolean; submitLabel?: string;
}) {
  const original = initial.payload_json ?? {};
  const [kind, setKind] = useState(initial.type);
  const [date, setDate] = useState(initial.event_date);
  const [notes, setNotes] = useState(inputText(original.notes));
  const [earliest, setEarliest] = useState(inputText(original.earliest_date));
  const [latest, setLatest] = useState(inputText(original.latest_date));
  const [level, setLevel] = useState(inputText(original.level) || "light");
  const [name, setName] = useState(inputText(original.name));
  const [severity, setSeverity] = useState(inputText(original.severity));
  const [text, setText] = useState(inputText(original.text));
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initialAnswers = original.answers;
    return initialAnswers && typeof initialAnswers === "object" && !Array.isArray(initialAnswers)
      ? Object.fromEntries(Object.entries(initialAnswers).map(([key, value]) => [key, inputText(value)])) : {};
  });
  const [error, setError] = useState("");

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const payload: Record<string, JsonValue> = {};
    let uncertainty = 0;
    if (recalled) {
      uncertainty = Math.max(daysBetween(earliest, date), daysBetween(date, latest));
      if (earliest > date || latest < date || uncertainty > 366) {
        setError("Choose a representative date inside the recall range, within 366 days of either bound.");
        return;
      }
      payload.earliest_date = earliest;
      payload.latest_date = latest;
    }
    if ((kind === "period_start" || kind === "period_end") && notes.trim()) payload.notes = notes.trim();
    if (kind === "period_start" && original.duration_days) payload.duration_days = original.duration_days;
    if (kind === "flow") payload.level = level;
    if (kind === "symptom") {
      const normalized = normalizeSymptom(name);
      if (!normalized) {
        setError("Enter a symptom name starting with a letter.");
        return;
      }
      payload.name = normalized;
      if (severity) payload.severity = Number(severity);
    }
    if (kind === "note") {
      if (!text.trim()) {
        setError("Enter the note to keep.");
        return;
      }
      payload.text = text.trim();
      if (original.undated && date === initial.event_date) {
        payload.undated = true;
        if (original.month) payload.month = original.month;
        if (original.lengths && text.trim() === original.text) payload.lengths = original.lengths;
      }
    }
    if (kind === "checkin") {
      const values = Object.fromEntries(Object.entries(answers).filter(([, value]) => value !== "").map(
        ([key, value]) => [key, Number(value)],
      ));
      if (initial.type === "checkin") {
        for (const key of ["cadence", "module", "reviewed_dates"]) {
          if (key in original) payload[key] = original[key];
        }
      }
      if (!Object.keys(values).length && !payload.cadence) {
        setError("Enter at least one check-in value.");
        return;
      }
      payload.answers = values;
    }
    onApply({ type: kind, event_date: date, date_uncertainty_days: uncertainty, payload_json: payload });
  }

  return <form className="proposal-editor stack-form" onSubmit={apply} aria-label="Edit proposal">
    <div className="form-grid">
      <label className="form-field">{recalled ? "Representative date" : "Observation date"}
        <input type="date" value={date} required min={minDate} max={maxDate}
          onInput={(event) => setDate(event.currentTarget.value)} />
      </label>
      {!recalled && <label className="form-field">Observation type
        <select value={kind} onChange={(event) => setKind(event.target.value as CandidateEvent["type"])}>
          {Object.entries(eventTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
    </div>
    {recalled && <div className="form-grid">
      <label className="form-field">Earliest possible date
        <input type="date" value={earliest} required min={minDate} max={maxDate} onInput={(event) => setEarliest(event.currentTarget.value)} />
      </label>
      <label className="form-field">Latest possible date
        <input type="date" value={latest} required min={minDate} max={maxDate} onInput={(event) => setLatest(event.currentTarget.value)} />
      </label>
    </div>}
    {(kind === "period_start" || kind === "period_end") && <label className="form-field">Notes <span className="metadata">(optional)</span>
      <textarea rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
    </label>}
    {kind === "flow" && <label className="form-field">Flow level
      <select value={level} onChange={(event) => setLevel(event.target.value)}>
        {flowLevels.map((value) => <option value={value} key={value}>{titleCase(value)}</option>)}
      </select>
    </label>}
    {kind === "symptom" && <div className="form-grid">
      <label className="form-field">Symptom name
        <input value={name} required maxLength={60} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="form-field">Severity, 1 to 5 <span className="metadata">(optional)</span>
        <input type="number" min={1} max={5} value={severity} onChange={(event) => setSeverity(event.target.value)} />
      </label>
    </div>}
    {kind === "note" && <label className="form-field">Note
      <textarea rows={3} maxLength={1000000} required value={text} onChange={(event) => setText(event.target.value)} />
    </label>}
    {kind === "checkin" && <div className="form-grid">
      {ratings.map((key) => <label className="form-field" key={key}>{titleCase(key)}
        <input type="number" min={key === "sleep_hours" ? 0 : 1} max={key === "sleep_hours" ? 24 : 5}
          step={key === "sleep_hours" ? "any" : 1} value={answers[key] ?? ""}
          onChange={(event) => setAnswers({ ...answers, [key]: event.target.value })} />
      </label>)}
    </div>}
    {error && <Message kind="error">{error}</Message>}
    <div className="button-row">
      <Button type="submit" disabled={busy}>{submitLabel}</Button>
      <Button variant="quiet" onClick={onCancel} disabled={busy}>Cancel edit</Button>
    </div>
  </form>;
}

export function normalizeSymptom(value: string) {
  const normalized = value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z][a-z0-9_]{0,59}$/.test(normalized) ? normalized : "";
}
