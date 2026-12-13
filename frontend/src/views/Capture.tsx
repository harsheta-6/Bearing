import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "../api/client";
import type { CandidateEvent, Confirmation, CsvPreviewRequest, CsvShape, DateOrder, Preview, QualityReport } from "../api/types";
import { Button, ButtonLink, Disclosure, Icon, Message } from "../components/common";
import { dateLabel, daysBetween, errorText, eventSummary, eventTypes, inputText, sources, shiftDate, titleCase, todayIso, wordCount } from "../display";
import { captureMethods } from "../route";
import type { CaptureMethod } from "../route";
import { normalizeSymptom, ProposalEditor } from "./ProposalEditor";

const info = {
  date: "Save one period start with a date you know.",
  csv: "Bring in a list of starts, daily flow or a wide symptom log. Review what Bearing finds before saving.",
  text: "Type a period start or a dated observation on each line. Review the dates before saving.",
  recall: "Give a range for when a period might have started. Bearing keeps both bounds with the saved date.",
};

const mappingFields = {
  date: "Date", flow: "Flow", period_start: "Period start marker", period_end: "Period end marker",
  notes: "Notes", symptom: "Symptom name", severity: "Symptom severity", tags: "Symptom tags", sleep_hours: "Sleep hours",
};

export function Capture({ method, id, dob, onSaved }: {
  method: CaptureMethod; id: string; dob: string; onSaved: () => void;
}) {
  return <div className="capture-page">
    <div className="page-heading"><h1>Add data</h1><p className="lede">Choose the format that matches what you have.</p></div>
    <nav className="capture-nav" aria-label="Ways to add data">
      {captureMethods.map(({ id, label, icon }) => <a href={`#/local/add/${id}`} key={id}
        aria-current={method === id ? "page" : undefined}><Icon name={icon} />{label}</a>)}
    </nav>
    <section className="capture-content">
      {method === "date" ? <DirectDate id={id} dob={dob} onSaved={onSaved} />
        : <ImportCapture key={method} method={method} id={id} dob={dob} onSaved={onSaved} />}
    </section>
  </div>;
}

