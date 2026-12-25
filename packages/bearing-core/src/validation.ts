import type { Observation } from "./cycles.ts";
import { dateReadings, daysBetween } from "./dates.ts";

const flows = new Map(Object.entries({
  none: "none", spotting: "spotting", light: "light", medium: "medium", heavy: "heavy", very_heavy: "very_heavy",
  no_flow: "none", no_bleeding: "none", spot: "spotting", spotted: "spotting", low: "light", moderate: "medium",
  normal: "medium", high: "heavy", n: "none", s: "spotting", l: "light", lt: "light", m: "medium",
  med: "medium", h: "heavy", hvy: "heavy",
}));

export function identifier(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function normalizeFlow(value: string): string | undefined {
  return flows.get(identifier(value));
}

function exactDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    dateReadings(value, value)[0]?.kind === "exact";
}

function keys(payload: Record<string, unknown>, required: string[], optional: string[] = []) {
  if (required.some(key => !Object.hasOwn(payload, key)) ||
    Object.keys(payload).some(key => !required.includes(key) && !optional.includes(key))) {
    throw new Error("Invalid observation fields.");
  }
}

function text(value: unknown, limit: number) {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > limit) throw new Error("Invalid observation text.");
}

function inRange(value: unknown, min: number, max: number, integer = true): boolean {
  return typeof value === "number" && (!integer || Number.isInteger(value)) && value >= min && value <= max;
}

export function validateObservation(event: Observation, dob: string, today: string, recalled = false): Observation {
  const { type, event_date: date, date_uncertainty_days: uncertainty, payload_json: payload } = event;
  if (!exactDate(date) || date < dob || date > today) throw new Error("Observation date is outside the allowed range.");
  if (recalled) {
    if (type !== "period_start") throw new Error("Recall only accepts period starts.");
    keys(payload, ["earliest_date", "latest_date"], ["notes"]);
    const { earliest_date: earliest, latest_date: latest } = payload;
    if (!exactDate(earliest) || !exactDate(latest) || earliest < dob || earliest > date || latest < date || latest > today ||
      uncertainty !== Math.max(daysBetween(earliest, date), daysBetween(date, latest))) {
      throw new Error("Invalid recall bounds or uncertainty.");
    }
    if ("notes" in payload) text(payload.notes, 2000);
    return event;
  }
  if (uncertainty !== 0) throw new Error("Uncertain dates require recall.");

  switch (type) {
    case "period_start":
    case "period_end":
      keys(payload, [], ["notes", ...(type === "period_start" ? ["duration_days"] : [])]);
      if ("notes" in payload) text(payload.notes, 2000);
      if ("duration_days" in payload && !inRange(payload.duration_days, 1, 99)) throw new Error("Invalid duration.");
      break;
    case "flow": {
      keys(payload, ["level"]);
      const level = typeof payload.level === "string" ? normalizeFlow(payload.level) : undefined;
      if (!level) throw new Error("Invalid flow level.");
      return { ...event, payload_json: { level } };
    }
    case "symptom": {
      keys(payload, ["name"], ["severity"]);
      const name = typeof payload.name === "string" ? identifier(payload.name) : "";
      if (!/^[a-z][a-z0-9_]{0,59}$/.test(name) ||
        ("severity" in payload && !inRange(payload.severity, 1, 5))) throw new Error("Invalid symptom or severity.");
      return { ...event, payload_json: { ...payload, name } };
    }
    case "note":
      keys(payload, ["text"], ["undated", "month", "lengths"]);
      text(payload.text, 1_000_000);
      if ("undated" in payload && payload.undated !== true) throw new Error("Invalid note date marker.");
      if ("month" in payload && (typeof payload.month !== "string" || !exactDate(payload.month + "-01") ||
        payload.month < dob.slice(0, 7) || payload.month > today.slice(0, 7))) throw new Error("Invalid note month.");
      if ("lengths" in payload && (!Array.isArray(payload.lengths) ||
        !payload.lengths.every(value => inRange(value, 1, 999)))) throw new Error("Invalid cycle lengths.");
      break;
    case "checkin": {
      keys(payload, ["answers"], ["cadence", "module", "reviewed_dates"]);
      const answers = payload.answers;
      if (!answers || typeof answers !== "object" || Array.isArray(answers) ||
        (!Object.keys(answers).length && !("cadence" in payload))) throw new Error("Invalid check-in answers.");
      if (Object.entries(answers).some(([name, value]) => name === "sleep_hours"
        ? !inRange(value, 0, 24, false)
        : !["sleep", "energy", "stress", "activity"].includes(name) || !inRange(value, 1, 5))) {
        throw new Error("Invalid check-in rating.");
      }
      if (("cadence" in payload && !["daily", "weekly", "monthly"].includes(String(payload.cadence))) ||
        ("module" in payload && !["general", "changes", "teen", "cycles"].includes(String(payload.module))) ||
        ("reviewed_dates" in payload && typeof payload.reviewed_dates !== "boolean")) {
        throw new Error("Invalid check-in context.");
      }
      break;
    }
  }
  return event;
}
