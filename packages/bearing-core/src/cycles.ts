import { v5 as uuid5 } from "uuid";
import { daysBetween } from "./dates.ts";
import { validateObservation } from "./validation.ts";

export interface Observation {
  type: "period_start" | "period_end" | "flow" | "symptom" | "checkin" | "note";
  event_date: string;
  date_uncertainty_days: number;
  payload_json: {
    level?: string;
    name?: string;
    severity?: number;
    duration_days?: number;
    answers?: Record<string, number>;
    [key: string]: unknown;
  };
}

export interface Event extends Observation {
  id: string;
  user_id: string;
  source: string;
  quality_weight: number;
  recorded_at?: string;
  batch_id?: string | null;
  supersedes_id?: string | null;
}

export function activeEvents(events: readonly Event[], undoneIds: Iterable<string> = []): Event[] {
  const excluded = new Set(undoneIds);
  const superseded = new Set(events.flatMap(event => event.supersedes_id ? [event.user_id + "/" + event.supersedes_id] : []));
  return events.filter(event => !excluded.has(event.id) && !superseded.has(event.user_id + "/" + event.id))
    .sort((a, b) => a.event_date.localeCompare(b.event_date) ||
      (a.recorded_at ?? "").localeCompare(b.recorded_at ?? "") || a.id.localeCompare(b.id));
}

export function observationIdentity(event: Observation) {
  const payload = event.payload_json;
  if (event.type === "note") return JSON.stringify([event.type, event.event_date, payload.text, payload.month]);
  const key = event.type === "symptom" ? payload.name : event.type === "checkin" ? payload.cadence : null;
  return JSON.stringify([event.type, event.event_date, key]);
}

export function createCorrection(
  history: readonly Event[], userId: string, originalId: string, replacement: Observation,
  metadata: { id: string; recorded_at: string; dob: string; today: string }, undoneIds: Iterable<string> = [],
): Event {
  const records = history.filter(event => event.user_id === userId);
  const active = activeEvents(records, undoneIds);
  const original = active.find(event => event.id === originalId);
  if (!original) throw new Error("The original observation is no longer active.");
  if (history.some(event => event.id === metadata.id)) throw new Error("The correction ID already exists.");
  const validated = validateObservation(replacement, metadata.dob, metadata.today, original.source === "recalled");
  const manual = ["logged_same_day", "logged_late"];
  const sources = manual.includes(original.source) ? manual : [original.source];
  if (active.some(event => event.id !== originalId && sources.includes(event.source) &&
    observationIdentity(event) === observationIdentity(validated))) {
    throw new Error("The correction conflicts with an active observation from the same source.");
  }
  const { type, event_date, date_uncertainty_days, payload_json } = validated;
  return { ...original, type, event_date, date_uncertainty_days, payload_json,
    id: metadata.id, recorded_at: metadata.recorded_at, supersedes_id: originalId };
}

export function deriveStarts(events: readonly Event[]) {
  const explicit = new Map<string, Event[]>();
  const flow = new Map<string, Event[]>();
  for (const event of events) {
    const target = event.type === "period_start" ? explicit : event.type === "flow" ? flow : null;
    if (target) target.set(event.event_date, [...(target.get(event.event_date) ?? []), event]);
  }

  const inferred = new Map<string, Event[]>();
  let lastFlow: string | undefined;
  let started = false;
  for (const date of [...flow.keys()].sort()) {
    const observations = flow.get(date)!.filter(event => event.payload_json.level !== "none");
    if (!observations.length) {
      lastFlow = undefined;
      started = false;
      continue;
    }
    if (!lastFlow || daysBetween(lastFlow, date) > 2) started = false;
    const bleeding = observations.filter(event => event.payload_json.level !== "spotting");
    if (bleeding.length && !started) {
      inferred.set(date, bleeding);
      started = true;
    }
    lastFlow = date;
  }

  return [...new Set([...explicit.keys(), ...inferred.keys()])].sort().map(date => {
    const starts = explicit.get(date) ?? [];
    const observations = [...starts, ...(inferred.get(date) ?? [])];
    return {
      date,
      anchor_event_id: (starts.length ? starts : observations).map(event => event.id).sort()[0],
      event_ids: observations.map(event => event.id).sort(),
      from_flow: !starts.length,
      sources: [...new Set(observations.map(event => event.source))].sort(),
      quality_weight: Math.min(...observations.map(event => event.quality_weight)),
      date_uncertainty_days: Math.max(...observations.map(event => event.date_uncertainty_days)),
    };
  });
}

export type GapPair = readonly [string, string];

export function deriveCycles(
  userId: string, events: readonly Event[], resolved: readonly GapPair[], threshold: number,
  starts = deriveStarts(events),
) {
  const resolvedKeys = new Set(resolved.map(pair => pair.join("/")));
  const durations = new Map(events.filter(event => event.type === "period_start" && event.payload_json.duration_days !== undefined)
    .map(event => [event.event_date, event.payload_json.duration_days]));
  const ends = events.filter(event => event.type === "period_end").map(event => event.event_date).sort();
  let endIndex = 0;
  return starts.slice(0, -1).map((start, index) => {
    const next = starts[index + 1];
    const length = daysBetween(start.date, next.date);
    const long = length > threshold;
    const flags = long ? ["long_interval", ...(length > 120 ? ["long_outlier"] : [])]
      : length < 15 ? ["short_interval"] : [];
    const gap_status = long
      ? (resolvedKeys.has(start.date + "/" + next.date) ? "skipped_confirmed" : "unconfirmed") : "confirmed";
    while (endIndex < ends.length && ends[endIndex] < start.date) endIndex++;
    const end = ends[endIndex];
    return {
      id: uuid5(`bearing:cycle:${userId}:${start.date}:${next.date}`, uuid5.URL),
      user_id: userId,
      start_event_id: start.anchor_event_id,
      next_start_event_id: next.anchor_event_id,
      start_date: start.date,
      next_start_date: next.date,
      length_days: length,
      period_days: end && end < next.date ? daysBetween(start.date, end) + 1 : durations.get(start.date) ?? null,
      quality_weight: Math.min(start.quality_weight, next.quality_weight),
      gap_status,
      eligible: gap_status !== "unconfirmed",
      flags,
      answered_unknown: false,
    };
  });
}
