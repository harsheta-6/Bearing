import type { Observation } from "./cycles.ts";
import { observationIdentity } from "./cycles.ts";
import { dateReadings, inferDateOrder, months, shiftDay, weekdays, yesterday } from "./dates.ts";
import type { DateOrder } from "./index.ts";
import { normalizeFlow } from "./validation.ts";

const month = "(?:" + [...months.keys()].sort((a, b) => b.length - a.length).join("|") + ")";
const day = "\\d{1,2}(?:st|nd|rd|th)?";
const datePattern = new RegExp(
  "(?<![\\w/])(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.-]\\d{1,2}(?:[/.-](?:\\d{4}|\\d{2}))?|(?:" +
  day + "\\s+(?:(?:de|of)\\s+)?" + month + "|" + month + "\\s+" + day +
  "|(?:early|mid|end)(?:\\s+of)?\\s+" + month + ")(?:,?\\s+(?:de\\s+)?(?:\\d{4}|\\d{2}))?|" +
  yesterday.join("|") + "|last\\s+(?:" + weekdays.join("|") + ")|\\d{1,4}\\s+(?:day|week)s?\\s+ago)(?![\\w/])", "giu",
);
const symptoms = new Set(("heavy_training restricted_eating missed_three_periods no_period_three_months " +
  "low_mood high_stress irregular_cycles dizziness acne bloating cramps fatigue headache mood_changes night_sweats " +
  "pain poor_sleep sleep_disruption tiredness hot_flashes").split(" "));
const localized = new Map(Object.entries({
  "empezó mi periodo": "period started", "empezó mi período": "period started",
  "terminó mi periodo": "period ended", "terminó mi período": "period ended",
  "sangrado abundante": "heavy bleeding", cansancio: "tiredness", "dolor de cabeza": "headache",
  "mes règles ont commencé": "period started", "mes règles sont terminées": "period ended",
  "saignement abondant": "heavy bleeding", "mal de tête": "headache", crampes: "cramps",
}));

export interface NoteProposal {
  event: Observation;
  hint: string;
  alternatives: Observation[];
}

function datesIn(text: string) {
  return [...text.matchAll(datePattern)].filter(match => {
    const prefix = text.slice(0, match.index).trim().toLowerCase();
    if (/^[1-5]\/5$/.test(match[0]) && (/\benergy$/.test(prefix) || [...symptoms].some(name =>
      prefix.replace(/ severity$/, "").replace(/ /g, "_").endsWith(name)))) return false;
    return !(match[0].includes(".") && /\b(?:slept|sleep)$/.test(prefix) &&
      /^\s*(?:hours?|h)\b/i.test(text.slice(match.index + match[0].length)));
  });
}

function extract(text: string, date: string): Observation | undefined {
  let clause = text.toLowerCase().trim().replace(/\.+$/, "");
  clause = localized.get(clause) ?? clause;
  if (/\b(?:no|not|never|without|denies|denied)\b/.test(clause)) return;
  const base = { event_date: date, date_uncertainty_days: 0 };
  if (/^(?:(?:i )?(?:felt|feel|was|am) )?(?:(?:very|really|quite|so) )?(?:tired|exhausted|fatigued|fatigue|tiredness)$/.test(clause)) {
    return { ...base, type: "symptom", payload_json: { name: "tiredness" } };
  }
  clause = clause.replace(/^(?:i (?:had|have|got)|had) /, "")
    .replace(/\b(?:cramping|cramp|period pain)\b/g, "cramps").replace(/\bcramps (?:bad|severe)\b/g, "cramps 5/5");
  if (["period started", "my period started", "period start", "period began", "started my period"].includes(clause)) {
    return { ...base, type: "period_start", payload_json: {} };
  }
  if (["period ended", "my period ended", "period end", "period stopped", "ended my period"].includes(clause)) {
    return { ...base, type: "period_end", payload_json: {} };
  }
  const sleep = /^(?:slept|sleep)\s+(\d{1,2}(?:\.\d+)?)\s*(?:hours?|h)$/.exec(clause);
  if (sleep && Number(sleep[1]) <= 24) {
    return { ...base, type: "checkin", payload_json: { answers: { sleep_hours: Number(sleep[1]) } } };
  }
  const energy = /^energy\s+([1-5])\/5$/.exec(clause);
  if (energy) return { ...base, type: "checkin", payload_json: { answers: { energy: Number(energy[1]) } } };
  const flow = /^(?:(.+) (?:flow|bleeding)|(?:flow|bleeding)(?: was)?\s*:?\s+(.+))$/.exec(clause);
  const level = normalizeFlow(flow?.[1] ?? flow?.[2] ?? clause);
  if (level && (flow || ["spotting", "spotted"].includes(clause))) {
    return { ...base, type: "flow", payload_json: { level } };
  }
  const symptom = /^([a-z_ ]+?)(?: (?:severity )?([1-5])(?:\/5)?)?$/.exec(clause);
  const name = symptom?.[1].trim().replace(/ +/g, "_");
  if (name && symptoms.has(name)) {
    return { ...base, type: "symptom", payload_json: { name, ...(symptom?.[2] ? { severity: Number(symptom[2]) } : {}) } };
  }
}

