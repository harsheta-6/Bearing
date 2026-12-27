import { activeEvents, createCorrection, dateReadings, deriveCycles, deriveStarts, evidenceFor, matchReading,
  observationIdentity, validateObservation } from "bearing-core";
import type { Event, GapPair, Observation, WeekContext } from "bearing-core";
import { ageMonthsFor, birthDateBounds, minimumAgeMonths, requireEligibleBirthDate } from "./birthDate.ts";
import { cleanAnswers, onboardingAnswers } from "./onboarding.ts";
import type { Answers } from "./onboarding.ts";

export const workspaceId = "mobile-workspace.v1";
export const gapThreshold = 45;
export type Profile = {
  id: string;
  name?: string;
  dob?: string;
  periods?: "started" | "not_started";
  pregnancy?: "pregnant" | "breastfeeding" | "postpartum" | "neither";
  restriction?: boolean;
  bodySettings?: { reference?: "who" | "asian_action_points"; hidden?: boolean; hideBmi?: boolean };
  units?: "metric" | "imperial";
  readingContext?: WeekContext;
  setupContext?: Answers;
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

export function profileAgeMonths(profile: Profile, today: string): number | undefined {
  if (!profile.dob || birthDateBounds(profile.dob).latest > today) return undefined;
  return ageMonthsFor(profile.dob, today);
}

export function pubertyReadingOnly(profile: Profile, today: string): boolean {
  const months = profileAgeMonths(profile, today);
  return profile.periods === "not_started" || (months !== undefined && months < 13 * 12);
}

export function parseWorkspace(value: string, today = localToday()): Workspace {
  const result = JSON.parse(value) as Workspace & { profile: Profile & { ageBand?: unknown; showBmi?: unknown } };
  if (!result || result.version !== 1 || !result.profile?.id ||
    !Array.isArray(result.events) || !Array.isArray(result.resolved) ||
    !Array.isArray(result.unknown) || !Array.isArray(result.metrics)) {
    throw new Error("The mobile workspace could not be read.");
  }
  const ids = new Set<string>();
  const end = "9999-12-31";
  if (result.profile.dob !== undefined) {
    if (typeof result.profile.dob !== "string") throw new Error("Invalid profile birth date.");
    requireEligibleBirthDate(result.profile.dob, today);
  }
  delete result.profile.ageBand;
  if (result.profile.showBmi === false && result.profile.bodySettings?.hideBmi === undefined) {
    result.profile.bodySettings = { ...result.profile.bodySettings, hideBmi: true };
  }
  delete result.profile.showBmi;
  const body = result.profile.bodySettings;
  if (body !== undefined && (!body || typeof body !== "object" || Array.isArray(body) ||
    (body.reference !== undefined && !["who", "asian_action_points"].includes(body.reference)) ||
    (body.hidden !== undefined && typeof body.hidden !== "boolean") || (body.hideBmi !== undefined && typeof body.hideBmi !== "boolean"))) {
    throw new Error("Invalid body display settings.");
  }
  if (result.profile.setupContext !== undefined) result.profile.setupContext = cleanAnswers(result.profile.setupContext);
  if (result.profile.periods !== undefined && !["started", "not_started"].includes(result.profile.periods)) {
    throw new Error("Invalid period history preference.");
  }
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

export function newWorkspace(profile: Profile, today = localToday()): Workspace {
  requireEligibleBirthDate(profile.dob ?? "", today);
  return { version: 1, profile, events: [], resolved: [], unknown: [], metrics: [] };
}

export function workspaceFromOnboarding(input: Answers, today: string, id: () => string, now: string): Workspace {
  const answers = onboardingAnswers(input, today);
  const { dob, name, units, periods, pregnancy, restriction, diet, contraception, conditions, lastStart,
    height, inches, weight, waist, bmiReference, ...context } = answers;
  const readingContext: WeekContext = {};
  if (diet === "omnivore" || diet === "vegetarian" || diet === "vegan") readingContext.diet = diet;
  if (contraception === "hormonal" || contraception === "copper_iud" || contraception === "none") readingContext.contraception = contraception;
  if (Array.isArray(conditions) && conditions.includes("pcos")) readingContext.pcos = "declared";
  const profile: Profile = { id: id(), dob: String(dob) };
  if (typeof name === "string") profile.name = name;
  if (units === "metric" || units === "imperial") profile.units = units;
  if (periods === "started" || periods === "not_started") profile.periods = periods;
  else if (periods) context.periods = periods;
  if (pregnancy === "pregnant" || pregnancy === "postpartum" || pregnancy === "breastfeeding" || pregnancy === "neither") profile.pregnancy = pregnancy;
  if (restriction === "yes") profile.restriction = true;
  if (Object.keys(readingContext).length) profile.readingContext = readingContext;
  if (conditions) context.conditions = conditions;
  if (Object.keys(context).length) profile.setupContext = context;
  if (bmiReference === "who" || bmiReference === "asian_action_points") profile.bodySettings = { reference: bmiReference };
  let workspace = newWorkspace(profile, today);
  if (typeof lastStart === "string") workspace = appendObservations(workspace, [{ type: "period_start", event_date: lastStart,
    date_uncertainty_days: 0, payload_json: {} }], today, id, now);
  if (height || inches || weight || waist) workspace.metrics.push(measurement({ id: id(), date: today,
    height: String(height ?? ""), inches: String(inches ?? ""), weight: String(weight ?? ""), waist: String(waist ?? "") }, profile, today));
  return workspace;
}

export function history(workspace: Workspace, today = localToday()) {
  const events = activeEvents(workspace.events, workspace.undone);
  if (pubertyReadingOnly(workspace.profile, today)) return { events, starts: [], cycles: [] };
  const starts = deriveStarts(events);
  const cycles = deriveCycles(workspace.profile.id, events, workspace.resolved, gapThreshold, starts).map(cycle => ({
    ...cycle,
    answered_unknown: workspace.unknown.some(([start, next]) => start === cycle.start_date && next === cycle.next_start_date),
  }));
  return { events, starts, cycles };
}

export function historyDays(workspace: Workspace, events: readonly Event[]) {
  const days = new Map<string, { date: string; entries: Event[]; changes: Event[] }>();
  for (const entry of [...events].reverse()) {
    const day = days.get(entry.event_date) ?? { date: entry.event_date, entries: [], changes: [] };
    day.entries.push(entry);
    days.set(day.date, day);
  }
  const activeIds = new Set(events.map(entry => entry.id));
  for (const entry of [...workspace.events].reverse()) {
    if (activeIds.has(entry.id) && !entry.supersedes_id) continue;
    days.get(entry.event_date)?.changes.push(entry);
  }
  return [...days.values()];
}

export function birthBound(profile: Profile): string {
  return profile.dob ? birthDateBounds(profile.dob).earliest : "1900-01-01";
}

type SaveSource = "extracted_text" | "imported" | "manual";
export type ObservationChange = {
  kind: "created" | "updated" | "unchanged" | "merged" | "skipped" | "deleted";
  entry: Observation;
  previous?: Observation;
};
export type ObservationSave = {
  workspace: Workspace;
  changes: ObservationChange[];
  writtenIds: string[];
  deletedIds?: string[];
  conflict?: { key: string; entry: Observation; existing: Observation[] };
};
type ConflictChoices = ReadonlyMap<string, "keep" | "replace">;

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

function normalized(entry: Observation, dob: string, today: string, recalled: boolean): Observation {
  const validated = validateObservation(entry, dob, today, recalled);
  if (validated.type !== "note") return validated;
  return { ...validated, payload_json: { ...validated.payload_json, text: String(validated.payload_json.text).trim() } };
}

function content(entry: Observation) {
  const { type, event_date, date_uncertainty_days, payload_json } = entry;
  const payload = type === "note" ? { ...payload_json, text: String(payload_json.text).trim() } : payload_json;
  return stableJson([type, event_date, date_uncertainty_days, payload]);
}

function saveIdentity(entry: Observation) {
  return observationIdentity(entry.type === "note"
    ? { ...entry, payload_json: { ...entry.payload_json, text: String(entry.payload_json.text).trim() } }
    : entry);
}

function mergeCheckIn(existing: Observation, incoming: Observation, replaceOverlaps = false): Observation | undefined {
  if (incoming.type !== "checkin") return;
  const { answers: before = {}, ...beforeContext } = existing.payload_json;
  const { answers: after = {}, ...afterContext } = incoming.payload_json;
  if (stableJson(beforeContext) !== stableJson(afterContext) ||
    (!replaceOverlaps && Object.keys(after).some(key => Object.hasOwn(before, key) && before[key] !== after[key]))) return;
  return { ...incoming, payload_json: { ...afterContext, answers: { ...before, ...after } } };
}

export function saveObservations(
  workspace: Workspace, entries: readonly Observation[], today: string, id: () => string,
  recordedAt: string, source: SaveSource = "manual", choices?: ConflictChoices,
): ObservationSave {
  const dob = birthBound(workspace.profile);
  let active = activeEvents(workspace.events, workspace.undone);
  const ids = new Set(workspace.events.map(event => event.id));
  const records: Event[] = [];
  const changes: ObservationChange[] = [];
  const changePositions = new Map<string, number>();
  for (const [index, entry] of entries.entries()) {
    const recalled = entry.date_uncertainty_days > 0 || "earliest_date" in entry.payload_json;
    let observation = normalized(entry, dob, today, recalled);
    const inputSource = recalled ? "recalled" : source === "manual"
      ? (entry.event_date === today ? "logged_same_day" : "logged_late") : source;
    const signature = content(observation);
    const candidates = active.filter(event =>
      saveIdentity(event) === saveIdentity(observation) &&
      (event.type !== "period_start" || (event.date_uncertainty_days > 0 || "earliest_date" in event.payload_json) === recalled));
    let kind: ObservationChange["kind"] = "created";
    const previous = candidates.length === 1 ? candidates[0] : undefined;
    const merged = previous && mergeCheckIn(previous, observation);
    if (candidates.some(event => content(event) === signature) || merged && previous && content(merged) === content(previous)) {
      changes.push({ kind: "unchanged", entry: observation });
      continue;
    }
    if (merged) {
      observation = merged;
      kind = "merged";
    } else if (candidates.length) {
      const key = stableJson([index, signature, candidates.map(event =>
        [records.includes(event) ? null : event.id, content(event)])]);
      const choice = choices?.get(key);
      if (choice === "keep") {
        changes.push({ kind: "skipped", entry: observation });
        continue;
      }
      if (choice !== "replace" || !previous) {
        return { workspace, changes: [], writtenIds: [], conflict: { key, entry: observation, existing: candidates } };
      }
      observation = mergeCheckIn(previous, observation, true) ?? observation;
      kind = "updated";
    }
    const recordId = id();
    if (ids.has(recordId)) throw new Error("An observation ID was reused. Try saving again.");
    ids.add(recordId);
    const saved: Event = {
      ...observation, id: recordId, user_id: workspace.profile.id, recorded_at: recordedAt, source: inputSource,
      quality_weight: { recalled: 0.5, extracted_text: 0.7, imported: 0.8, logged_same_day: 1, logged_late: 0.9 }[inputSource],
      ...(previous && { supersedes_id: previous.id }),
    };
    records.push(saved);
    active = [...active.filter(event => event.id !== previous?.id), saved];
    changePositions.set(saved.id, changes.length);
    changes.push({ kind, entry: observation, previous });
  }
  const superseded = new Set(records.map(record => record.supersedes_id));
  const staged = new Map(records.map(record => [record.id, record]));
  const hiddenChanges = new Set<number>();
  const writes = records.flatMap(record => {
    if (superseded.has(record.id)) {
      hiddenChanges.add(changePositions.get(record.id)!);
      return [];
    }
    let previousId = record.supersedes_id;
    while (previousId && staged.has(previousId)) previousId = staged.get(previousId)!.supersedes_id;
    if (previousId === record.supersedes_id) return [record];
    const position = changePositions.get(record.id)!;
    const previous = workspace.events.find(event => event.id === previousId);
    if (previous && content(previous) === content(record)) {
      changes[position] = { kind: "unchanged", entry: record };
      return [];
    }
    changes[position] = { ...changes[position], kind: previous ? changes[position].kind : "created", previous };
    return [{ ...record, supersedes_id: previousId }];
  });
  return { workspace: writes.length ? { ...workspace, events: [...workspace.events, ...writes] } : workspace,
    changes: changes.filter((_change, position) => !hiddenChanges.has(position)), writtenIds: writes.map(record => record.id) };
}

export function appendObservations(
  workspace: Workspace, entries: readonly Observation[], today: string, id: () => string,
  recordedAt: string, source: SaveSource = "manual",
): Workspace {
  const result = saveObservations(workspace, entries, today, id, recordedAt, source);
  if (result.conflict) throw new Error("This conflicts with a saved observation. Review it in History.");
  return result.workspace;
}

export function saveCorrection(workspace: Workspace, originalId: string, entry: Observation, today: string, id: string, now: string): ObservationSave {
  const active = activeEvents(workspace.events, workspace.undone);
  const original = active.find(event => event.id === originalId);
  const dob = birthBound(workspace.profile);
  const next = normalized(entry, dob, today, original?.source === "recalled");
  if (original && content(original) === content(next)) {
    return { workspace, changes: [{ kind: "unchanged", entry: next }], writtenIds: [] };
  }
  if (active.some(event => event.id !== originalId && content(event) === content(next))) {
    throw new Error("That observation is already present on the selected date. Choose a different date or edit the existing observation.");
  }
  const correction = createCorrection(workspace.events, workspace.profile.id, originalId, next,
    { today, dob, id, recorded_at: now }, workspace.undone);
  return { workspace: { ...workspace, events: [...workspace.events, correction] },
    changes: [{ kind: "updated", entry: correction, previous: original }], writtenIds: [id] };
}

export function correctObservation(workspace: Workspace, originalId: string, entry: Observation, today: string, id: string, now: string): Workspace {
  return saveCorrection(workspace, originalId, entry, today, id, now).workspace;
}

export function saveDayEdits(workspace: Workspace, day: string, edits: ReadonlyMap<string, Observation | null>,
  today: string, id: () => string, now: string): ObservationSave {
  const byId = new Map(activeEvents(workspace.events, workspace.undone)
    .filter(event => event.event_date === day).map(event => [event.id, event]));
  if ([...edits.keys()].some(key => !byId.has(key))) throw new Error("This day has changed. Reopen it to edit the latest entries.");
  const deletedIds = [...edits].filter(([, entry]) => entry === null).map(([key]) => key);
  const result: ObservationSave = {
    workspace: deletedIds.length ? { ...workspace, undone: [...(workspace.undone ?? []), ...deletedIds] } : workspace,
    writtenIds: [], deletedIds,
    changes: deletedIds.map(key => ({ kind: "deleted", entry: byId.get(key)! })),
  };
  for (const [key, entry] of edits) {
    if (!entry) continue;
    const correction = saveCorrection(result.workspace, key, entry, today, id(), now);
    result.workspace = correction.workspace;
    result.writtenIds.push(...correction.writtenIds);
    result.changes.push(...correction.changes);
  }
  return result;
}

export function undoObservationSave(workspace: Workspace, ids: readonly string[], deleted: readonly string[] = []): Workspace {
  const removed = new Set(ids);
  if ((!ids.length && !deleted.length) || deleted.some(id => !workspace.undone?.includes(id)) ||
    ids.some(id => !workspace.events.some(event => event.id === id) || workspace.undone?.includes(id)) ||
    workspace.events.some(event => event.supersedes_id && removed.has(event.supersedes_id) && !removed.has(event.id))) {
    throw new Error("These observations have changed since this save.");
  }
  return { ...workspace, events: workspace.events.filter(event => !removed.has(event.id)),
    ...(deleted.length ? { undone: workspace.undone?.filter(id => !deleted.includes(id)) } : {}) };
}

export function workspaceFromWeb(raw: string, today: string): Workspace {
  const data = JSON.parse(raw);
  const profile = data?.profile;
  if (data?.format !== "bearing-local-v1" || typeof profile?.id !== "string" || typeof profile.dob !== "string" ||
    !Array.isArray(data.events)) throw new Error("Invalid Bearing web profile.");
  requireEligibleBirthDate(profile.dob, today);
  const stage = newWorkspace({
    id: profile.id, dob: profile.dob,
    name: typeof profile.nickname === "string" ? profile.nickname.slice(0, 60) : undefined,
  }, today);
  const ids = new Set<string>();
  stage.events = data.events.map((event: Event) => {
    if (!event || event.user_id !== stage.profile.id || typeof event.id !== "string" || ids.has(event.id) ||
      !["period_start", "period_end", "flow", "symptom", "checkin", "note"].includes(event.type)) {
      throw new Error("Invalid observation in the web export.");
    }
    ids.add(event.id);
    return { ...event, ...validateObservation(event, birthBound(stage.profile), today, event.source === "recalled") };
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

export function recordGapAnswer(workspace: Workspace, pair: GapPair, answer: "resolved" | "unknown", today = localToday()): Workspace {
  const cycle = history(workspace, today).cycles.find(cycle => cycle.start_date === pair[0] && cycle.next_start_date === pair[1]);
  if (cycle?.gap_status !== "unconfirmed") throw new Error("This gap is no longer awaiting review.");
  const without = (pairs: GapPair[]) => pairs.filter(([start, next]) => start !== pair[0] || next !== pair[1]);
  return {
    ...workspace, resolved: [...without(workspace.resolved), ...(answer === "resolved" ? [pair] : [])],
    unknown: [...without(workspace.unknown), ...(answer === "unknown" ? [pair] : [])],
  };
}

export function metricsAllowed(profile: Profile, today: string, events: readonly Event[] = []): boolean {
  const age = profileAgeMonths(profile, today);
  const restriction = events.some(event => event.type === "symptom" &&
    ["restricted_eating", "eating_disorder"].includes(event.payload_json.name ?? ""));
  return age !== undefined && age >= 18 * 12 && !pubertyReadingOnly(profile, today) &&
    !profile.restriction && profile.setupContext?.eatingHistory !== "declared" && !restriction && readingAllowed(profile);
}

export function readingAllowed(profile: Pick<Profile, "pregnancy">): boolean {
  return !profile.pregnancy || profile.pregnancy === "neither";
}

export function weekReading(workspace: Workspace, today: string) {
  const profile = workspace.profile;
  const context = profile.readingContext ?? {};
  const months = profileAgeMonths(profile, today);
  const age = months === undefined ? 0 : months / 12;
  const cards = age >= minimumAgeMonths / 12 && !pubertyReadingOnly(profile, today) && readingAllowed(profile) ? matchReading(activeEvents(workspace.events, workspace.undone), {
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
  if (workspace.profile.bodySettings?.hideBmi || bodyAccess(workspace, today) !== "visible") return undefined;
  return measuredBmi(workspace.metrics, today);
}

function measuredBmi(metrics: readonly Measurement[], today: string) {
  const sorted = metrics.filter(record => record.date <= today).reverse().sort((a, b) => b.date.localeCompare(a.date));
  const height = sorted.find(record => record.heightCm)?.heightCm;
  const weight = sorted.find(record => record.weightKg)?.weightKg;
  if (height && weight) {
    const bmi = weight / ((height / 100) ** 2);
    if (Number.isFinite(bmi) && bmi > 0) return bmi;
  }
}

export function saveMeasurement(workspace: Workspace, entry: Measurement, today: string): Workspace {
  if (bodyAccess(workspace, today) !== "visible") throw new Error("Body measurements are unavailable for this profile.");
  const existing = workspace.metrics.find(record => record.id === entry.id);
  const candidates = existing ? [existing] : workspace.metrics;
  const equal = candidates.some(record => record.date === entry.date && record.heightCm === entry.heightCm &&
    record.weightKg === entry.weightKg && record.waistCm === entry.waistCm);
  return equal ? workspace : { ...workspace, metrics: [...workspace.metrics.filter(record => record.id !== entry.id), entry] };
}

export function bodyAccess(workspace: Workspace, today: string): "visible" | "hidden" | "unavailable" | "supportive" {
  const { profile } = workspace;
  const events = activeEvents(workspace.events, workspace.undone);
  const age = profileAgeMonths(profile, today);
  if (age === undefined || age < 18 * 12 || pubertyReadingOnly(profile, today) || !readingAllowed(profile)) return "unavailable";
  const symptoms = events.filter(event => event.type === "symptom").map(event => event.payload_json.name);
  if (profile.restriction || profile.setupContext?.eatingHistory === "declared" ||
    symptoms.some(name => name === "restricted_eating" || name === "eating_disorder")) return "supportive";
  const bmi = measuredBmi(workspace.metrics, today);
  if (bmi !== undefined && bmi < 16 && symptoms.some(name => name === "missed_three_periods" || name === "no_period_three_months")) {
    return "supportive";
  }
  return profile.bodySettings?.hidden ? "hidden" : "visible";
}

export function bmiBand(value: number, reference: NonNullable<NonNullable<Profile["bodySettings"]>["reference"]>) {
  const [middle, upper] = reference === "asian_action_points" ? [23, 27.5] : [25, 30];
  if (value < 18.5) return "Below the lower reference point";
  if (value < middle) return "Between the lower and first upper reference points";
  return value < upper ? "Between the two upper reference points" : "At or above the highest reference point";
}
