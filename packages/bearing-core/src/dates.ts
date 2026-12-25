import type { DateOrder, DateReading } from "./index.ts";

export const months = new Map<string, number>();
const english = "january february march april may june july august september october november december".split(" ");
english.forEach((month, index) => {
  months.set(month, index + 1);
  months.set(month.slice(0, 3), index + 1);
});
months.set("sept", 9);
for (const names of [
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
  "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
]) names.split(" ").forEach((month, index) => months.set(month, index + 1));

export const yesterday = ["yesterday", "ayer", "hier"];
export const weekdays = "monday tuesday wednesday thursday friday saturday sunday".split(" ");
const numeric = /^(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?$/;
const dayMs = 86_400_000;

export function shiftDay(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * dayMs).toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

export function inferDateOrder(values: Iterable<string>): DateOrder {
  const orders = new Set<DateOrder>();
  for (const value of values) {
    const match = numeric.exec(value.trim());
    if (!match) continue;
    const a = Number(match[1]);
    const b = Number(match[3]);
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) orders.add("day_first");
    if (b > 12 && b <= 31 && a >= 1 && a <= 12) orders.add("month_first");
  }
  return orders.size === 1 ? [...orders][0] : "auto";
}

function reading(day: string, score = 1, kind = "exact", uncertainty_days = 0): DateReading {
  return { day, score, kind, uncertainty_days };
}

function iso(year: number, month: number, day: number): string {
  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

function leap(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function calendar(year: number | undefined, month: number, day: number, anchor: string): DateReading[] {
  if (month < 1 || month > 12 || day < 1 || day > 31) return [];
  if (year === undefined) {
    year = Number(anchor.slice(0, 4));
    if (iso(year, month, day) > anchor) year--;
    if (month === 2 && day === 29) while (year > 0 && !leap(year)) year--;
  }
  if (year < 1 || year > 9999) return [];
  const end = [31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (day <= end) return [reading(iso(year, month, day))];
  const last = iso(year, month, end);
  return [reading(last, 0.4, "repair"), reading(shiftDay(last, day - end), 0.3, "repair")];
}

function parseYear(raw: string | undefined, anchor: string): number | undefined {
  if (!raw) return undefined;
  if (raw.length === 4) return Number(raw);
  const year = Number(anchor.slice(0, 4));
  return year + (((Number(raw) - year + 50) % 100 + 100) % 100) - 50;
}

export function dateReadings(value: string, anchor: string, order: DateOrder = "auto"): DateReading[] {
  const text = value.trim().toLowerCase();
  const timestamp = /^(\d{4}-\d{2}-\d{2})[t ]\d{2}:\d{2}/.exec(text);
  if (timestamp) return Number.isFinite(Date.parse(text)) && dateReadings(timestamp[1], anchor)[0]?.kind === "exact"
    ? [reading(timestamp[1])] : [];
  const exact = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (exact) return calendar(Number(exact[1]), Number(exact[2]), Number(exact[3]), anchor);
  if (yesterday.includes(text)) return [reading(shiftDay(anchor, -1), 0.9, "relative")];
  const ago = /^(\d{1,4}) (day|week)s? ago$/.exec(text);
  if (ago) return [reading(shiftDay(anchor, -Number(ago[1]) * (ago[2] === "week" ? 7 : 1)), 0.9, "relative")];
  const weekday = text.startsWith("last ") ? weekdays.indexOf(text.slice(5)) : -1;
  if (weekday >= 0) {
    const current = new Date(anchor).getUTCDay();
    const offset = (current + 6 - weekday) % 7 || 7;
    return [reading(shiftDay(anchor, -offset), 0.9, "relative")];
  }
  const values = numeric.exec(text);
  if (values) {
    let a = Number(values[1]);
    let b = Number(values[3]);
    const year = parseYear(values[4], anchor);
    if (order === "month_first" || (order === "auto" && b > 12)) [a, b] = [b, a];
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && a !== b) {
      const first = calendar(year, b, a, anchor)[0];
      const second = calendar(year, a, b, anchor)[0];
      return first && second ? [reading(first.day, 0.6, "ambiguous"), reading(second.day, 0.4, "ambiguous")] : [];
    }
    return calendar(year, b, a, anchor);
  }
  const parts = text.replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,|\b(?:of|de)\b/g, " ").trim().split(/\s+/);
  if (parts.length < 2 || parts.length > 3 || (parts[2] && !/^(?:\d{2}|\d{4})$/.test(parts[2]))) return [];
  let [day, month] = parts;
  if (months.has(day)) [day, month] = [month, day];
  const monthNumber = months.get(month);
  if (!monthNumber) return [];
  const year = parseYear(parts[2], anchor);
  const approximate = new Map([["early", 5], ["mid", 15], ["end", 28]]).get(day);
  if (approximate) {
    const center = calendar(year, monthNumber, approximate, anchor)[0];
    return center ? [reading(center.day, 0.7, "approximate", 5)] : [];
  }
  return /^\d{1,2}$/.test(day) ? calendar(year, monthNumber, Number(day), anchor) : [];
}
