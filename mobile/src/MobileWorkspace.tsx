import { Alert, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { printToFileAsync } from "expo-print";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { styles } from "./Controls";
import { History } from "./History";
import { describe, Today, types } from "./Logging";
import { Metrics, ProfileForm } from "./Profile";
import { Week } from "./Week";
import { history, localToday, newWorkspace, parseWorkspace, recordGapAnswer, saveCorrection, saveObservations } from "./workspace";
import type { ObservationSave, Workspace } from "./workspace";

export type Run = (task: (mayReveal: () => boolean) => Promise<void>) => void;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export type SaveLogs = (plan: (current: Workspace, choices: ReadonlyMap<string, "keep" | "replace">) => ObservationSave,
  done?: () => void, imported?: boolean) => void;

export function MobileWorkspace({ page, workspace, stagedProfiles, busy, save, saveLogs, run, systemDialog }: {
  page: "Today" | "History" | "This week" | "Profile";
  workspace: Workspace | null; stagedProfiles: number; busy: boolean;
  save: (change: (current: Workspace | null) => Workspace, success: string, done?: () => void) => void;
  saveLogs: SaveLogs;
  run: Run;
  systemDialog: <T>(show: () => Promise<T>) => Promise<T>;
}) {
  const today = localToday();
  if (!workspace) return <View style={styles.panel}>
    <ProfileForm today={today} busy={busy} save={value => save(current => {
      if (current) throw new Error("A mobile profile already exists.");
      return newWorkspace({ ...value, id: randomUUID() }, today);
    }, "Profile created.")} />
    {stagedProfiles > 0 && <Text style={styles.muted}>Activate your staged web profile under Profile → Privacy and security.</Text>}
  </View>;
  function update(change: (current: Workspace) => Workspace, message: string, done?: () => void) {
    save(current => {
      if (!current) throw new Error("Create a profile first.");
      return change(current);
    }, message, done);
  }
  if (page === "Today") return <Today workspace={workspace} today={today} busy={busy}
    save={(entries, source, done) => saveLogs((current, choices) =>
      saveObservations(current, entries, today, randomUUID, new Date().toISOString(), source, choices), done, source === "imported")} />;
  if (page === "This week") return <Week workspace={workspace} today={today} busy={busy}
    save={(key, value) => update(current => ({ ...current, profile: {
      ...current.profile, readingContext: { ...current.profile.readingContext, [key]: value },
    } }), value === "not_provided" ? "Question skipped." : "Reading preference saved.")} />;
  if (page === "Profile") return <View style={styles.panel}>
    <ProfileForm profile={workspace.profile} today={today} busy={busy}
      save={value => update(current => parseWorkspace(JSON.stringify({
        ...current, profile: { ...value, id: current.profile.id },
      }), today), "Profile saved.")} />
    <Metrics workspace={workspace} today={today} busy={busy} id={randomUUID}
      change={profile => update(current => ({ ...current, profile }), "Preference saved.")}
      save={(entry, done) => update(current => ({ ...current, metrics: [...current.metrics.filter(item => item.id !== entry.id), entry] }),
        "Measurements saved.", done)} />
  </View>;
  return <History workspace={workspace} today={today} busy={busy}
    correct={(eventId, entry, done) => saveLogs(current =>
      saveCorrection(current, eventId, entry, today, randomUUID(), new Date().toISOString()), done)}
    answerGap={(pair, answer) => update(current => recordGapAnswer(current, pair, answer, today), "Gap review saved.")}
    addMissing={(pair, date) => saveLogs((current, choices) => {
      if (date <= pair[0] || date >= pair[1]) throw new Error("The missing date must fall inside this gap.");
      if (!history(current, today).cycles.some(cycle => cycle.start_date === pair[0] && cycle.next_start_date === pair[1] &&
        cycle.gap_status === "unconfirmed")) throw new Error("This gap has changed.");
      return saveObservations(current, [{ type: "period_start", event_date: date, date_uncertainty_days: 0, payload_json: {} }],
        today, randomUUID, new Date().toISOString(), "manual", choices);
    })}
    exportPdf={() => Alert.alert("Share a PDF summary?", "The exported PDF is unencrypted. Choose where to share it.",
      [{ text: "Cancel", style: "cancel" }, { text: "Generate PDF", onPress: () => run(async mayReveal => {
        if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is unavailable on this device.");
        if (!mayReveal()) return;
        const data = history(workspace, today);
        const cycles = data.cycles.slice(-6).map(cycle => `<li>${escapeHtml(cycle.start_date)} · ${cycle.length_days} days · ${escapeHtml(cycle.gap_status.replaceAll("_", " "))}</li>`).join("");
        const records = data.events.filter(event => event.type !== "note").slice(-10).reverse().map(event =>
          `<li>${escapeHtml(event.event_date)} · ${escapeHtml(types[event.type])} ${escapeHtml(describe(event))}</li>`).join("");
        const { uri } = await printToFileAsync({ html: `<!doctype html><html><body style="font-family:sans-serif;color:#2E1A2F">
          <h1>Bearing · History summary</h1><p>Personal observations for education.</p>
          ${cycles ? `<h2>Recent completed cycles</h2><ul>${cycles}</ul>` : ""}<h2>Recent observations</h2><ul>${records}</ul></body></html>` });
        const file = new File(uri);
        try {
          if (mayReveal()) {
            const directory = new Directory(Paths.cache, "bearing-pdf");
            directory.create({ idempotent: true });
            file.move(new File(directory, "bearing-" + Date.now() + ".pdf"));
            await systemDialog(() => Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" }));
          }
        } finally { if (file.exists) file.delete(); }
      }) }])} />;
}
