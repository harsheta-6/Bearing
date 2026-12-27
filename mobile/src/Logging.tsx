import { useImperativeHandle, useState } from "react";
import type { Ref } from "react";
import { Text, View } from "react-native";
import { activeEvents, parseNotes, validateObservation } from "bearing-core";
import type { NoteProposal, Observation } from "bearing-core";
import { Action, Field, Heading, styles } from "./Controls";
import { previewCsv } from "./imports";
import { birthBound, exactDate } from "./workspace";
import type { Workspace } from "./workspace";
import { useDraftField } from "./vault/drafts";

export const types: Record<Observation["type"], string> = {
  period_start: "Period start", period_end: "Period end", flow: "Flow",
  symptom: "Symptom", note: "Note", checkin: "Check-in",
};
const flowLevels = ["spotting", "light", "medium", "heavy", "very_heavy", "none"];
const symptoms = ["cramps", "tiredness", "headache", "poor_sleep", "mood_changes", "night_sweats"];
export const label = (value: string) => value.replaceAll("_", " ").replace(/^./, char => char.toUpperCase());

export function describe(entry: Observation): string {
  const { type, payload_json: payload } = entry;
  if (type === "flow") return label(payload.level ?? "");
  if (type === "symptom") return label(payload.name ?? "") + (payload.severity ? " · " + payload.severity + "/5" : "");
  if (type === "note") return String(payload.text ?? "");
  if (type === "checkin") return Object.entries(payload.answers ?? {}).map(([key, value]) => label(key) + " " + value).join(" · ");
  if (payload.earliest_date) return String(payload.earliest_date) + " to " + String(payload.latest_date);
  return "";
}

const observation = (type: Observation["type"], date: string, payload_json: Observation["payload_json"] = {}): Observation =>
  ({ type, event_date: date, date_uncertainty_days: 0, payload_json });

export type ObservationEditor = { read: () => Observation };

