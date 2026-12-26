import { validateObservation } from "bearing-core";
import type { NoteProposal, Observation } from "bearing-core";

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === "," || char === "\n" || char === "\r") {
      row.push(field.trim());
      field = "";
      closed = false;
      if (char !== ",") {
        if (char === "\r" && text[index + 1] === "\n") index++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') throw new Error("Check the CSV quotation marks.");
    else field += char;
  }
  if (quoted) throw new Error("Close the quoted CSV field.");
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function previewCsv(text: string, dob: string, today: string): NoteProposal[] {
  if (text.length > 20_000) throw new Error("Paste up to 20,000 characters at a time.");
  const [headers, ...rows] = csvRows(text.replace(/^\uFEFF/, ""));
  const columns = headers?.map(name => name.toLowerCase());
  if (!columns?.includes("date") || new Set(columns).size !== columns.length ||
    columns.some(name => !["date", "flow", "symptom", "severity", "note", "period_start"].includes(name))) {
    throw new Error("Use date, with optional flow, symptom, severity, note, and period_start columns.");
  }
  if (!rows.length) throw new Error("Add at least one CSV row.");
  return rows.flatMap((row, index) => {
    try {
      if (row.length !== columns.length) throw new Error("Wrong number of fields.");
      const record = Object.fromEntries(columns.map((name, position) => [name, row[position]]));
      const base = { event_date: record.date, date_uncertainty_days: 0 };
      const events: Observation[] = [];
      const start = record.period_start?.toLowerCase();
      if (start && !["yes", "true", "1", "no", "false", "0"].includes(start)) throw new Error("Use yes or no for period_start.");
      if (columns.length === 1 || ["yes", "true", "1"].includes(start)) events.push({ ...base, type: "period_start", payload_json: {} });
      if (record.flow) events.push({ ...base, type: "flow", payload_json: { level: record.flow } });
      if (record.severity && !record.symptom) throw new Error("Severity needs a symptom.");
      if (record.symptom) events.push({ ...base, type: "symptom", payload_json: {
        name: record.symptom, ...(record.severity ? { severity: Number(record.severity) } : {}),
      } });
      if (record.note) events.push({ ...base, type: "note", payload_json: { text: record.note } });
      if (!events.length) throw new Error("No observation in this row.");
      return events.map(event => ({ event: validateObservation(event, dob, today), hint: "exact", alternatives: [] }));
    } catch (error) {
      throw new Error("CSV row " + (index + 2) + ". " + (error instanceof Error ? error.message : "Invalid observation."));
    }
  });
}
