import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Field, Heading, styles } from "./Controls";
import { describe, ObservationEdit, types } from "./Logging";
import { colors } from "./tokens";
import { birthBound, history, pubertyReadingOnly } from "./workspace";
import type { Workspace } from "./workspace";
import type { GapPair, Observation } from "bearing-core";

export function History({ workspace, today, busy, correct, answerGap, addMissing, exportPdf }: {
  workspace: Workspace; today: string; busy: boolean;
  correct: (eventId: string, event: Observation, done: () => void) => void;
  answerGap: (pair: GapPair, answer: "resolved" | "unknown") => void;
  addMissing: (pair: GapPair, date: string) => void;
  exportPdf: () => void;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [gapDate, setGapDate] = useState("");
  const [limit, setLimit] = useState(16);
  const { events, starts, cycles } = history(workspace, today);
  const boundaries = new Map(starts.map(start => [start.anchor_event_id, start]));
  const gap = cycles.find(cycle => cycle.gap_status === "unconfirmed" && !cycle.answered_unknown);
  const visible = [...events].reverse().filter(event =>
    [types[event.type], event.event_date, describe(event)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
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
    <Field label="Search saved observations" value={search} onChangeText={value => { setSearch(value); setLimit(16); }} />
    {!visible.length && <Text style={styles.muted}>{events.length ? "No matching observations." : "No observations saved yet."}</Text>}
    {visible.slice(0, limit).map(event => <View key={event.id} style={styles.card}>
      <Text style={styles.body}>{types[event.type]} · {event.payload_json.undated ? "Date unknown" : event.event_date}</Text>
      {!!describe(event) && <Text style={styles.body}>{describe(event)}</Text>}
      {boundaries.get(event.id)?.from_flow && <Text style={styles.muted}>Period start inferred from this flow entry</Text>}
      {!!event.supersedes_id && <Text style={styles.muted}>Edited entry</Text>}
      {editing === event.id ? <ObservationEdit initial={event} today={today} dob={birthBound(workspace.profile)} busy={busy}
        onApply={entry => correct(event.id, entry, () => setEditing(""))} close={() => setEditing("")} />
        : <Action label="Edit" run={() => setEditing(event.id)} disabled={busy} selected={false} />}
    </View>)}
    {visible.length > limit && <Action label="Show more" run={() => setLimit(current => current + 16)} selected={false} />}
    {!!events.length && <Action label="Share PDF summary" run={exportPdf} disabled={busy} />}
  </View>;
}
