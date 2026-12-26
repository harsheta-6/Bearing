import { activeEvents, createCorrection, dateReadings, deriveCycles, deriveStarts, evidenceFor, matchReading,
  observationIdentity, validateObservation } from "bearing-core";
import type { Event, GapPair, Observation, WeekContext } from "bearing-core";

export const workspaceId = "mobile-workspace.v1";
export const gapThreshold = 45;
export type AgeBand = "13–17" | "18–39" | "40+";
export type Profile = {
  id: string;
  ageBand: AgeBand;
  name?: string;
  dob?: string;
  pregnancy?: "pregnant" | "breastfeeding" | "postpartum" | "neither";
  restriction?: boolean;
  showBmi?: boolean;
  units?: "metric" | "imperial";
  readingContext?: WeekContext;
};
export type Measurement = { id: string; date: string; heightCm?: number; weightKg?: number; waistCm?: number };
export type Workspace = {
  version: 1;
  profile: Profile;
  events: Event[];
  resolved: GapPair[];
  unknown: GapPair[];
  metrics: Measurement[];
  undone?: string[];
};

export function localToday(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((field, index) => String(field).padStart(index ? 2 : 4, "0")).join("-");
}

export function exactDate(value: string, today: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateReadings(value, today)[0]?.kind === "exact";
}

export function ageFor(dob: string, today: string): number {
  if (!exactDate(dob, today) || dob > today) throw new Error("Enter a valid birth date as YYYY-MM-DD.");
  const years = Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - Number(today.slice(5) < dob.slice(5));
  if (years < 13 || years > 120) throw new Error("Choose an age range between 13 and 120.");
  return years;
}

export function ageBandFor(dob: string, today: string): AgeBand {
  const years = ageFor(dob, today);
  return years < 18 ? "13–17" : years < 40 ? "18–39" : "40+";
}

export function parseWorkspace(value: string): Workspace {
  const result = JSON.parse(value) as Workspace;
  if (!result || result.version !== 1 || !result.profile?.id ||
    !["13–17", "18–39", "40+"].includes(result.profile.ageBand) ||
    !Array.isArray(result.events) || !Array.isArray(result.resolved) ||
    !Array.isArray(result.unknown) || !Array.isArray(result.metrics)) {
    throw new Error("The mobile workspace could not be read.");
  }
  const ids = new Set<string>();
  const end = "9999-12-31";
  if (result.profile.dob && !exactDate(result.profile.dob, end)) throw new Error("Invalid profile birth date.");
  const context = result.profile.readingContext;
  if (context !== undefined && (!context || typeof context !== "object" || Array.isArray(context) ||
    (context.diet !== undefined && !["vegan", "vegetarian", "omnivore", "not_provided"].includes(context.diet)) ||
    (context.pcos !== undefined && !["declared", "none", "not_provided"].includes(context.pcos)) ||
    (context.contraception !== undefined && !["hormonal", "copper_iud", "none", "not_provided"].includes(context.contraception)))) {
    throw new Error("Invalid reading preferences.");
  }
  for (const event of result.events) {
    if (!event || event.user_id !== result.profile.id || typeof event.id !== "string" || ids.has(event.id) ||
      !["period_start", "period_end", "flow", "symptom", "checkin", "note"].includes(event.type)) {
      throw new Error("Invalid workspace observation.");
    }
    validateObservation(event, birthBound(result.profile), end, event.source === "recalled");
    ids.add(event.id);
  }
  if (result.events.some(event => event.supersedes_id && (!ids.has(event.supersedes_id) || event.supersedes_id === event.id)) ||
    (result.undone !== undefined && (!Array.isArray(result.undone) || result.undone.some(id => !ids.has(id))))) {
    throw new Error("Invalid workspace correction history.");
  }
  const validPairs = (pairs: GapPair[]) => pairs.every(pair => Array.isArray(pair) && pair.length === 2 &&
    exactDate(pair[0], end) && exactDate(pair[1], end) && pair[0] < pair[1]);
  if (!validPairs(result.resolved) || !validPairs(result.unknown) || result.metrics.some(item =>
    !item || typeof item.id !== "string" || !exactDate(item.date, end) ||
    [item.heightCm, item.weightKg, item.waistCm].every(value => value === undefined) ||
    [item.heightCm, item.weightKg, item.waistCm].some(value => value !== undefined && (!Number.isFinite(value) || value <= 0)))) {
    throw new Error("Invalid workspace gap or measurement.");
  }
  return result;
}

export function newWorkspace(profile: Profile): Workspace {
  return { version: 1, profile, events: [], resolved: [], unknown: [], metrics: [] };
}

