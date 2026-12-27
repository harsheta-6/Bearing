import { catalog, diarySymptoms, diaryWindowDays, matches, observationLabels, reasons } from "./catalog.ts";
import { deriveCycles, deriveStarts } from "./cycles.ts";
import type { Event, GapPair } from "./cycles.ts";
import { daysBetween, shiftDay } from "./dates.ts";

type Dates = Map<string, Set<string>>;
const fatigue = ["tiredness", "fatigue", "dizziness"];
const isHeavy = (event: Event) =>
  event.type === "flow" && ["heavy", "very_heavy"].includes(event.payload_json.level ?? "");

function add(groups: Dates, name: string, day: string) {
  if (!groups.has(name)) groups.set(name, new Set());
  groups.get(name)!.add(day);
}

function historyFor(events: readonly Event[], today: string, userId: string, resolved: readonly GapPair[], threshold: number) {
  const cutoff = shiftDay(today, -182);
  const dated = events.filter(event => event.event_date >= cutoff && event.event_date <= today);
  const starts = deriveStarts(dated);
  const exact = new Set(starts.filter(start => !start.from_flow && !start.date_uncertainty_days).map(start => start.date));
  const cycles = deriveCycles(userId, dated, resolved, threshold, starts);
  const comparable = (cycle: (typeof cycles)[number]) => cycle.eligible && exact.has(cycle.start_date) && exact.has(cycle.next_start_date);
  const usable = cycles.slice(-3).filter(comparable);
  const diary: Dates = new Map();
  let diaryCycles = 0;
  const byCycle = usable.map(cycle => {
    const groups: Dates = new Map();
    let hasDiary = false;
    for (const event of dated) {
      if (event.event_date < cycle.start_date || event.event_date >= cycle.next_start_date) continue;
      if (isHeavy(event)) add(groups, "heavy", event.event_date);
      const name = event.payload_json.name;
      if (cycle.gap_status === "confirmed" && event.source === "logged_same_day" &&
        event.type === "symptom" && name && diarySymptoms.includes(name) && event.payload_json.severity &&
        daysBetween(event.event_date, cycle.next_start_date) <= diaryWindowDays) {
        add(diary, name, event.event_date);
        hasDiary = true;
      }
      if (event.type === "symptom" && name && (fatigue.includes(name) || name === "cramps")) {
        add(groups, name, event.event_date);
      }
    }
    if (hasDiary) diaryCycles++;
    return { start: cycle.start_date, groups };
  });
  const heavy = byCycle.filter(cycle => cycle.groups.has("heavy"));
  const combined = heavy.filter(cycle => fatigue.some(name => cycle.groups.has(name)));
  const crampDays = new Map<number, number>();
  for (const cycle of byCycle) {
    for (const date of cycle.groups.get("cramps") ?? []) {
      const day = daysBetween(cycle.start, date) + 1;
      crampDays.set(day, (crampDays.get(day) ?? 0) + 1);
    }
  }
  const repeated = [...crampDays].filter(([, count]) => count >= 2).map(([day]) => day).sort((a, b) => a - b);
  const historical = new Map<string, { reason: string; dates: Dates }>();
  const heavyDates: Dates = new Map();
  for (const cycle of heavy) for (const date of cycle.groups.get("heavy") ?? []) add(heavyDates, "heavy", date);
  if (heavy.length >= 2) historical.set("heavy", {
    reason: `You logged heavy flow in ${heavy.length} of ${usable.length} comparable recent cycles.`, dates: heavyDates,
  });
  const ironDates: Dates = new Map();
  for (const cycle of combined) for (const [name, dates] of cycle.groups) {
    if (name !== "cramps") for (const date of dates) add(ironDates, name, date);
  }
  if (combined.length >= 2) historical.set("iron", {
    reason: `You logged heavy flow and tiredness or dizziness in ${combined.length} of ${usable.length} comparable recent cycles.`,
    dates: ironDates,
  });
  const cramps: Dates = new Map();
  for (const cycle of byCycle) for (const date of cycle.groups.get("cramps") ?? []) {
    if (repeated.includes(daysBetween(cycle.start, date) + 1)) add(cramps, "cramps", date);
  }
  if (repeated.length) historical.set("cramps", {
    reason: `You logged cramps on cycle day(s) ${repeated.join(", ")} in more than one recent cycle.`, dates: cramps,
  });
  const lengths = cycles.filter(comparable).map(cycle => cycle.length_days);
  const prior = lengths.slice(-7, -1);
  const baseline = lengths.length >= 4
    ? `Your latest completed cycle was ${lengths.at(-1)} days. Your previous comparable cycles ranged from ${Math.min(...prior)} to ${Math.max(...prior)} days.`
    : null;
  const sleepDays = new Set(dated.filter(event =>
    (event.type === "symptom" && ["poor_sleep", "sleep_disruption"].includes(event.payload_json.name ?? "")) ||
    (event.type === "checkin" && (event.payload_json.answers?.sleep ?? 5) <= 2)).map(event => event.event_date)).size;
  if (diaryCycles >= 2) historical.set("preperiod_diary", {
    reason: `You rated symptoms in the ${diaryWindowDays} days before ${diaryCycles} recorded period starts.`, dates: diary,
  });
  return { historical, baseline, sleepDays };
}

