import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Action, Field, Heading, IconAction, styles } from "./Controls";
import { describe, ObservationEdit, types } from "./Logging";
import type { ObservationEditor } from "./Logging";
import { colors } from "./tokens";
import { birthBound, history, historyDays, pubertyReadingOnly } from "./workspace";
import type { Workspace } from "./workspace";
import type { Event, GapPair, Observation } from "bearing-core";

const dayFormatter = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const fullDate = (day: string) => dayFormatter.format(new Date(`${day}T00:00:00Z`));

type SaveDay = (date: string, edits: ReadonlyMap<string, Observation | null>, done: () => void) => void;

export function History({ workspace, today, busy, saveDay, answerGap, addMissing, exportPdf }: {
  workspace: Workspace; today: string; busy: boolean;
  saveDay: SaveDay;
  answerGap: (pair: GapPair, answer: "resolved" | "unknown") => void;
  addMissing: (pair: GapPair, date: string) => void;
  exportPdf: () => void;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [expanded, setExpanded] = useState("");
  const [gapDate, setGapDate] = useState("");
  const [limit, setLimit] = useState(16);
  const { events, starts, cycles } = history(workspace, today);
  const boundaries = new Map(starts.map(start => [start.anchor_event_id, start]));
  const gap = cycles.find(cycle => cycle.gap_status === "unconfirmed" && !cycle.answered_unknown);
  const query = search.trim().toLowerCase();
  const visible = historyDays(workspace, events).filter(day => day.entries.some(event =>
    [types[event.type], day.date, fullDate(day.date), describe(event)].join(" ").toLowerCase().includes(query)));
  return <View style={styles.panel}>
    <Heading>History</Heading>
    {pubertyReadingOnly(workspace.profile, today) ? <Text style={styles.body}>Your saved observations appear here.</Text>
      : !starts.length ? <Text style={styles.body}>Add a period start to begin your cycle history.</Text> : <View style={styles.card}>
      {cycles.slice(-6).map(cycle => {
        const uncertain = cycle.gap_status === "unconfirmed" || [cycle.start_event_id, cycle.next_start_event_id].some(id => {
          const start = boundaries.get(id);
          return !!start && (start.from_flow || start.date_uncertainty_days > 0);
        });
        return <View key={cycle.id}>
          <Text style={styles.body}>{cycle.start_date} · {cycle.length_days} days{uncertain ? " · uncertain" : ""}</Text>
          <View style={{ height: 10, width: `${Math.min(100, cycle.length_days / 0.6)}%`, borderRadius: 4,
            borderWidth: uncertain ? 1 : 0, borderStyle: uncertain ? "dashed" : "solid",
            borderColor: colors.muted, backgroundColor: uncertain ? colors.fog : colors.lagoon }} />
        </View>;
      })}
      <Text style={styles.body}>{starts.at(-1)?.date} · Open cycle</Text>
    </View>}
    {gap && <View style={styles.card} key={gap.id}>
      <Text style={styles.body}>Was there a period between {gap.start_date} and {gap.next_start_date}?</Text>
      <Field label="Missing period start · YYYY-MM-DD" value={gapDate} onChangeText={setGapDate} />
      <Action label="Add missing start" disabled={busy || !gapDate} run={() => addMissing([gap.start_date, gap.next_start_date], gapDate)} />
      <View style={styles.row}>
        <Action label="No missing period" selected={false} disabled={busy} run={() => answerGap([gap.start_date, gap.next_start_date], "resolved")} />
        <Action label="Not sure" selected={false} disabled={busy} run={() => answerGap([gap.start_date, gap.next_start_date], "unknown")} />
      </View>
    </View>}
    <Field label="Search saved observations" value={search} editable={!editing}
      onChangeText={value => { setSearch(value); setLimit(16); }} />
    {!visible.length && <Text style={styles.muted}>{events.length ? "No matching observations." : "No observations saved yet."}</Text>}
    {visible.slice(0, limit).map(day => {
      const date = fullDate(day.date);
      return <View key={day.date} style={styles.card}>
        <View style={dayStyles.header}>
          <Text accessibilityRole="header" style={[styles.body, dayStyles.date]}>{date}</Text>
          {day.changes.length > 0 && <IconAction icon="history" label={`Change history for ${date}`}
            expanded={expanded === day.date} disabled={busy}
            run={() => setExpanded(expanded === day.date ? "" : day.date)} />}
          <IconAction icon="edit" label={`Edit ${date}`} expanded={editing === day.date} disabled={busy || !!editing}
            run={() => setEditing(day.date)} />
        </View>
        <View style={styles.row}>{day.entries.map(entry => <View key={entry.id} style={dayStyles.chip}>
          <Text style={styles.muted} numberOfLines={2}>{types[entry.type]}{describe(entry) ? ` · ${describe(entry)}` : ""}
            {entry.payload_json.undated ? " · Date unknown" : ""}{boundaries.get(entry.id)?.from_flow ? " · Inferred period start" : ""}</Text>
        </View>)}</View>
        {expanded === day.date && <View style={styles.panel}>
          <Text accessibilityRole="header" style={styles.body}>Change history</Text>
          {day.changes.map(entry => <Text key={entry.id} style={styles.muted}>
            {workspace.undone?.includes(entry.id) ? "Removed" : entry.supersedes_id ? "Edited" : "Earlier version"} · {types[entry.type]}
            {describe(entry) ? ` · ${describe(entry)}` : ""}
          </Text>)}
        </View>}
        {editing === day.date && <DayEditor date={day.date} entries={day.entries} today={today} dob={birthBound(workspace.profile)}
          busy={busy} save={saveDay} close={() => setEditing("")} />}
      </View>;
    })}
    {visible.length > limit && <Action label="Show more" run={() => setLimit(current => current + 16)} selected={false} />}
    {!!events.length && <Action label="Share PDF summary" run={exportPdf} disabled={busy} />}
  </View>;
}

function DayEditor({ date, entries, today, dob, busy, save, close }: {
  date: string; entries: Event[]; today: string; dob: string; busy: boolean; save: SaveDay; close: () => void;
}) {
  const editors = useRef(new Map<string, ObservationEditor>());
  const [removed, setRemoved] = useState(new Set<string>());
  const [error, setError] = useState("");
  function submit() {
    try {
      const edits = new Map<string, Observation | null>();
      for (const entry of entries) {
        const editor = editors.current.get(entry.id);
        if (!editor) throw new Error("The editor is still opening. Try again.");
        edits.set(entry.id, removed.has(entry.id) ? null : editor.read());
      }
      setError("");
      save(date, edits, close);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check the changes for this day.");
    }
  }
  return <View style={styles.panel}>
    <Text style={styles.body} accessibilityRole="header">Edit day</Text>
    {entries.map(entry => <View key={entry.id} style={dayStyles.editor}>
      <Text style={styles.body}>{types[entry.type]}{removed.has(entry.id) ? " · Will be removed" : ""}</Text>
      <View style={removed.has(entry.id) && dayStyles.hidden}>
        <ObservationEdit initial={entry} today={today} dob={dob} busy={busy} editorRef={editor => {
          if (editor) editors.current.set(entry.id, editor);
          else editors.current.delete(entry.id);
        }} />
      </View>
      <Action label={removed.has(entry.id) ? `Keep ${types[entry.type].toLowerCase()}` : `Remove ${types[entry.type].toLowerCase()}`}
        selected={false} disabled={busy} run={() => setRemoved(current => {
          const next = new Set(current);
          if (!next.delete(entry.id)) next.add(entry.id);
          return next;
        })} />
    </View>)}
    {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
    <View style={styles.row}>
      <Action label="Save day" disabled={busy} run={submit} />
      <Action label="Cancel" selected={false} disabled={busy} run={close} />
    </View>
  </View>;
}

const dayStyles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center" },
  date: { flex: 1 },
  chip: { backgroundColor: colors.page, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, maxWidth: "100%" },
  editor: { gap: 8, borderTopWidth: 1, borderColor: colors.muted, paddingTop: 8 },
  hidden: { display: "none" },
});