function DirectDate({ id, dob, onSaved }: { id: string; dob: string; onSaved: () => void }) {
  const [typing, setTyping] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [radius, setRadius] = useState(0);
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  function resetReading() {
    setDate("");
    setChoices([]);
    setRadius(0);
    setError("");
    setSaved("");
  }

  const earliest = radius ? [dob, shiftDate(date, -radius)].sort()[1] : date;
  const latest = radius ? [todayIso(), shiftDate(date, radius)].sort()[0] : date;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setSaved("");
    setBusy(true);
    try {
      if (typing && !date) {
        const options = (await api.dateReadings(id, phrase.trim()))
          .filter(({ day }) => day >= dob && day <= todayIso());
        if (!options.length) throw new Error("Try a date between your birth date and today, like 3 March or yesterday.");
        setChoices(options.map(({ day }) => day));
        if (options.length === 1) {
          setDate(options[0].day);
          setRadius(options[0].uncertainty_days);
        }
        return;
      }
      const note = notes.trim();
      if (radius) {
        const preview = await api.previewRecall(id, { earliest_date: earliest, latest_date: latest, notes: note || null });
        if (!preview.report.rows_ok) throw new Error("Check your timeline for an existing start around this date.");
        const result = await api.confirm(id, { preview_id: preview.id, confirmed: true });
        if (!result.events.length) throw new Error("No new start was saved. Check your timeline.");
        setSaved(`Remembered start saved between ${dateLabel(earliest)} and ${dateLabel(latest)}.`);
      } else {
        const event = await api.logEvent(id, {
          type: "period_start", event_date: date, payload_json: note ? { notes: note } : {},
        });
        setSaved(`Period start saved for ${dateLabel(event.event_date)}.`);
      }
      setPhrase("");
      setRadius(0);
      setChoices([]);
      setDate("");
      setNotes("");
      onSaved();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <h2>Log a period start</h2><p>{info.date}</p>
    <form className="stack-form capture-form" onSubmit={submit}>
      <div className="button-row">
        <Button variant="secondary" disabled={busy} onClick={() => { resetReading(); setTyping(!typing); }}>
          {typing ? "Use calendar" : "Type a date"}
        </Button>
      </div>
      {typing ? <>
        <label className="form-field">Period start date
          <input required maxLength={80} disabled={busy} placeholder="3 March, mid March or yesterday"
            value={phrase} onChange={event => { resetReading(); setPhrase(event.target.value); }} />
        </label>
        <div aria-live="polite">
          {choices.length > 1 && <>
            <p>Which date did you mean?</p>
            <div className="button-row">{choices.map(day =>
              <Button key={day} disabled={busy} variant="secondary" aria-pressed={date === day}
                onClick={() => setDate(day)}>{dateLabel(day)}</Button>)}</div>
          </>}
          {date && <p>{radius ? `Remembered range from ${dateLabel(earliest)} to ${dateLabel(latest)}` : `Read as ${dateLabel(date)}`}</p>}
        </div>
      </> : <label className="form-field">Period start date
        <input type="date" required min={dob} max={todayIso()} value={date} onInput={(event) => setDate(event.currentTarget.value)} />
      </label>}
      <label className="form-field">Note <span className="metadata">(optional)</span>
        <textarea rows={2} disabled={busy} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </label>
      {error && <Message kind="error">{error}</Message>}
      {saved && <Message kind="success">{saved}</Message>}
      <div className="button-row"><Button type="submit" disabled={busy || (choices.length > 1 && !date)}>
          {typing && !date ? (busy ? "Checking..." : "Check date") : busy ? "Saving..." : "Save period start"}</Button>
        {saved && <ButtonLink variant="secondary" href="#/local/timeline">View timeline</ButtonLink>}</div>
    </form>
  </>;
}

type ImportMethod = Exclude<CaptureMethod, "date">;

function ImportCapture({ method, id, dob, onSaved }: {
  method: ImportMethod; id: string; dob: string; onSaved: () => void;
}) {
  const [csvMode, setCsvMode] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File>();
  const [csvText, setCsvText] = useState("");
  const [text, setText] = useState("");
  const [earliest, setEarliest] = useState("");
  const [latest, setLatest] = useState("");
  const [note, setNote] = useState("");
  const [order, setOrder] = useState<DateOrder>("auto");
  const [shape, setShape] = useState<CsvShape>("auto");
  const [scale, setScale] = useState<"0-4" | "0-3">("0-4");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [customMapping, setCustomMapping] = useState(false);
  const [mappingRequired, setMappingRequired] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState<Confirmation>();
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const phase = saved ? "saved" : preview ? "review" : "entry";
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (phase !== "entry") title.current?.focus();
  }, [phase]);

  function resetMapping() {
    setHeaders([]);
    setMapping({});
    setCustomMapping(false);
    setMappingRequired(false);
  }

  async function makePreview() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let next: Preview;
      if (method === "csv") {
        if (csvMode === "file" && !file) throw new Error("Choose a CSV file to preview.");
        if (file && csvMode === "file" && file.size > 1_000_000) throw new Error("Choose a file under 1 MB.");
        const body: CsvPreviewRequest = {
          filename: csvMode === "file" ? "imported-records.csv" : "pasted-records.csv",
          date_order: order, shape, flow_scale: scale,
        };
        if (csvMode === "file" && file) body.base64_data = await encodeFile(file);
        else body.text = csvText;
        if (customMapping || mappingRequired) {
          if (!mapping.date) throw new Error("Select the date column first.");
          body.mapping = Object.fromEntries(Object.entries(mapping).filter(([, header]) => header));
        }
        next = await api.previewCsv(id, body);
        setHeaders(next.headers);
        setMapping(next.mapping);
        setMappingRequired(false);
      } else if (method === "text") {
        next = await api.previewText(id, { text, date_order: order });
      } else {
        if (latest < earliest || daysBetween(earliest, latest) > 732) {
          throw new Error("Choose an ordered date range of at most 732 days.");
        }
        next = await api.previewRecall(id, { earliest_date: earliest, latest_date: latest, notes: note.trim() || null });
      }
      setPreview(next);
      setStale(false);
    } catch (error) {
      if (error instanceof ApiError && error.csvDateMappingRequired) {
        setMappingRequired(true);
        setHeaders(error.csvDateMappingRequired.headers);
      }
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(edits: Record<number, CandidateEvent | null>) {
    if (!preview || busy || stale) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.confirm(id, { preview_id: preview.id, confirmed: true, edits });
      setSaved(result);
      setPreview(undefined);
      setFile(undefined);
      setCsvText("");
      setText("");
      setEarliest("");
      setLatest("");
      setNote("");
      resetMapping();
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        setStale(true);
        setError("This preview expired or your timeline changed. Preview the same input again and reapply any edits you want to keep.");
      } else setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (saved) return <div className="capture-done">
    <h2 ref={title} tabIndex={-1}>Saved to your timeline</h2>
    <Message kind="success">{wordCount(saved.events.length, "observation")} saved.</Message>
    <Quality report={saved.report} />
    <div className="button-row">
      <ButtonLink href="#/local/timeline">View timeline</ButtonLink>
      <Button variant="secondary" onClick={() => setSaved(undefined)}>Add another {method === "csv" ? "CSV" : method === "text" ? "note" : "date range"}</Button>
    </div>
  </div>;
  if (preview) return <div className="review-panel">
    <h2 ref={title} tabIndex={-1}>Review your proposals</h2>
    <p>These observations are waiting for your confirmation. Edit or leave out anything you don’t want to save.</p>
    <PreviewReview key={preview.id} preview={preview} dob={dob} busy={busy} stale={stale} error={error}
      onConfirm={confirm} onRetry={() => void makePreview()}
      onBack={() => { setPreview(undefined); setStale(false); setError(""); }} />
  </div>;

  return <>
    <h2>{method === "csv" ? "Import a CSV" : method === "text" ? "Add a dated text note" : "Add a remembered date"}</h2>
    <p>{info[method]}</p>
    <form className="stack-form capture-form" onSubmit={(event) => { event.preventDefault(); void makePreview(); }}>
      {method === "csv" && <>
        <fieldset className="input-source">
          <legend>Where is your CSV?</legend>
          <label className="choice"><input type="radio" name="csv-source" checked={csvMode === "file"}
            onChange={() => { setCsvMode("file"); resetMapping(); }} /> Upload a file</label>
          <label className="choice"><input type="radio" name="csv-source" checked={csvMode === "paste"}
            onChange={() => { setCsvMode("paste"); resetMapping(); }} /> Paste CSV</label>
        </fieldset>
        {csvMode === "file" ? <label className="form-field">CSV or TSV file
          <input type="file" required={!file} accept=".csv,.tsv,text/csv,text/tab-separated-values"
            onChange={(event) => { setFile(event.target.files?.[0]); resetMapping(); setError(""); }} />
          <span className="metadata">{file ? `Selected: ${file.name}` : "File size limit: 1 MB."}</span>
        </label> : <label className="form-field">CSV text
          <textarea required rows={5} maxLength={1_000_000} spellCheck={false}
            placeholder={"date\n2026-04-02\n2026-05-01"}
            value={csvText} onChange={(event) => { setCsvText(event.target.value); resetMapping(); setError(""); }} />
        </label>}
        <Disclosure title="CSV options">
          <div className="form-grid">
            <label className="form-field">Date order
              <select value={order} onChange={(event) => setOrder(event.target.value as DateOrder)}>
                <option value="auto">Automatic · Flag ambiguous dates</option>
                <option value="day_first">Day first · DD/MM/YYYY</option>
                <option value="month_first">Month first · MM/DD/YYYY</option>
              </select>
            </label>
            <label className="form-field">Record format
              <select value={shape} onChange={(event) => setShape(event.target.value as CsvShape)}>
                <option value="auto">Detect from columns</option><option value="starts">Start dates</option>
                <option value="daily">Daily flow</option><option value="wide">Wide symptom log</option>
              </select>
            </label>
            <label className="form-field">Numeric flow scale
              <select value={scale} onChange={(event) => setScale(event.target.value as "0-4" | "0-3")}>
                <option value="0-4">0–4 · Includes spotting</option><option value="0-3">0–3 · None to heavy</option>
              </select>
            </label>
          </div>
        </Disclosure>
        {headers.length > 0 && <Mapping headers={headers} value={mapping} required={mappingRequired}
          onChange={(value) => { setMapping(value); setCustomMapping(true); }} />}
      </>}
      {method === "text" && <>
        <label className="form-field">Your dated note
          <textarea required rows={6} maxLength={20_000} value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <aside className="input-example"><strong>Try one of these</strong>
          <p>3 March: period started; heavy flow</p><p>Yesterday: cramps 3/5</p>
          <p className="metadata">A date on its own means a period start. For an approximate start, choose Type a date under Single date.</p>
        </aside>
        <label className="form-field">Date order
          <select value={order} onChange={event => setOrder(event.target.value as DateOrder)}>
            <option value="auto">Automatic · Day first if unclear</option>
            <option value="day_first">Day first</option>
            <option value="month_first">Month first</option>
          </select>
        </label>
      </>}
      {method === "recall" && <>
        <div className="form-grid">
          <label className="form-field">Earliest possible date
            <input type="date" required min={dob} max={todayIso()} value={earliest} onInput={(event) => setEarliest(event.currentTarget.value)} />
          </label>
          <label className="form-field">Latest possible date
            <input type="date" required min={earliest || dob} max={todayIso()} value={latest} onInput={(event) => setLatest(event.currentTarget.value)} />
          </label>
        </div>
        <label className="form-field">What helps you remember? <span className="metadata">(optional)</span>
          <textarea rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      </>}
      {error && <Message kind="error">{error}</Message>}
      <div className="button-row">
        <Button type="submit" disabled={busy}>{busy ? "Preparing preview…" : method === "csv" ? "Preview import" : "Preview observations"}</Button>
      </div>
    </form>
  </>;
}