export interface ReadingOptions {
  today: string;
  userId: string;
  age: number;
  gapThreshold: number;
  resolved?: readonly GapPair[];
  diet?: string | null;
  contexts?: { diet?: string | null; condition?: readonly string[]; contraception?: "hormonal" | "copper_iud" };
  pause?: boolean;
}

export function matchReading(events: readonly Event[], options: ReadingOptions) {
  const { today, userId, age, gapThreshold, resolved = [], contexts = {}, pause = false } = options;
  const diet = options.diet || contexts.diet || "vegan";
  const groups: Dates = new Map();
  const ratings = new Map<string, number>();
  const cutoff = shiftDay(today, -27);
  const flowDays = new Set(events.filter(event =>
    event.type === "flow" && !["none", "spotting"].includes(event.payload_json.level ?? "")).map(event => event.event_date));
  for (const event of events) {
    const date = event.event_date;
    if (date < cutoff || date > today) continue;
    if (isHeavy(event)) add(groups, "heavy", date);
    const { name, answers } = event.payload_json;
    if (event.type === "symptom" && name) {
      if (name !== "pain" || flowDays.has(date)) {
        const topic = name === "pain" ? "cramps" : name;
        add(groups, topic, date);
      }
    } else if (event.type === "checkin") {
      if ((answers?.stress ?? 0) >= 4) add(groups, "stress", date);
      if ((answers?.sleep ?? 5) <= 2) add(groups, "poor_sleep", date);
      if ((answers?.energy ?? 5) <= 2) add(groups, "fatigue", date);
    }
  }
  for (const event of events) {
    const { name, severity } = event.payload_json;
    if (event.type !== "symptom" || !name || !severity) continue;
    const topic = name === "pain" && groups.get("cramps")?.has(event.event_date) && flowDays.has(event.event_date)
      ? "cramps" : name;
    const key = topic + "/" + event.event_date;
    ratings.set(key, Math.max(ratings.get(key) ?? 0, severity));
  }
  const signals = new Set(groups.keys());
  if (contexts.contraception) {
    for (const event of events) {
      if (event.type === "flow" && event.payload_json.level !== "none" && event.event_date >= cutoff && event.event_date <= today) {
        add(groups, "bleeding", event.event_date);
      }
    }
    if (groups.has("bleeding")) signals.add(contexts.contraception === "hormonal" ? "hormonal_bleeding" : "copper_bleeding");
  }
  const hasAny = (names: string[]) => names.some(name => signals.has(name));
  if (hasAny(fatigue)) {
    signals.add("fatigue");
    if (signals.has("heavy")) signals.add("iron");
  }
  if (hasAny(["low_mood", "mood_changes", "high_stress"])) signals.add("stress");
  if (hasAny(["poor_sleep", "sleep_disruption", "stress"])) signals.add("sleep");
  if (hasAny(["night_sweats", "hot_flashes", "hot_flushes"])) signals.add("sweats");
  if (hasAny(["irregular_cycles", "irregular_periods", "missed_three_periods"])) signals.add("irregular");
  if (contexts.condition?.includes("pcos")) signals.add("pcos");
  if (age >= 40) signals.add("bone");
  if (signals.has("heavy_training")) signals.add("training");
  if (pause || (hasAny(["missed_three_periods", "no_period_three_months"]) &&
    hasAny(["heavy_training", "restricted_eating"]))) signals.add("care");
  const { historical, baseline, sleepDays } = historyFor(events, today, userId, resolved, gapThreshold);
  if (contexts.contraception === "hormonal") historical.delete("preperiod_diary");
  for (const key of historical.keys()) signals.add(key);

  return catalog.filter(node => {
    if (signals.has("care") && node.reading.id !== "care") return false;
    return age >= node.min_age && (node.max_age === null || node.max_age === undefined || age < node.max_age + 1) &&
      (age >= 18 || node.reading.adolescent_safe) && (!node.diets.length || node.diets.some(value => value === diet)) &&
      (node.signal === null || signals.has(node.signal));
  }).map(node => {
    const topic = node.signal ?? "";
    const historic = historical.get(topic);
    const source = historic?.dates ?? groups;
    const observations = ((matches as Record<string, string[]>)[topic] ?? []).flatMap(term => {
      const dates = [...(source.get(term) ?? [])].sort();
      return dates.length ? [{ term, dates }] : [];
    });
    const sameDays = [...(groups.get("heavy") ?? [])].filter(day => fatigue.some(term => groups.get(term)?.has(day))).length;
    const details = observations.flatMap(({ term, dates }) => {
      const notes = [];
      if (term === "heavy") {
        let longest = 1;
        let run = 1;
        for (let index = 1; index < dates.length; index++) {
          run = daysBetween(dates[index - 1], dates[index]) === 1 ? run + 1 : 1;
          longest = Math.max(longest, run);
        }
        if (longest > 1) notes.push(`Your longest stretch of daily heavy-flow entries was ${longest} consecutive days.`);
      }
      const highest = Math.max(...dates.map(day => ratings.get(term + "/" + day) ?? 0));
      if (highest) notes.push(`${term === "cramps" ? "Pain and cramps" : title(term)} reached ${highest} out of 5 in the matched entries.`);
      return notes;
    });
    return {
      ...node.reading,
      matched_because: historic?.reason ?? (reasons as Record<string, string>)[topic] ?? null,
      observation_days: [...new Set(observations.flatMap(group => group.dates))].sort(),
      observation_groups: observations.map(({ term, dates }) => ({
        label: (observationLabels as Record<string, string>)[term] ?? title(term), dates,
      })),
      observation_note: details.join(" ") || null,
      timing_note: historic ? "Dates show when you logged symptoms. They cannot establish a cause."
        : topic === "iron" ? (sameDays
          ? `Heavy flow and tiredness, low energy or dizziness were logged together on ${sameDays} day${sameDays === 1 ? "" : "s"}.`
          : "These observations appear on different dates. Their timing alone cannot show whether they are related.") : null,
      history_note: ["cramps", "heavy", "iron", "irregular"].includes(topic) ? baseline
        : topic === "sleep" && sleepDays ? `You recorded sleep difficulties on ${sleepDays} days in the past 183 days.` : null,
    };
  });
}

function title(term: string): string {
  return term[0].toUpperCase() + term.slice(1).replaceAll("_", " ");
}
