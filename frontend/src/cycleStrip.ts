import type { CycleView, FeatureSnapshot, Timeline } from "./api/types";

type Status = "confirmed" | "pending" | "unknown" | "approximate" | "open";
export type Interval = { start: string; days: number | null; status: Status };
type Range = [number, number];

export function localIntervals(timeline: Timeline, cycles: CycleView[]): Interval[] {
  const estimates = new Set(timeline.starts.filter(s => s.date_uncertainty_days > 0).map(s => s.date));
  const intervals = cycles.map<Interval>(cycle => ({
    start: cycle.start_date, days: cycle.length_days,
    status: cycle.answered_unknown ? "unknown" : !cycle.eligible ? "pending"
      : estimates.has(cycle.start_date) || estimates.has(cycle.next_start_date) ? "approximate" : "confirmed",
  }));
  const last = timeline.starts.at(-1);
  if (last) intervals.push({ start: last.date, days: null, status: "open" });
  return intervals;
}

export function exampleIntervals(snapshot: FeatureSnapshot): Interval[] {
  const raw = snapshot.features_json.cycle_intervals;
  const intervals: Interval[] = [];
  if (!Array.isArray(raw)) return intervals;
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { start, length_days, eligible, recalled } = item;
    if (!start || typeof start !== "object" || Array.isArray(start) ||
        typeof start.date !== "string" || typeof length_days !== "number") continue;
    intervals.push({ start: start.date, days: length_days,
      status: !eligible ? "pending" : recalled ? "approximate" : "confirmed" });
  }
  return intervals;
}

function range(values: number[]): Range {
  return [Math.min(...values), Math.max(...values)];
}

function describe([low, high]: Range) {
  return low === high ? `${low} days` : `${low} to ${high} days`;
}

function deviation(values: number[]) {
  const mean = values.reduce((sum, n) => sum + n, 0) / values.length;
  return Math.sqrt(values.reduce((sum, n) => sum + (n - mean) ** 2, 0) / values.length);
}

function direction(days: number, [low, high]: Range) {
  return days < low ? "shorter" : days > high ? "longer" : null;
}

export function summarize(intervals: Interval[], age: number, example = false) {
  const band: Range = age < 18 ? [21, 45] : [24, 38];
  const confirmed = intervals.flatMap(interval =>
    interval.status === "confirmed" && interval.days !== null ? [interval.days] : []);
  const usual = confirmed.length >= 3 ? range(confirmed.slice(-7, -1)) : null;
  const bars = intervals.map(interval => {
    const { days, status } = interval;
    if (status !== "confirmed" || days === null) return { ...interval, comparison: null, outside: null };
    const comparison = usual ? direction(days, usual) : null;
    const outside = direction(days, band);
    return { ...interval, comparison, outside };
  });
  const last = bars.filter(bar => bar.status !== "open").at(-1);
  const pending = bars.filter(bar => bar.status === "pending");
  const recent = confirmed.slice(-6);
  const widening = confirmed.length >= 12 && deviation(recent) > deviation(confirmed.slice(-12, -6));
  function takeaway() {
    if (pending.length && (!usual || last?.status === "pending")) {
      if (example) return "This example has a gap between recorded starts, so the interval is unconfirmed.";
      const start = new Date(pending.at(-1)!.start + "T12:00:00");
      const month = start.toLocaleDateString("en", { month: "long", year: "numeric" });
      return `Did you have another period in the gap starting in ${month}?`;
    }
    if (last?.status === "unknown") return "The latest gap is marked unknown and stays out of your usual range.";
    if (last?.status === "approximate") return `The latest interval is about ${last.days} days, based on a remembered date.`;
    if (!usual || !last) {
      const needed = 3 - confirmed.length;
      return example ? "This example needs three confirmed cycles before a pattern can be compared."
        : `Log ${needed} more ${needed === 1 ? "period" : "periods"} to start spotting trends.`;
    }
    if (widening && !last.comparison) return `Your cycles have varied more lately, ranging from ${describe(range(recent))}, which can have many causes.`;
    if (last.comparison) return `Your last cycle (${last.days} days) was ${last.comparison} than your usual ${describe(usual)}.`;
    return `Your last cycle (${last.days} days) was within your usual range of ${describe(usual)}.`;
  }
  const sentence = takeaway();
  return {
    band, bars, usual, widening, needsReview: pending.length > 0,
    takeaway: example ? sentence.replace(/^Your /, "The example’s ").replace("your usual", "the previous") : sentence,
  };
}