async function encodeFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let first = 0; first < bytes.length; first += 32768) {
    binary += String.fromCharCode(...bytes.subarray(first, first + 32768));
  }
  return btoa(binary);
}

function Mapping({ headers, value, required, onChange }: {
  headers: string[]; value: Record<string, string>; required: boolean; onChange: (value: Record<string, string>) => void;
}) {
  const [symptom, setSymptom] = useState("");
  const [nameError, setNameError] = useState("");
  const fields = Object.entries(mappingFields).concat(Object.keys(value).filter((key) => key.startsWith("symptom."))
    .map((key) => [key, `Symptom: ${titleCase(key.slice(8))}`]));
  return <details className="disclosure mapping" open={required ? true : undefined}>
    <summary>{required ? "Choose the date column" : "Map columns"}<Icon name="chevron" /></summary>
    <div className="disclosure-body">
      <p>Match each field to one column in the file. Only the fields you choose will be imported.</p>
      <div className="form-grid">
        {fields.map(([key, label]) => <label className="form-field" key={key}>{label}
          <select value={value[key] ?? ""} onChange={(event) => onChange({ ...value, [key]: event.target.value })}>
            <option value="">{key === "date" ? "Choose a column" : "Leave out"}</option>
            {headers.map((header) => <option key={header} value={header}
              disabled={Object.entries(value).some(([field, selected]) => field !== key && selected === header)}>{header}</option>)}
          </select>
        </label>)}
      </div>
      <div className="custom-mapping">
        <label className="form-field">Add a separate symptom column
          <input type="text" placeholder="e.g. Headache" maxLength={60} value={symptom}
            onChange={(event) => { setSymptom(event.target.value); setNameError(""); }} />
        </label>
        <Button variant="secondary" onClick={() => {
          const normalized = normalizeSymptom(symptom);
          if (!normalized) { setNameError("Enter a symptom name starting with a letter."); return; }
          const field = `symptom.${normalized}`;
          onChange({ ...value, [field]: value[field] ?? "" });
          setSymptom("");
        }}>Add field</Button>
      </div>
      {nameError && <Message kind="error">{nameError}</Message>}
    </div>
  </details>;
}