export function parseNotes(
  text: string, anchor: string, dob: string, order: DateOrder = "auto", regionalOrder: DateOrder = "auto",
  existing: readonly Observation[] = [],
): NoteProposal[] {
  const lines = text.split(/\r?\n/).filter(line => /[\p{L}\p{N}]/u.test(line));
  if (order === "auto") {
    const inferred = inferDateOrder(lines.flatMap(line => line.split(";").flatMap(clause => datesIn(clause).map(m => m[0]))));
    order = inferred === "auto" ? regionalOrder : inferred;
  }
  const result: (NoteProposal & { raw: string })[] = [];
  const valid = (date: string) => date >= dob && date <= anchor;
  const keep = (raw: string, alternatives: Observation[] = []) => result.push({
    raw, hint: alternatives.length ? "repair" : "note", alternatives,
    event: { type: "note", event_date: anchor, date_uncertainty_days: 0, payload_json: { text: raw, undated: true } },
  });
  const entries = lines.flatMap(line => {
    const parts = line.split(/,| \/ /).map(part => part.trim());
    return parts.length > 1 && parts.every(part => dateReadings(part, anchor, order).length) ? parts : [line];
  });
  for (const line of entries) {
    const lengths = /^\s*\d{1,3}(?:\s*,\s*\d{1,3})+\s*$/.test(line) ? line.split(",").map(Number) : [];
    if (lengths.length && lengths.every(Boolean)) {
      result.push({ raw: line.trim(), hint: "lengths", alternatives: [], event: {
        type: "note", event_date: anchor, date_uncertainty_days: 0,
        payload_json: { text: line.trim(), undated: true, lengths },
      } });
      continue;
    }
    const duration = /^(?:my )?period\s+([1-9]\d?)\s+days?\s+(light|medium|heavy)(?: flow)?[ ,]+(?:cramps?|cramping) (bad|severe|mild|moderate)[.!]?$/i.exec(line.trim());
    if (duration) {
      const base = { event_date: anchor, date_uncertainty_days: 0 };
      const severity = new Map([["bad", 5], ["severe", 5], ["moderate", 3], ["mild", 1]]);
      const observations: Observation[] = [
        { ...base, type: "period_start", payload_json: { duration_days: Number(duration[1]) } },
        { ...base, type: "flow", payload_json: { level: duration[2].toLowerCase() } },
        { ...base, type: "symptom", payload_json: { name: "cramps", severity: severity.get(duration[3].toLowerCase()) } },
      ];
      result.push(...observations.map(event => ({ raw: line.trim(), hint: "assumed", alternatives: [], event })));
      continue;
    }
    let dates: ReturnType<typeof dateReadings> = [];
    const clauses = line.split(";").map(part => part.trim()).filter(Boolean);
    for (const [index, raw] of clauses.entries()) {
      const matches = datesIn(raw);
      if (matches.length > 1) {
        dates = [];
        keep(raw);
        continue;
      }
      let clause = raw;
      if (matches.length === 1) {
        const match = matches[0];
        dates = dateReadings(match[0].replace(/\s+/g, " "), anchor, order);
        const before = raw.slice(0, match.index).replace(/\bon\s*$/i, "").replace(/[ ,:-]+$/, "");
        const after = raw.slice(match.index + match[0].length).replace(/^[ ,:-]+/, "");
        clause = (before + " " + after).replace(/^[ ,:.-]+|[ ,:.-]+$/g, "");
        if (!clause && clauses[index + 1] && !datesIn(clauses[index + 1]).length) continue;
        if (!clause) clause = "period started";
      }
      const [first, ...rest] = dates;
      const event = first && valid(first.day) ? extract(clause, first.day) : undefined;
      if (event && first.kind === "approximate" && event.type === "period_start" && matches.length) {
        const earliest = shiftDay(first.day, -first.uncertainty_days);
        const latest = shiftDay(first.day, first.uncertainty_days);
        const lower = earliest < dob ? dob : earliest;
        const upper = latest > anchor ? anchor : latest;
        const span = (Date.parse(upper) - Date.parse(lower)) / 86_400_000;
        result.push({ raw, hint: first.kind, alternatives: [], event: {
          ...event, event_date: shiftDay(lower, Math.floor(span / 2)), date_uncertainty_days: Math.ceil(span / 2),
          payload_json: { earliest_date: lower, latest_date: upper },
        } });
      } else if (event && first.kind !== "repair" && first.kind !== "approximate") {
        result.push({ raw, event, hint: first.kind, alternatives: rest.filter(option => valid(option.day))
          .map(option => ({ ...event, event_date: option.day })) });
      } else {
        keep(raw, first?.kind === "repair" ? dates.filter(option => valid(option.day))
          .flatMap(option => extract(clause, option.day) ?? []) : []);
      }
    }
  }
  const seen = new Map(existing.map(event => [observationIdentity(event), event]));
  return result.map(({ raw, ...proposal }) => {
    const { event } = proposal;
    const identity = observationIdentity(event);
    const prior = seen.get(identity);
    if (!prior) {
      seen.set(identity, event);
      return proposal;
    }
    if (event.type === "note" || (event.type === "period_start" && !Object.keys(event.payload_json).length) ||
      JSON.stringify(Object.entries(prior.payload_json).sort()) === JSON.stringify(Object.entries(event.payload_json).sort())) {
      return { ...proposal, hint: "duplicate" };
    }
    return {
      hint: "note", alternatives: [],
      event: { type: "note", event_date: anchor, date_uncertainty_days: 0, payload_json: { text: raw, undated: true } },
    };
  });
}