export function history(workspace: Workspace) {
  const events = activeEvents(workspace.events, workspace.undone);
  const starts = deriveStarts(events);
  const cycles = deriveCycles(workspace.profile.id, events, workspace.resolved, gapThreshold, starts).map(cycle => ({
    ...cycle,
    answered_unknown: workspace.unknown.some(([start, next]) => start === cycle.start_date && next === cycle.next_start_date),
  }));
  return { events, starts, cycles };
}

export function birthBound(profile: Profile): string {
  return profile.dob ?? "1900-01-01";
}

export function appendObservations(
  workspace: Workspace, entries: readonly Observation[], today: string, id: () => string,
  recordedAt: string, source: "extracted_text" | "imported" | "manual" = "manual",
): Workspace {
  const existing = activeEvents(workspace.events, workspace.undone);
  const additions: Event[] = [];
  for (const entry of entries) {
    const recalled = entry.date_uncertainty_days > 0 || "earliest_date" in entry.payload_json;
    const observation = validateObservation(entry, birthBound(workspace.profile), today, recalled);
    const inputSource = recalled ? "recalled" : source === "manual"
      ? (entry.event_date === today ? "logged_same_day" : "logged_late") : source;
    const candidates = [...existing, ...additions].filter(event =>
      observationIdentity(event) === observationIdentity(observation));
    if (candidates.some(event =>
      (event.type === "period_start" && !recalled && !event.date_uncertainty_days) ||
      (event.date_uncertainty_days === observation.date_uncertainty_days &&
        JSON.stringify(event.payload_json) === JSON.stringify(observation.payload_json)))) continue;
    const manual = ["logged_same_day", "logged_late"];
    if (candidates.some(event => event.source === inputSource || manual.includes(inputSource) && manual.includes(event.source))) {
      throw new Error("An entry of this type already exists for that date. Edit it in History.");
    }
    additions.push({
      ...observation, id: id(), user_id: workspace.profile.id, recorded_at: recordedAt, source: inputSource,
      quality_weight: { recalled: 0.5, extracted_text: 0.7, imported: 0.8, logged_same_day: 1, logged_late: 0.9 }[inputSource],
    });
  }
  return { ...workspace, events: [...workspace.events, ...additions] };
}

export function correctObservation(workspace: Workspace, originalId: string, entry: Observation, today: string, id: string, now: string): Workspace {
  const correction = createCorrection(workspace.events, workspace.profile.id, originalId, entry,
    { today, dob: birthBound(workspace.profile), id, recorded_at: now }, workspace.undone);
  return { ...workspace, events: [...workspace.events, correction] };
}

export function workspaceFromWeb(raw: string, today: string): Workspace {
  const data = JSON.parse(raw);
  const profile = data?.profile;
  if (data?.format !== "bearing-local-v1" || typeof profile?.id !== "string" || typeof profile.dob !== "string" ||
    !Array.isArray(data.events)) throw new Error("Invalid Bearing web profile.");
  const stage = newWorkspace({
    id: profile.id, ageBand: ageBandFor(profile.dob, today), dob: profile.dob,
    name: typeof profile.nickname === "string" ? profile.nickname.slice(0, 60) : undefined,
  });
  const ids = new Set<string>();
  stage.events = data.events.map((event: Event) => {
    if (!event || event.user_id !== stage.profile.id || typeof event.id !== "string" || ids.has(event.id) ||
      !["period_start", "period_end", "flow", "symptom", "checkin", "note"].includes(event.type)) {
      throw new Error("Invalid observation in the web export.");
    }
    ids.add(event.id);
    return { ...event, ...validateObservation(event, profile.dob, today, event.source === "recalled") };
  });
  if (stage.events.some(event => event.supersedes_id && (!ids.has(event.supersedes_id) || event.supersedes_id === event.id))) {
    throw new Error("The export has an invalid correction reference.");
  }
  stage.undone = Array.isArray(data.undone_events)
    ? data.undone_events.map((item: { event_id?: string }) => item.event_id).filter((id: string) => ids.has(id)) : [];
  function gaps(values: unknown): GapPair[] {
    if (!Array.isArray(values)) return [];
    return values.map(item => [item.start_date, item.next_start_date] as const).filter(([start, next]) =>
      typeof start === "string" && typeof next === "string" && exactDate(start, today) && exactDate(next, today) && start < next);
  }
  stage.resolved = gaps(data.gap_resolutions);
  stage.unknown = gaps(data.unknown_gaps);
  const context = Array.isArray(data.contexts) ? [...data.contexts].reverse().find(item =>
    item?.kind === "pregnancy_status" && item.valid_from <= today && (!item.valid_to || item.valid_to >= today)) : undefined;
  if (context?.value_json === "pregnant" || context?.value_json === "breastfeeding" || context?.value_json === "postpartum") {
    stage.profile.pregnancy = context.value_json;
  }
  return stage;
}