function PreviewReview({ preview, dob, busy, stale, error, onConfirm, onRetry, onBack }: {
  preview: Preview; dob: string; busy: boolean; stale: boolean; error: string;
  onConfirm: (edits: Record<number, CandidateEvent | null>) => Promise<void>; onRetry: () => void; onBack: () => void;
}) {
  const [changes, setChanges] = useState<Record<number, CandidateEvent>>({});
  const [omissions, setOmissions] = useState<Set<number>>(() => new Set());
  const [editing, setEditing] = useState<number | null>(null);
  const [limit, setLimit] = useState(12);
  const count = preview.proposed_events.length;
  const anyAmbiguous = preview.report.issues.some((issue) => issue.code === "ambiguous_date");
  const rowIssues = new Map<number, string[]>();
  for (const issue of preview.report.issues) {
    const description = titleCase(inputText(issue.message ?? issue.code));
    if (typeof issue.row !== "number" || !description) continue;
    const descriptions = rowIssues.get(issue.row) ?? [];
    descriptions.push(description);
    rowIssues.set(issue.row, descriptions);
  }
  return <>
    <Quality report={preview.report} preview />
    {preview.csv_shape && <Disclosure title="Detected columns and format">
      <p>{titleCase(preview.csv_shape)} format · {preview.encoding} · {preview.delimiter === "\t" ? "Tab" : preview.delimiter === ";" ? "Semicolon" : "Comma"}</p>
      <dl className="mapping-preview">{Object.entries(preview.mapping).map(([field, header]) =>
        <div key={field}><dt>{mappingFields[field as keyof typeof mappingFields] ?? titleCase(field)}</dt><dd>{header}</dd></div>,
      )}</dl>
      {preview.derived_start_dates.length > 0 && <p>{wordCount(preview.derived_start_dates.length, "period start")} may be derived from the flow records.</p>}
    </Disclosure>}
    {anyAmbiguous && <Message>Some dates could be day-first or month-first. Go back and choose their order under CSV options.</Message>}
    {error && <Message kind="error">{error}</Message>}
    <div className="proposal-heading"><h3>Proposed observations</h3><span className="metadata">{count - omissions.size} of {count} selected for review</span></div>
    {count === 0 && <p>Nothing is ready to save. Review the issues and adjust your input.</p>}
    <ol className="proposal-list">
      {preview.proposed_events.slice(0, limit).map((proposal) => {
        const item = changes[proposal.id] ?? proposal.event;
        const omitted = omissions.has(proposal.id);
        const issues = rowIssues.get(proposal.row) ?? [];
        return <li className={`proposal${omitted ? " proposal--omitted" : ""}`} key={proposal.id}>
          <div className="proposal-row">
            <label className="proposal-include">
              <input type="checkbox" checked={!omitted} disabled={busy || stale} onChange={(event) => {
                const next = new Set(omissions);
                if (event.target.checked) next.delete(proposal.id);
                else { next.add(proposal.id); if (editing === proposal.id) setEditing(null); }
                setOmissions(next);
              }} />
              <span><span className="sr-only">Select </span><strong>{eventTypes[item.type]}</strong> <span>{dateLabel(item.event_date, true)}</span>
                <span className="metadata">Row {proposal.row} · {sources[preview.source]}{changes[proposal.id] ? " · Edited" : ""}</span>
              </span>
            </label>
            <Button variant="quiet" disabled={busy || omitted || stale}
              aria-expanded={editing === proposal.id} onClick={() => setEditing(editing === proposal.id ? null : proposal.id)}>
              {editing === proposal.id ? "Close edit" : "Edit"}
            </Button>
          </div>
          {eventSummary(item) && <p className="proposal-context">{eventSummary(item)}</p>}
          {issues.length > 0 && <div className="proposal-issues">
            <strong>{changes[proposal.id] ? "Original preview issues for this row" : "Preview issues for this row"}</strong>
            <ul>{issues.slice(0, 3).map((message, index) => <li key={index}>{message}</li>)}</ul>
          </div>}
          {editing === proposal.id && <ProposalEditor initial={item} recalled={preview.source === "recalled"}
            minDate={dob} maxDate={preview.as_of_date}
            onApply={(updated) => { setChanges({ ...changes, [proposal.id]: updated }); setEditing(null); }}
            onCancel={() => setEditing(null)} />}
        </li>;
      })}
    </ol>
    {limit < count && <Button variant="quiet" onClick={() => setLimit((value) => value + 12)}>Show more proposals</Button>}
    <div className="button-row review-actions">
      {stale ? <Button onClick={onRetry} disabled={busy}>{busy ? "Preparing preview…" : "Preview again"}</Button>
        : <Button disabled={busy || count === omissions.size || editing !== null} onClick={() => {
          const edits = { ...changes } as Record<number, CandidateEvent | null>;
          omissions.forEach((value) => { edits[value] = null; });
          void onConfirm(edits);
        }}>{busy ? "Saving…" : "Confirm and save"}</Button>}
      <Button variant="secondary" disabled={busy} onClick={onBack}>{preview.csv_shape ? "Change import settings" : "Back to input"}</Button>
    </div>
  </>;
}

function Quality({ report, preview = false }: { report: QualityReport; preview?: boolean }) {
  const counts = [
    ["Read", report.rows_read], ["Accepted", report.rows_ok], ["Duplicates", report.dupes_removed],
    ["Rejected", report.rejected], ["Flagged", report.flagged],
  ] as const;
  return <div className="quality-report">
    <dl className="quality-counts">
      {counts.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    <p className="metadata">Counts refer to input rows. One row may produce several observations.
      {report.flagged > 0 ? " Flagged rows are included in the accepted count." : ""}
      {preview ? " Bearing checks edited and selected proposals again when you confirm." : ""}
    </p>
    {report.issues.length > 0 && <Disclosure title={`Review ${wordCount(report.issues.length, "issue")}`}>
      <ul className="reason-list issue-list">{report.issues.map((issue, index) => <li key={index}>
        <strong>{issue.line ? `Line ${inputText(issue.line)}, clause ${inputText(issue.clause)}`
          : issue.row ? `Row ${inputText(issue.row)}` : "Import"}{issue.field ? ` · ${titleCase(inputText(issue.field))}` : ""}</strong>
        <p>{titleCase(inputText(issue.message ?? issue.code))}</p>
      </li>)}</ul>
    </Disclosure>}
  </div>;
}
