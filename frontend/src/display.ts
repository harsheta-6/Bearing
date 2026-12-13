import type { CandidateEvent, JsonValue, Source, Stage } from "./api/types";

export const stages: Record<Stage, string> = {
  perimenopause: "Perimenopause",
  reproductive: "Reproductive years",
  adolescent: "Adolescence",
};

export const sources: Record<Source, string> = {
  logged_same_day: "Logged that day",
  logged_late: "Logged later",
  imported: "CSV import",
  extracted_text: "From a text note",
  recalled: "Recalled date",
};

export const eventTypes: Record<CandidateEvent["type"], string> = {
  period_start: "Period start",
  period_end: "Period end",
  flow: "Flow",
  symptom: "Symptom",
  checkin: "Check-in record",
  note: "Note",
};

export const scopeMessages: Record<string, string> = {
  under_13: "Bearing currently supports ages 13 and up.",
  pregnant: "You’ve shared that you’re pregnant.",
  breastfeeding: "You’ve shared that you’re breastfeeding.",
  postpartum: "You’ve shared that you’re postpartum.",
  not_started: "You’ve shared that your periods haven’t started.",
  stopped_12_months: "You’ve shared that your periods stopped at least 12 months ago.",
  hysterectomy: "You’ve shared that you’ve had a hysterectomy.",
  oophorectomy: "You’ve shared that you’ve had surgery to remove an ovary or your ovaries.",
};

export function dateLabel(value: string, short = false): string {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, {
    day: "numeric", month: short ? "short" : "long", year: "numeric",
  }).format(date);
}

export function todayIso() {
  const now = new Date();
  return [String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")].join("-");
}

export function daysBetween(first: string, second: string): number {
  return Math.round((Date.parse(second) - Date.parse(first)) / 86400000);
}

export function shiftDate(value: string, days: number) {
  return new Date(Date.parse(value) + days * 86400000).toISOString().slice(0, 10);
}

export function plainText(value: string) {
  return value.replace(/[_.]+/g, " ");
}

export function titleCase(value: string) {
  const word = plainText(value);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function wordCount(value: number, word: string, plural = `${word}s`): string {
  return `${value} ${value === 1 ? word : plural}`;
}

export function inputText(value: JsonValue | undefined): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function eventSummary(event: CandidateEvent) {
  const payload = event.payload_json ?? {};
  const first = inputText(payload.earliest_date);
  const last = inputText(payload.latest_date);
  if (first && last) return `Recalled between ${dateLabel(first, true)} and ${dateLabel(last, true)}`;
  if (event.type === "flow") return titleCase(inputText(payload.level));
  if (event.type === "symptom") {
    return `${titleCase(inputText(payload.name))}${payload.severity ? ` · Severity ${inputText(payload.severity)} of 5` : ""}`;
  }
  if (event.type === "checkin" && typeof payload.answers === "object" && payload.answers && !Array.isArray(payload.answers)) {
    const ratings = Object.entries(payload.answers).map(([name, value]) => `${titleCase(name)} ${inputText(value)}`).join(" · ");
    return [payload.cadence ? `${titleCase(inputText(payload.cadence))} check-in` : "", ratings, payload.reviewed_dates ? "Dates reviewed" : ""].filter(Boolean).join(" · ");
  }
  if (payload.duration_days) return [String(payload.duration_days) + " days", inputText(payload.notes)].filter(Boolean).join(" · ");
  return inputText(payload.notes ?? payload.text);
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Bearing couldn’t complete that request. Try again.";
}