export function recordGapAnswer(workspace: Workspace, pair: GapPair, answer: "resolved" | "unknown"): Workspace {
  const cycle = history(workspace).cycles.find(cycle => cycle.start_date === pair[0] && cycle.next_start_date === pair[1]);
  if (cycle?.gap_status !== "unconfirmed") throw new Error("This gap is no longer awaiting review.");
  const without = (pairs: GapPair[]) => pairs.filter(([start, next]) => start !== pair[0] || next !== pair[1]);
  return {
    ...workspace, resolved: [...without(workspace.resolved), ...(answer === "resolved" ? [pair] : [])],
    unknown: [...without(workspace.unknown), ...(answer === "unknown" ? [pair] : [])],
  };
}

export function metricsAllowed(profile: Profile, today: string, events: readonly Event[] = []): boolean {
  const age = profile.dob ? ageBandFor(profile.dob, today) : profile.ageBand;
  const restriction = events.some(event => event.type === "symptom" &&
    ["restricted_eating", "eating_disorder"].includes(event.payload_json.name ?? ""));
  return age !== "13–17" && !profile.restriction && !restriction && readingAllowed(profile);
}

export function readingAllowed(profile: Pick<Profile, "pregnancy">): boolean {
  return !profile.pregnancy || profile.pregnancy === "neither";
}

export function weekReading(workspace: Workspace, today: string) {
  const profile = workspace.profile;
  const context = profile.readingContext ?? {};
  const age = profile.dob ? ageFor(profile.dob, today) : { "13–17": 13, "18–39": 18, "40+": 40 }[profile.ageBand];
  const cards = readingAllowed(profile) ? matchReading(activeEvents(workspace.events, workspace.undone), {
    today, userId: profile.id, age, gapThreshold, resolved: workspace.resolved,
    diet: context.diet !== "not_provided" ? context.diet : undefined,
    contexts: {
      condition: context.pcos === "declared" ? ["pcos"] : [],
      contraception: context.contraception === "hormonal" || context.contraception === "copper_iud" ? context.contraception : undefined,
    },
  }).filter(card => !!evidenceFor(card.id)) : [];
  return { age, context, cards };
}

export function measurement(
  input: { id: string; date: string; height: string; weight: string; waist: string; inches: string },
  profile: Profile, today: string,
): Measurement {
  if (!metricsAllowed(profile, today)) throw new Error("Body measurements are unavailable in this profile.");
  if (!exactDate(input.date, today) || input.date < birthBound(profile) || input.date > today) throw new Error("Enter a valid measurement date.");
  const read = (value: string) => {
    if (!value.trim()) return undefined;
    if (!/^\d+(?:[.,]\d+)?$/.test(value.trim())) throw new Error("Use positive numbers for measurements.");
    const number = Number(value.replace(",", "."));
    if (!Number.isFinite(number) || number <= 0) throw new Error("Use positive numbers for measurements.");
    return number;
  };
  const height = read(input.height);
  const weight = read(input.weight);
  const waist = read(input.waist);
  const imperial = profile.units === "imperial";
  const inches = input.inches.trim() === "0" ? 0 : read(input.inches);
  if (imperial && ((height !== undefined && !Number.isInteger(height)) || (inches ?? 0) >= 12)) {
    throw new Error("Enter whole feet and inches from 0 up to 12.");
  }
  const heightCm = imperial ? (height || inches ? ((height ?? 0) * 12 + (inches ?? 0)) * 2.54 : undefined) : height;
  const weightKg = imperial && weight !== undefined ? weight * 0.45359237 : weight;
  const waistCm = imperial && waist !== undefined ? waist * 2.54 : waist;
  if (heightCm === undefined && weightKg === undefined && waistCm === undefined) throw new Error("Enter at least one measurement.");
  return { id: input.id, date: input.date, heightCm, weightKg, waistCm };
}

export function displayedBmi(workspace: Workspace, today: string): number | undefined {
  if (!workspace.profile.showBmi || !metricsAllowed(workspace.profile, today, history(workspace).events)) return undefined;
  const sorted = [...workspace.metrics].sort((a, b) => b.date.localeCompare(a.date));
  const height = sorted.find(record => record.heightCm)?.heightCm;
  const weight = sorted.find(record => record.weightKg)?.weightKg;
  if (height && weight) {
    const bmi = weight / ((height / 100) ** 2);
    if (Number.isFinite(bmi)) return Math.round(bmi * 10) / 10;
  }
}