export function ObservationEdit({ initial, today, dob, onApply, close, busy, editorRef }: {
  initial: Observation; today: string; dob: string; onApply?: (value: Observation) => void; close?: () => void; busy: boolean;
  editorRef?: Ref<ObservationEditor>;
}) {
  const payload = initial.payload_json;
  const recalled = "earliest_date" in payload;
  const [date, setDate] = useState(initial.event_date);
  const [value, setValue] = useState(String(payload.level ?? payload.name ?? payload.text ?? ""));
  const [severity, setSeverity] = useState(String(payload.severity ?? ""));
  const [earliest, setEarliest] = useState(String(payload.earliest_date ?? ""));
  const [latest, setLatest] = useState(String(payload.latest_date ?? ""));
  const [duration, setDuration] = useState(String(payload.duration_days ?? ""));
  const [periodNotes, setPeriodNotes] = useState(String(payload.notes ?? ""));
  const [answers, setAnswers] = useState(() => Object.fromEntries(
    Object.entries(payload.answers ?? {}).map(([key, rating]) => [key, String(rating)]),
  ));
  const [error, setError] = useState("");
  function read() {
      const next = { ...payload };
      let uncertainty = 0;
      if (recalled) {
        next.earliest_date = earliest;
        next.latest_date = latest;
        uncertainty = Math.max(Date.parse(date) - Date.parse(earliest), Date.parse(latest) - Date.parse(date)) / 86400000;
      }
      if (initial.type === "flow") next.level = value;
      if (initial.type === "period_start" || initial.type === "period_end") {
        if (periodNotes.trim()) next.notes = periodNotes;
        else delete next.notes;
        if (initial.type === "period_start" && !recalled) {
          if (duration.trim()) next.duration_days = Number(duration);
          else delete next.duration_days;
        }
      }
      if (initial.type === "symptom") {
        next.name = value;
        if (severity) next.severity = Number(severity);
        else delete next.severity;
      }
      if (initial.type === "note") {
        next.text = value;
        if (date !== initial.event_date) {
          delete next.undated;
          delete next.month;
        }
        if (value !== payload.text) delete next.lengths;
      }
      if (initial.type === "checkin") {
        next.answers = Object.fromEntries(Object.entries(answers).filter(([, rating]) => rating !== "")
          .map(([name, rating]) => [name, Number(rating)]));
      }
      return validateObservation({
        type: initial.type, event_date: date, date_uncertainty_days: uncertainty, payload_json: next,
      }, dob, today, recalled);
  }
  useImperativeHandle(editorRef, () => ({ read }));
  function apply() {
    try {
      onApply?.(read());
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the entry."); }
  }
  return <View style={styles.card}>
    <Field label="Date · YYYY-MM-DD" value={date} onChangeText={setDate} editable={!busy} />
    {recalled && <>
      <Field label="Earliest date" value={earliest} onChangeText={setEarliest} editable={!busy} />
      <Field label="Latest date" value={latest} onChangeText={setLatest} editable={!busy} />
    </>}
    {initial.type === "period_start" && !recalled && <Field label="Duration in days (optional)" value={duration}
      onChangeText={setDuration} keyboardType="number-pad" editable={!busy} />}
    {(initial.type === "period_start" || initial.type === "period_end") && <Field label="Period note (optional)"
      value={periodNotes} onChangeText={setPeriodNotes} multiline editable={!busy} />}
    {initial.type === "flow" && <Choices values={flowLevels} value={value} onPick={setValue} disabled={busy} />}
    {initial.type === "symptom" && <>
      <Field label="Symptom" value={value} onChangeText={setValue} editable={!busy} />
      <Field label="Severity · 1 to 5 (optional)" value={severity} onChangeText={setSeverity} keyboardType="number-pad" editable={!busy} />
    </>}
    {initial.type === "note" && <Field label="Note" value={value} onChangeText={setValue} multiline editable={!busy} />}
    {initial.type === "checkin" && ["energy", "sleep", "stress", "activity", "sleep_hours"].map(key =>
      <Field key={key} label={label(key)} value={answers[key] ?? ""} keyboardType="decimal-pad" editable={!busy}
        onChangeText={rating => setAnswers(current => ({ ...current, [key]: rating }))} />)}
    {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
    {onApply && close && <View style={styles.row}>
      <Action label="Apply changes" run={apply} disabled={busy} />
      <Action label="Cancel" run={close} disabled={busy} selected={false} />
    </View>}
  </View>;
}

function Choices({ values, value, onPick, disabled = false }: {
  values: string[]; value: string; onPick: (value: string) => void; disabled?: boolean;
}) {
  return <View style={styles.row}>{values.map(item =>
    <Action label={label(item)} key={item} selected={item === value} disabled={disabled} run={() => onPick(item)} />)}</View>;
}

export function Today({ workspace, today, busy, save }: {
  workspace: Workspace; today: string; busy: boolean;
  save: (entries: Observation[], source?: "imported" | "extracted_text" | "manual", done?: () => void) => void;
}) {
  const [method, setMethod] = useDraftField<string>("today.method", "Period start");
  const [date, setDate] = useDraftField<string>("today.date", today);
  const [earliest, setEarliest] = useDraftField<string>("today.earliest", "");
  const [latest, setLatest] = useDraftField<string>("today.latest", "");
  const [flow, setFlow] = useDraftField<string>("today.flow", "");
  const [symptom, setSymptom] = useDraftField<string>("today.symptom", "");
  const [energy, setEnergy] = useDraftField<string>("today.energy", "");
  const [sleep, setSleep] = useDraftField<string>("today.sleep", "");
  const [stress, setStress] = useDraftField<string>("today.stress", "");
  const [moreRatings, setMoreRatings] = useDraftField<boolean>("today.moreRatings", false);
  const [severity, setSeverity] = useDraftField<string>("today.severity", "");
  const [text, setText] = useDraftField<string>("today.text", "");
  const [error, setError] = useState("");
  const [proposals, setProposals] = useState<NoteProposal[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [editing, setEditing] = useState<number>();
  const dob = birthBound(workspace.profile);
  const importing = method === "Write a note" || method === "Paste CSV";
  const active = activeEvents(workspace.events, workspace.undone);
  const reported = active.filter(event => event.event_date === today).length;

  function saveDirect() {
    setError("");
    try {
      const entries: Observation[] = [];
      if (method === "Period start") entries.push(observation("period_start", date));
      if (method === "Flow") entries.push(observation("flow", date, { level: flow }));
      if (method === "Check-in") {
        if (symptom) entries.push(observation("symptom", date, { name: symptom, ...(severity ? { severity: Number(severity) } : {}) }));
        if (flow) entries.push(observation("flow", date, { level: flow }));
        const answers = Object.fromEntries(Object.entries({ energy, sleep, stress })
          .filter(([, value]) => value.trim()).map(([name, value]) => [name, Number(value)]));
        if (Object.keys(answers).length) entries.push(observation("checkin", date, { answers }));
        if (!entries.length) throw new Error("Choose a symptom, flow level, or rating.");
      }
      if (method === "Remembered date") {
        if (!exactDate(earliest, today) || !exactDate(latest, today) || earliest > latest || latest > today || earliest < dob) {
          throw new Error("Enter an ordered range of dates on or before today.");
        }
        const span = (Date.parse(latest) - Date.parse(earliest)) / 86400000;
        if (span > 732) throw new Error("Choose a narrower range of dates.");
        const center = new Date(Date.parse(earliest) + Math.floor(span / 2) * 86400000).toISOString().slice(0, 10);
        entries.push({ ...observation("period_start", center, { earliest_date: earliest, latest_date: latest }), date_uncertainty_days: Math.ceil(span / 2) });
      }
      save(entries, "manual", () => {
        setFlow(""); setSymptom(""); setEnergy(""); setSeverity(""); setSleep(""); setStress("");
        setDate(today); setEarliest(""); setLatest("");
      });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the entry."); }
  }

  function review() {
    setError("");
    try {
      const next = method === "Paste CSV" ? previewCsv(text, dob, today) : parseNotes(text, today, dob, "auto", "auto", active);
      if (!next.length) throw new Error("Enter a note or CSV to review.");
      if (next.length > 200) throw new Error("Review up to 200 observations at a time. Split this import into smaller batches.");
      setSkipped(next.flatMap((item, index) => item.hint === "duplicate" ? [index] : []));
      setProposals(next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the import."); }
  }

  return <View style={styles.panel}>
    <Heading>Today</Heading>
    <Text style={styles.body}>{reported ? `${reported} observations saved today` : "Log what you noticed today or add an earlier date."}</Text>
    <View style={styles.row}>{["Period start", "Flow", "Check-in", "Remembered date", "Write a note", "Paste CSV"].map(item =>
      <Action key={item} label={item} selected={method === item} disabled={busy} run={() => {
        setMethod(item); setProposals([]); setEditing(undefined); setError("");
      }} />)}</View>
    {importing ? <>
      {!proposals.length ? <>
        <Field label={method} value={text} onChangeText={setText} editable={!busy} multiline maxLength={20_000} />
        <Text style={styles.muted}>{method === "Paste CSV"
          ? "Use YYYY-MM-DD. Headers are date and optional period_start, flow, symptom, severity, and note."
          : "Try 10th December 2026: I felt tired. Confirm dates and symptoms before saving."}</Text>
        <Action label="Review entries" run={review} disabled={busy || !text.trim()} />
      </> : <>
        <Text style={styles.body}>{proposals.length - skipped.length} selected to save</Text>
        {proposals.map(({ event, alternatives, hint }, index) => <View key={index} style={styles.card}>
          <Text style={styles.body}>{types[event.type]} · {event.payload_json.undated ? "Date unknown" : event.event_date}</Text>
          {!!describe(event) && <Text style={styles.body}>{describe(event)}</Text>}
          {hint !== "exact" && <Text style={styles.muted}>{label(hint)}</Text>}
          <View style={styles.row}>
            {alternatives.map(option => <Action key={option.event_date} label={"Use " + option.event_date} disabled={busy}
              run={() => setProposals(current => current.map((item, position) => position === index
                ? { event: option, alternatives: [], hint: "edited" } : item))} />)}
            <Action label={skipped.includes(index) ? "Include" : "Skip"} disabled={busy} selected={false} run={() => setSkipped(current =>
              current.includes(index) ? current.filter(item => item !== index) : [...current, index])} />
            <Action label="Edit" disabled={busy || skipped.includes(index)} selected={false} run={() => setEditing(index)} />
          </View>
          {editing === index && <ObservationEdit initial={event} today={today} dob={dob} busy={busy}
            close={() => setEditing(undefined)} onApply={updated => {
              setProposals(current => current.map((item, position) => position === index
                ? { event: updated, alternatives: [], hint: "edited" } : item));
              setEditing(undefined);
            }} />}
        </View>)}
        <Action label="Save selected entries" disabled={busy || proposals.length === skipped.length || editing !== undefined}
          run={() => save(proposals.filter((_, index) => !skipped.includes(index)).map(item => item.event),
            method === "Paste CSV" ? "imported" : "extracted_text", () => { setText(""); setProposals([]); })} />
        <Action label="Back to text" selected={false} disabled={busy} run={() => { setProposals([]); setEditing(undefined); }} />
      </>}
    </> : <>
      {method === "Remembered date" ? <>
        <Field label="Earliest possible date · YYYY-MM-DD" value={earliest} onChangeText={setEarliest} />
        <Field label="Latest possible date · YYYY-MM-DD" value={latest} onChangeText={setLatest} />
      </> : <Field label="Date · YYYY-MM-DD" value={date} onChangeText={setDate} />}
      {(method === "Flow" || method === "Check-in") && <>
        <Text style={styles.body}>{method === "Check-in" ? "Flow (optional)" : "Flow level"}</Text>
        <Choices values={flowLevels} value={flow} onPick={item => setFlow(item === flow ? "" : item)} />
      </>}
      {method === "Check-in" && <>
        <Text style={styles.body}>Symptom (optional)</Text>
        <Choices values={symptoms} value={symptom} onPick={item => setSymptom(item === symptom ? "" : item)} />
        {!!symptom && <Field label="Symptom severity · 1 to 5 (optional)" keyboardType="number-pad" value={severity} onChangeText={setSeverity} />}
        <Field label="Energy · 1 to 5 (optional)" keyboardType="number-pad" value={energy} onChangeText={setEnergy} />
        <Action label={moreRatings ? "Hide additional ratings" : "Add sleep or stress"}
          selected={false} run={() => setMoreRatings(value => !value)} />
        {moreRatings && <>
          <Field label="Sleep · 1 to 5 (optional)" keyboardType="number-pad" value={sleep} onChangeText={setSleep} />
          <Field label="Stress · 1 to 5 (optional)" keyboardType="number-pad" value={stress} onChangeText={setStress} />
        </>}
      </>}
      <Action label={method === "Period start" ? "Save period start" : "Save entry"} disabled={busy || method === "Flow" && !flow} run={saveDirect} />
    </>}
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
  </View>;
}
