import type { Observation } from "bearing-core";
import type { ObservationChange } from "./workspace.ts";

export type SaveFeedback = { text: string; details?: string[]; undoLabel?: string; quiet?: boolean };

export const dateLabel = (day: string) => new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", timeZone: "UTC",
}).format(new Date(`${day}T00:00:00Z`));

export function observationLabel(entry: Observation) {
  const { payload_json: payload } = entry;
  if (entry.type === "flow") return payload.level === "none" ? "no flow" : `${payload.level?.replaceAll("_", " ")} flow`;
  if (entry.type === "symptom") return `${payload.name?.replaceAll("_", " ")}${payload.severity ? ` (${payload.severity}/5)` : ""}`;
  if (entry.type === "checkin") {
    const answers = Object.entries(payload.answers ?? {}).map(([key, value]) => `${key.replaceAll("_", " ")} ${value}`);
    return answers.length ? `check-in (${answers.join(", ")})` : "check-in";
  }
  if (entry.type === "note") return "note";
  if (entry.type === "period_start") {
    if (typeof payload.earliest_date === "string" && typeof payload.latest_date === "string") {
      return `period start between ${dateLabel(payload.earliest_date)} and ${dateLabel(payload.latest_date)}`;
    }
    if (payload.duration_days) return `period start (${payload.duration_days} days)`;
  }
  return entry.type.replaceAll("_", " ");
}

function changeText(change: ObservationChange) {
  const { kind, entry, previous } = change;
  const date = dateLabel(entry.event_date);
  const label = observationLabel(entry);
  if (kind === "unchanged") return `${date} already has this: ${label}.`;
  if (kind === "skipped") return `Kept the earlier entry for ${date}.`;
  if (kind === "deleted") return `Deleted ${label} on ${date}.`;
  if (kind === "merged") return `Combined with your earlier entry for ${date}.`;
  if (kind === "updated") {
    if (previous?.event_date !== entry.event_date && previous) return `Updated ${label} from ${dateLabel(previous.event_date)} to ${date}.`;
    if (previous && previous.type === "flow" && entry.type === "flow") {
      return `Updated ${date}: ${observationLabel(previous)} to ${label}.`;
    }
    return `Updated ${label} on ${date}.`;
  }
  return `Saved: ${label} on ${date}.`;
}

export function describeSave(changes: readonly ObservationChange[], imported = false): SaveFeedback {
  const written = changes.some(change => ["created", "updated", "merged", "deleted"].includes(change.kind));
  if (changes.length === 1 && !imported) {
    return { text: changeText(changes[0]), undoLabel: written ? "Undo" : undefined, quiet: !written };
  }
  const descriptions = { created: "saved", updated: "updated", merged: "combined", deleted: "deleted", unchanged: "unchanged", skipped: "kept existing" } as const;
  const counts = Object.entries(descriptions).flatMap(([kind, label]) => {
    const count = changes.filter(change => change.kind === kind).length;
    return count ? [`${count} ${label}`] : [];
  });
  const summary = counts.length ? `${counts.join(", ")}.` : "No changes to save.";
  const text = imported ? `Import: ${summary}` : summary[0].toUpperCase() + summary.slice(1);
  return { text, details: changes.map(changeText), undoLabel: written ? "Undo all" : undefined, quiet: !written && !imported };
}
