import { Alert, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { printToFileAsync } from "expo-print";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Action, styles } from "./Controls";
import { Body, measurementLabel } from "./Body";
import { History } from "./History";
import { describe, Today, types } from "./Logging";
import { BodySettings, ProfileForm } from "./Profile";
import { Week } from "./Week";
import { OnboardingFlow } from "./OnboardingFlow";
import { bodyAccess, history, localToday, parseWorkspace, recordGapAnswer, saveDayEdits, saveMeasurement, saveObservations, workspaceFromOnboarding } from "./workspace";
import type { ObservationSave, Workspace } from "./workspace";
import { dateLabel } from "./saveOutcome";

export type Run = (task: (mayReveal: () => boolean) => Promise<void>) => void;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export type SaveLogs = (plan: (current: Workspace, choices: ReadonlyMap<string, "keep" | "replace">) => ObservationSave,
  done?: () => void, imported?: boolean) => void;

type WorkspaceNotice = string | ((next: Workspace) => string);

export function MobileWorkspace({ page, workspace, stagedProfiles, busy, save, saveLogs, run, systemDialog, scrollTop, navigate }: {
  page: "Today" | "History" | "This week" | "Profile" | "Body";
  workspace: Workspace | null; stagedProfiles: number; busy: boolean;
  save: (change: (current: Workspace | null) => Workspace, success: WorkspaceNotice, done?: () => void) => void;
  saveLogs: SaveLogs;
  run: Run;
  systemDialog: <T>(show: () => Promise<T>) => Promise<T>;
  scrollTop: () => void;
  navigate: (page: "Body" | "Profile" | "This week") => void;
}) {
  const today = localToday();
  if (!workspace) return <View style={styles.panel}>
    <OnboardingFlow today={today} busy={busy} scrollTop={scrollTop} finish={(answers, done) => save(current => {
      if (current) throw new Error("A mobile profile already exists.");
      return workspaceFromOnboarding(answers, today, randomUUID, new Date().toISOString());
    }, "Profile created.", done)} />
    {stagedProfiles > 0 && <Text style={styles.muted}>Activate your staged web profile under Profile → Privacy and security.</Text>}
  </View>;
  function update(change: (current: Workspace) => Workspace, message: WorkspaceNotice, done?: () => void) {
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
    <Action label="Body" selected={false} disabled={busy} run={() => navigate("Body")} />
    <ProfileForm profile={workspace.profile} today={today} busy={busy}
      save={value => update(current => parseWorkspace(JSON.stringify({
        ...current, profile: { ...value, id: current.profile.id },
      }), today), "Profile saved.")} />
    {(["visible", "hidden"].includes(bodyAccess(workspace, today))) && <BodySettings profile={workspace.profile} busy={busy}
      change={settings => update(current => ({ ...current, profile: { ...current.profile, ...settings } }), "Body display settings saved.")} />}
  </View>;
  if (page === "Body") return <View style={styles.panel}>
    <Action label="Back to Profile" selected={false} disabled={busy} run={() => navigate("Profile")} />
    <Body workspace={workspace} today={today} busy={busy} id={randomUUID} openReading={() => navigate("This week")}
      setReference={reference => update(current => ({ ...current, profile: { ...current.profile,
        bodySettings: { ...current.profile.bodySettings, reference },
      } }), "BMI reference saved.")}
      save={(entry, done) => update(current => saveMeasurement(current, entry, today),
        next => bodyAccess(next, today) !== "visible" ? "Measurements saved." :
        `${workspace.metrics.some(item => item.id === entry.id) ? "Updated" : "Saved"}: ${measurementLabel(entry, next.profile.units)}, ${dateLabel(entry.date)}.`, done)} />
  </View>;
  return <History workspace={workspace} today={today} busy={busy}
    saveDay={(date, edits, done) => saveLogs(current =>
      saveDayEdits(current, date, edits, today, randomUUID, new Date().toISOString()), done)}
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
