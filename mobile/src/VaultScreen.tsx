import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { MobileVault, vaultExists } from "./vault/store";
import { maxFileBytes, timeVaultStep } from "./vault/envelope";
import { colors } from "./tokens";
import { Action, Field, styles as controls } from "./Controls";
import { MobileWorkspace } from "./MobileWorkspace";
import { localToday, parseWorkspace, workspaceFromWeb, workspaceId } from "./workspace";
import type { Workspace } from "./workspace";

const idleMs = 120_000;
type Mode = "loading" | "setup" | "locked" | "open";
const tabs = ["Today", "History", "This week", "Profile", "Vault"] as const;
const timing = __DEV__ ? (step: string, elapsedMs: number) => {
  console.info(`[Bearing vault timing] ${step}: ${Math.round(elapsedMs)} ms`);
} : undefined;

export function VaultScreen() {
  const [vault] = useState(() => new MobileVault(timing));
  const [mode, setMode] = useState<Mode>("loading");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [backupPass, setBackupPass] = useState("");
  const [pending, setPending] = useState("");
  const [webFile, setWebFile] = useState("");
  const [count, setCount] = useState(0);
  const [canUndoRestore, setCanUndoRestore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [covered, setCovered] = useState(() => ["background", "inactive"].includes(AppState.currentState));
  const [message, setMessage] = useState("");
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [staged, setStaged] = useState(0);
  const [page, setPage] = useState<(typeof tabs)[number]>("Today");
  const task = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!busy || (mode !== "setup" && mode !== "locked")) {
      setShowProgress(false);
      return;
    }
    const progressTimer = setTimeout(() => setShowProgress(true), 300);
    return () => clearTimeout(progressTimer);
  }, [busy, mode]);

  function lock() {
    generation.current++;
    clearTimeout(timeout.current);
    setMode(current => current === "open" ? "locked" : current);
    setPass("");
    setConfirm("");
    setBackupPass("");
    setMessage("");
    setWorkspace(null);
    setStaged(0);
    const operation = task.current;
    if (operation) return;
    run(() => vault.lock());
  }

  function resetIdle() {
    clearTimeout(timeout.current);
    if (mode === "open") timeout.current = setTimeout(lock, idleMs);
  }

  useEffect(() => {
    let mounted = true;
    void timeVaultStep(timing, "initial vault status", vaultExists).then(exists => {
      if (mounted) setMode(exists ? "locked" : "setup");
    }).catch(() => { if (mounted) setMessage("Could not read the device key store."); });
    const listener = AppState.addEventListener("change", state => {
      setCovered(state !== "active");
      if (state === "background") lock();
    });
    return () => {
      mounted = false;
      generation.current++;
      listener.remove();
      clearTimeout(timeout.current);
      if (!task.current) void vault.lock();
    };
  }, [vault]);

  useEffect(() => {
    resetIdle();
    return () => clearTimeout(timeout.current);
  }, [mode]);

  function run(action: (mayReveal: () => boolean) => Promise<void>) {
    if (task.current) return;
    const epoch = generation.current;
    const mayReveal = () => epoch === generation.current;
    setBusy(true);
    setMessage("");
    const job = Promise.resolve().then(() => action(mayReveal)).catch(error => {
      if (mayReveal()) setMessage(error instanceof Error ? error.message : "The vault operation failed.");
    }).finally(async () => {
      try {
        if (!mayReveal()) await vault.lock();
      } finally {
        task.current = null;
        setBusy(false);
      }
    });
    task.current = job;
    void job.catch(() => setMessage("Could not close the vault. Restart Bearing."));
  }

  async function readWorkspace(mayReveal: () => boolean) {
    const value = await vault.get(workspaceId);
    const profiles = await vault.webProfiles();
    if (mayReveal()) {
      setWorkspace(value ? parseWorkspace(value) : null);
      setStaged(profiles.length);
    }
  }

  function saveWorkspace(change: (current: Workspace | null) => Workspace, notice: string, done?: () => void) {
    run(async mayReveal => {
      const stored = await vault.get(workspaceId);
      const next = change(stored ? parseWorkspace(stored) : null);
      if (!mayReveal()) return;
      await vault.put({ id: workspaceId, value: JSON.stringify(next) });
      if (mayReveal()) {
        setWorkspace(next);
        setMessage(notice);
        done?.();
      }
    });
  }

  function unlock(biometric = false) {
    const operation = mode === "setup" ? "create vault total" : biometric ? "biometric unlock total" : "passphrase unlock total";
    run(mayReveal => timeVaultStep(timing, operation, async () => {
      if (mode === "setup") {
        if (pass !== confirm) throw new Error("The passphrases differ.");
        try {
          await vault.setup(pass);
        } catch (error) {
          if (await vaultExists()) setMode("locked");
          throw error;
        }
      } else if (biometric) await vault.unlockWithBiometrics();
      else await vault.unlock(pass);
      try {
        if (mayReveal()) {
          setCount(await vault.count());
          setCanUndoRestore(await vault.hasRestoreSnapshot());
          await timeVaultStep(timing, "read workspace", () => readWorkspace(mayReveal));
        }
        setMode(mayReveal() ? "open" : "locked");
      } catch (error) {
        await vault.lock();
        setMode("locked");
        throw error;
      }
      setPass("");
      setConfirm("");
    }));
  }

  function pick(web = false) {
    run(async () => {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: !web });
      if (result.canceled) return;
      const asset = result.assets[0];
      const file = new File(asset.uri);
      if (web) {
        if ((asset.size ?? file.size ?? Infinity) > 1_048_576) throw new Error("The profile export is too large.");
        setWebFile(asset.uri);
        return;
      }
      try {
        if ((asset.size ?? file.size ?? Infinity) > maxFileBytes) throw new Error("The selected file is too large.");
        setPending(await file.text());
      } finally {
        if (file.exists && file.uri.startsWith(Paths.cache.uri)) file.delete();
      }
    });
  }

  function restore() {
    Alert.alert("Replace vault contents?", "Bearing keeps one encrypted rollback copy of your current records.",
      [{ text: "Cancel", style: "cancel" }, { text: "Replace records", style: "destructive", onPress: () => run(async mayReveal => {
        await vault.restore(pending, backupPass);
        if (!mayReveal()) return;
        await readWorkspace(mayReveal);
        setCount(await vault.count());
        setCanUndoRestore(true);
        setPending("");
        setBackupPass("");
        setMessage("Backup restored.");
      }) }]);
  }

  if (covered) return <View style={styles.cover}><Text style={styles.body}>Bearing</Text></View>;
  return <View style={styles.shell} onTouchStart={resetIdle}>
    <ScrollView style={styles.shell} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
    {mode === "open" && page !== "Vault" ? <MobileWorkspace key={page} page={page} workspace={workspace}
      stagedProfiles={staged} busy={busy} save={saveWorkspace} run={run} /> : <>
    <Text style={styles.body} accessibilityRole="header">
      {mode === "setup" ? "Create your vault" : mode === "locked" ? "Vault locked" :
        mode === "open" ? "Vault unlocked" : "Opening vault settings"}
    </Text>
    <Action label={showPrivacy ? "Close privacy information" : "Privacy and intended use"} selected={false}
      expanded={showPrivacy} run={() => setShowPrivacy(value => !value)} />
    {showPrivacy && <View style={controls.card}>
      <Text style={controls.body}>Bearing is for period and symptom record keeping and education. It is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. It does not screen for emergencies.</Text>
      <Text style={controls.body}>Records stay in this device’s encrypted vault. Bearing has no account, analytics, or cloud sync. Choosing to share a file sends it to the destination you select. PDF summaries are unencrypted.</Text>
      <Text style={controls.body}>Source links open your browser. Erasing the vault removes local records and keys. Files you exported remain wherever you saved them.</Text>
    </View>}
    {(mode === "setup" || mode === "locked") && <>
      <Secret label={mode === "setup" ? "Passphrase · at least 12 characters" : "Passphrase"} value={pass} change={setPass} />
      {mode === "setup" && <Secret label="Confirm passphrase" value={confirm} change={setConfirm} />}
      <Action label={mode === "setup" ? "Create vault" : "Unlock"} disabled={busy || !pass} run={() => unlock()} />
      {busy && showProgress && <View accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.ink} />
        <Text style={controls.body}>{mode === "setup" ? "Creating your vault…" : "Unlocking your vault…"}</Text>
      </View>}
      {mode === "locked" && <Action label="Unlock with biometrics" disabled={busy} run={() => unlock(true)} />}
    </>}
    {mode === "open" && <>
      <Text style={styles.body}>{count} saved vault records</Text>
      <Action label="Lock vault" disabled={false} run={lock} />
      {canUndoRestore && <Action label="Undo last restore" disabled={busy} run={() => {
        Alert.alert("Undo the last restore?", "This replaces the current records with the saved rollback copy.",
          [{ text: "Cancel", style: "cancel" }, { text: "Undo restore", style: "destructive", onPress: () => run(async mayReveal => {
            await vault.undoRestore();
            if (!mayReveal()) return;
            await readWorkspace(mayReveal);
            setCount(await vault.count());
            setCanUndoRestore(false);
            setMessage("Previous vault records restored.");
          }) }]);
      }} />}
      <Action label="Enable biometric unlock" disabled={busy} run={() => run(async mayReveal => {
        await vault.enableBiometrics();
        if (mayReveal()) setMessage("Biometric unlock enabled.");
      })} />
      <Secret label={pending ? "Passphrase for selected backup" : "Backup passphrase · at least 12 characters"}
        value={backupPass} change={value => { resetIdle(); setBackupPass(value); }} />
      {pending ? <>
        <Action label="Restore encrypted backup" disabled={busy || !backupPass} run={restore} />
        <Action label="Clear selected backup" disabled={busy} run={() => { setPending(""); setBackupPass(""); }} />
      </> : <>
        <Action label="Share encrypted backup" disabled={busy || backupPass.length < 12} run={() => run(async mayReveal => {
          if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is unavailable on this device.");
          const backup = await vault.export(backupPass);
          if (!mayReveal()) return;
          const file = new File(Paths.cache, "bearing-" + Date.now() + ".bearing");
          try {
            file.write(backup);
            setBackupPass("");
            await Sharing.shareAsync(file.uri, { mimeType: "application/octet-stream", UTI: "public.data" });
          } finally {
            if (file.exists) file.delete();
          }
        })} />
        <Action label="Choose encrypted backup" disabled={busy} run={() => pick()} />
      </>}
      {webFile ? <>
        <Action label="Import selected web profile" disabled={busy} run={() => run(async mayReveal => {
          const file = new File(webFile);
          if ((file.size ?? Infinity) > 1_048_576) throw new Error("The profile export is too large.");
          const raw = await file.text();
          if (!mayReveal()) return;
          await vault.importWebProfile(raw);
          setWebFile("");
          if (mayReveal()) {
            await readWorkspace(mayReveal);
            setCount(await vault.count());
            setMessage("Web profile saved in the encrypted vault.");
          }
        })} />
        <Action label="Clear selected web profile" disabled={busy} run={() => setWebFile("")} />
      </> : <Action label="Choose Bearing web JSON" disabled={busy} run={() => pick(true)} />}
      {!workspace && staged > 0 && Array.from({ length: staged }, (_, index) => <Action key={index}
        label={staged > 1 ? `Activate staged web profile ${index + 1}` : "Activate staged web profile"}
        disabled={busy} run={() => run(async mayReveal => {
          if (await vault.get(workspaceId)) throw new Error("A mobile profile already exists.");
          const record = (await vault.webProfiles())[index];
          if (!record) throw new Error("The staged profile is unavailable.");
          const next = workspaceFromWeb(record.value, localToday());
          if (!mayReveal()) return;
          await vault.put({ id: workspaceId, value: JSON.stringify(next) });
          if (mayReveal()) {
            setWorkspace(next);
            setPage("History");
            setMessage("Web profile activated.");
          }
        })} />)}
      <Action label="Erase local vault" selected={false} disabled={busy} run={() => {
        Alert.alert("Erase this vault?", "This permanently removes the vault and its keys from Bearing on this device. Shared files remain.",
          [{ text: "Cancel", style: "cancel" }, { text: "Erase vault", style: "destructive", onPress: () => run(async mayReveal => {
            setWorkspace(null);
            setStaged(0);
            setPending("");
            setWebFile("");
            setBackupPass("");
            setMode("locked");
            await vault.erase();
            setPage("Today");
            setMode("setup");
            if (mayReveal()) {
              setCanUndoRestore(false);
              setCount(0);
              setMessage("Local vault erased.");
            }
          }) }]);
      }} />
    </>}
    </>}
    {busy && <Text style={styles.body} accessibilityLiveRegion="polite">Working…</Text>}
    {!!message && <Text style={styles.body} accessibilityRole="alert">{message}</Text>}
    </ScrollView>
    {mode === "open" && <View accessibilityRole="tablist" accessibilityLabel="Workspace navigation"
      style={[controls.row, styles.navigation]}>
      {tabs.filter(tab => workspace || tab === "Today" || tab === "Vault").map(tab =>
        <Action label={tab} key={tab} role="tab" selected={page === tab} disabled={busy} run={() => {
          resetIdle();
          setPage(tab);
          AccessibilityInfo.announceForAccessibility(tab);
          setMessage("");
        }} />)}
    </View>}
  </View>;
}

function Secret({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return <Field label={label} secureTextEntry value={value} onChangeText={change}
    autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={256} />;
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  panel: { gap: 12, paddingHorizontal: 20, paddingBottom: 16 },
  navigation: { padding: 8, justifyContent: "center", borderTopWidth: 1, borderColor: colors.muted },
  cover: { minHeight: 480, backgroundColor: colors.page },
  body: { color: colors.ink, fontSize: 17 },
});
