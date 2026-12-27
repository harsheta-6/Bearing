import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, BackHandler, Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { MobileVault, readVaultLockDelay, saveVaultLockDelay, vaultExists } from "./vault/store";
import { backgroundLock, lockDelays } from "./vault/backgroundLock";
import type { LockDelay } from "./vault/backgroundLock";
import { DraftContext, draftRecordId, readDrafts } from "./vault/drafts";
import type { Drafts } from "./vault/drafts";
import { maxFileBytes, timeVaultStep } from "./vault/envelope";
import { colors } from "./tokens";
import { Action, Field, styles as controls } from "./Controls";
import { MobileWorkspace } from "./MobileWorkspace";
import type { SaveLogs } from "./MobileWorkspace";
import { localToday, parseWorkspace, undoObservationSave, workspaceFromWeb, workspaceId } from "./workspace";
import type { Workspace } from "./workspace";
import { dateLabel, describeSave, observationLabel } from "./saveOutcome";
import type { SaveFeedback } from "./saveOutcome";
import { workspaceTabs } from "./workspaceTabs";
import type { WorkspaceTab } from "./workspaceTabs";

const delayLabels = ["Immediately", "2 seconds", "30 seconds", "1 minute", "5 minutes"];
type Mode = "loading" | "setup" | "locked" | "open";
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
  const [logFeedback, setLogFeedback] = useState<(SaveFeedback & {
    undo?: () => void;
    resolve?: (choice: "keep" | "replace") => void;
    canReplace?: boolean;
  }) | null>(null);
  const [showSaveDetails, setShowSaveDetails] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [staged, setStaged] = useState(0);
  const [page, setPage] = useState<WorkspaceTab | "Privacy and security" | "Body">("Today");
  const [passphraseChange, setPassphraseChange] = useState<{ current: string; next: string; confirm: string } | null>(null);
  const task = useRef<Promise<void> | null>(null);
  const scroll = useRef<ScrollView>(null);
  const generation = useRef(0);
  const [lockDelay, setLockDelay] = useState<LockDelay>(2_000);
  const delayRef = useRef<LockDelay>(2_000);
  const drafts = useRef<Drafts>({});
  const pendingDrafts = useRef<Drafts | undefined>(undefined);
  const draftDirty = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftWrite = useRef<Promise<void> | undefined>(undefined);
  const [lifecycle] = useState(() => backgroundLock(lock));

  function flushDrafts() {
    if (!draftDirty.current || task.current || draftWrite.current) return;
    const snapshot = drafts.current;
    draftWrite.current = vault.put({ id: draftRecordId, value: JSON.stringify(snapshot) })
      .then(() => { if (drafts.current === snapshot) draftDirty.current = false; })
      .catch(() => { setMessage("Could not save the draft. Keep Bearing open and try again."); })
      .finally(() => {
        draftWrite.current = undefined;
        if (drafts.current !== snapshot) flushDrafts();
      });
  }

  function systemDialog<T>(show: () => Promise<T>) {
    return lifecycle.dialog(show, () => AppState.currentState);
  }

  async function finishLock() {
    const snapshot = pendingDrafts.current;
    pendingDrafts.current = undefined;
    try {
      if (snapshot) await vault.put({ id: draftRecordId, value: JSON.stringify(snapshot) });
    } finally {
      await vault.lock();
    }
  }

  useEffect(() => {
    if (!busy || (mode !== "setup" && mode !== "locked")) {
      setShowProgress(false);
      return;
    }
    const progressTimer = setTimeout(() => setShowProgress(true), 300);
    return () => clearTimeout(progressTimer);
  }, [busy, mode]);

  useEffect(() => {
    if (!logFeedback?.quiet) return;
    const timeout = setTimeout(() => setLogFeedback(null), 4500);
    return () => clearTimeout(timeout);
  }, [logFeedback]);

  function lock() {
    generation.current++;
    lifecycle.clear();
    clearTimeout(draftTimer.current);
    if (draftDirty.current) pendingDrafts.current = drafts.current;
    drafts.current = {};
    draftDirty.current = false;
    setMode(current => current === "open" ? "locked" : current);
    setPass("");
    setConfirm("");
    setBackupPass("");
    setPassphraseChange(null);
    setPending("");
    setWebFile("");
    setMessage("");
    setLogFeedback(null);
    setWorkspace(null);
    setStaged(0);
    const operation = task.current;
    if (operation) return;
    run(() => finishLock());
  }

  function navigate(next: typeof page) {
    if (next === page) return;
    setPage(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
    setMessage("");
    setLogFeedback(null);
    if (page === "Privacy and security") {
      setPassphraseChange(null);
      setBackupPass("");
      setPending("");
      setWebFile("");
    }
    AccessibilityInfo.announceForAccessibility(next);
  }

  useEffect(() => {
    if (mode !== "open" || (page !== "Privacy and security" && page !== "Body")) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!busy) navigate("Profile");
      return true;
    });
    return () => back.remove();
  }, [mode, page, busy]);

  useEffect(() => {
    let mounted = true;
    void timeVaultStep(timing, "initial vault status", async () => Promise.all([vaultExists(), readVaultLockDelay()])).then(([exists, delay]) => {
      if (mounted) {
        delayRef.current = delay;
        setLockDelay(delay);
        setMode(exists ? "locked" : "setup");
      }
    }).catch(() => { if (mounted) setMessage("Could not read the device key store."); });
    const listener = AppState.addEventListener("change", state => {
      setCovered(state !== "active");
      if (state === "background") flushDrafts();
      lifecycle.change(state, delayRef.current);
    });
    const blur = AppState.addEventListener("blur", () => setCovered(true));
    const focus = AppState.addEventListener("focus", () => setCovered(AppState.currentState !== "active"));
    return () => {
      mounted = false;
      generation.current++;
      listener.remove();
      blur.remove();
      focus.remove();
      lifecycle.clear();
      clearTimeout(draftTimer.current);
      if (!task.current) void Promise.resolve(draftWrite.current).then(() => vault.lock());
    };
  }, [vault, lifecycle]);

  function run(action: (mayReveal: () => boolean) => Promise<void>) {
    if (task.current) return;
    const epoch = generation.current;
    const mayReveal = () => epoch === generation.current;
    setBusy(true);
    setMessage("");
    setLogFeedback(null);
    setShowSaveDetails(false);
    const job = Promise.resolve(draftWrite.current).then(() => action(mayReveal)).catch(error => {
      if (mayReveal()) setMessage(error instanceof Error ? error.message : "The vault operation failed.");
    }).finally(async () => {
      try {
        if (!mayReveal()) await finishLock();
      } finally {
        task.current = null;
        setBusy(false);
        if (mayReveal()) flushDrafts();
      }
    });
    task.current = job;
    void job.catch(() => setMessage("Could not close the vault. Restart Bearing."));
  }

  async function readWorkspace(mayReveal: () => boolean) {
    const value = await vault.get(workspaceId);
    const profiles = await vault.webProfiles();
    const savedDrafts = await vault.get(draftRecordId);
    if (mayReveal()) {
      setWorkspace(value ? parseWorkspace(value) : null);
      setStaged(profiles.length);
      drafts.current = readDrafts(savedDrafts);
      draftDirty.current = false;
    }
  }

  function saveWorkspace(change: (current: Workspace | null) => Workspace, notice: string | ((next: Workspace) => string), done?: () => void) {
    run(async mayReveal => {
      const stored = await vault.get(workspaceId);
      const current = stored ? parseWorkspace(stored) : null;
      const next = change(current);
      if (!mayReveal()) return;
      const payload = JSON.stringify(next);
      const changed = payload !== JSON.stringify(current);
      if (changed) await vault.put({ id: workspaceId, value: payload });
      if (mayReveal()) {
        setWorkspace(next);
        setMessage(changed ? typeof notice === "string" ? notice : notice(next) : "No changes to save.");
        done?.();
      }
    });
  }

  async function currentWorkspace() {
    const stored = await vault.get(workspaceId);
    if (!stored) throw new Error("Create a profile first.");
    return parseWorkspace(stored);
  }

  async function writeLogWorkspace(next: Workspace) {
    try {
      await vault.put({ id: workspaceId, value: JSON.stringify(next) });
    } catch {
      throw new Error("Couldn’t save. Your entry is kept in the form. Try again.");
    }
  }

  const saveLogs: SaveLogs = (plan, done, imported) => {
    function attempt(choices = new Map<string, "keep" | "replace">()) {
      run(async mayReveal => {
        const current = await currentWorkspace();
        const { workspace: next, changes, writtenIds, deletedIds, conflict } = plan(current, choices);
        if (!mayReveal()) return;
        if (conflict) {
          Keyboard.dismiss();
          const date = dateLabel(conflict.entry.event_date);
          const incoming = observationLabel(conflict.entry);
          const existing = conflict.existing.map(observationLabel).join(", ");
          setLogFeedback({
            text: conflict.existing.length === 1 ? `${date} has ${existing}. Keep it or use ${incoming}?`
              : `${date} has several matching entries. Keep them or review them in History.`,
            canReplace: conflict.existing.length === 1,
            resolve: choice => attempt(new Map(choices).set(conflict.key, choice)),
          });
          return;
        }
        const changed = next !== current;
        if (changed) await writeLogWorkspace(next);
        if (!mayReveal()) return;
        if (changed) setWorkspace(next);
        setLogFeedback({
          ...describeSave(changes, imported),
          undo: changed ? () => run(async canReveal => {
            const latest = await currentWorkspace();
            if (latest.profile.id !== current.profile.id) throw new Error("The active profile has changed.");
            const restored = undoObservationSave(latest, writtenIds, deletedIds);
            if (!canReveal()) return;
            await writeLogWorkspace(restored);
            if (canReveal()) {
              setWorkspace(restored);
              setLogFeedback({ text: "Save undone.", quiet: true });
            }
          }) : undefined,
        });
        done?.();
      });
    }
    attempt();
  };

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
      } else if (biometric) await systemDialog(() => vault.unlockWithBiometrics());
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
      const result = await systemDialog(() => DocumentPicker.getDocumentAsync({ copyToCacheDirectory: !web }));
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

  return <View style={styles.shell}>
    <View style={styles.shell} accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? "no-hide-descendants" : "auto"} pointerEvents={covered ? "none" : "auto"}>
    <ScrollView ref={scroll} style={styles.shell} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled"
      pointerEvents={logFeedback?.resolve ? "none" : "auto"}
      accessibilityElementsHidden={!!logFeedback?.resolve}
      importantForAccessibility={logFeedback?.resolve ? "no-hide-descendants" : "auto"}>
    {mode === "open" && page !== "Privacy and security" ? <DraftContext.Provider value={{
      read: key => drafts.current[key],
      write: (key, value) => {
        if (value === drafts.current[key]) return;
        const next = { ...drafts.current };
        if (value === undefined) delete next[key];
        else next[key] = value;
        drafts.current = next;
        draftDirty.current = true;
        clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(flushDrafts, 250);
      },
    }}>
    {page === "Profile" && <View style={controls.card}>
      <Action label="Privacy and security" selected={false} disabled={busy} run={() => navigate("Privacy and security")} />
    </View>}
    <MobileWorkspace key={page} page={page} workspace={workspace}
      stagedProfiles={staged} busy={busy} save={saveWorkspace} saveLogs={saveLogs} run={run} systemDialog={systemDialog}
      scrollTop={() => scroll.current?.scrollTo({ y: 0, animated: false })} navigate={navigate} />
    </DraftContext.Provider> : <>
    {mode === "open" && <>
      <Action label="Back to Profile" selected={false} disabled={busy} run={() => navigate("Profile")} />
      <Text accessibilityRole="header" style={controls.heading}>Privacy and security</Text>
    </>}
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
      <Action label="Lock now" disabled={false} run={lock} />
      <Text style={styles.body} accessibilityRole="header">Lock after leaving Bearing</Text>
      <View style={controls.row}>{lockDelays.map((delay, index) => <Action key={delay} label={delayLabels[index]}
        selected={lockDelay === delay} disabled={busy} run={() => run(async mayReveal => {
          await saveVaultLockDelay(delay);
          delayRef.current = delay;
          if (mayReveal()) setLockDelay(delay);
        })} />)}</View>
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
        await systemDialog(() => vault.enableBiometrics());
        if (mayReveal()) setMessage("Biometric unlock enabled.");
      })} />
      <Action label={passphraseChange ? "Cancel passphrase change" : "Change vault passphrase"}
        expanded={!!passphraseChange} selected={false} disabled={busy} run={() => setPassphraseChange(passphraseChange
          ? null : { current: "", next: "", confirm: "" })} />
      {passphraseChange && <View style={controls.card}>
        <Secret label="Current vault passphrase" value={passphraseChange.current}
          change={current => setPassphraseChange(value => value && { ...value, current })} />
        <Secret label="New vault passphrase · at least 12 characters" value={passphraseChange.next}
          change={next => setPassphraseChange(value => value && { ...value, next })} />
        <Secret label="Confirm new vault passphrase" value={passphraseChange.confirm}
          change={confirm => setPassphraseChange(value => value && { ...value, confirm })} />
        <Action label="Save new passphrase" disabled={busy || !passphraseChange.current || !passphraseChange.confirm}
          run={() => run(async mayReveal => {
            if (passphraseChange.next !== passphraseChange.confirm) throw new Error("The new passphrases differ.");
            await vault.changePassphrase(passphraseChange.current, passphraseChange.next);
            if (mayReveal()) {
              setPassphraseChange(null);
              setMessage("Vault passphrase changed. Existing backups still use their original passphrases.");
            }
          })} />
      </View>}
      <Secret label={pending ? "Passphrase for selected backup" : "Backup passphrase · at least 12 characters"}
        value={backupPass} change={setBackupPass} />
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
            await systemDialog(() => Sharing.shareAsync(file.uri, { mimeType: "application/octet-stream", UTI: "public.data" }));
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
            setPassphraseChange(null);
            drafts.current = {};
            draftDirty.current = false;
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
    {mode === "open" && logFeedback && <View style={[controls.card, styles.saveFeedback]}>
      <Text accessibilityLiveRegion="polite" style={controls.body}>{logFeedback.text}</Text>
      <View style={controls.row}>
        {!!logFeedback.details?.length && <Action label={showSaveDetails ? "Hide details" : "Details"} selected={false}
          expanded={showSaveDetails} run={() => setShowSaveDetails(value => !value)} />}
        {logFeedback.undo && <Action label={logFeedback.undoLabel ?? "Undo"} selected={false} disabled={busy} run={logFeedback.undo} />}
        {logFeedback.resolve && <>
          <Action label="Keep existing" selected={false} disabled={busy} run={() => logFeedback.resolve?.("keep")} />
          {logFeedback.canReplace && <Action label="Use new entry" disabled={busy} run={() => logFeedback.resolve?.("replace")} />}
          <Action label="Cancel save" selected={false} run={() => setLogFeedback(null)} />
        </>}
      </View>
      {showSaveDetails && <ScrollView style={styles.saveDetails} nestedScrollEnabled>
        {logFeedback.details?.map((detail, index) => <Text key={index} style={controls.body}>{detail}</Text>)}
      </ScrollView>}
    </View>}
    {mode === "open" && <View accessibilityRole="tablist" accessibilityLabel="Workspace navigation" style={styles.navigation}>
      {workspaceTabs.map(({ label, icon }) => <Action label={label} icon={icon} key={label} role="tab"
        selected={page === label || label === "Profile" && (page === "Privacy and security" || page === "Body")}
        disabled={busy || !workspace && (label === "History" || label === "This week")} run={() => navigate(label)} />)}
    </View>}
    </View>
    {covered && <View style={styles.cover}><Text style={styles.body}>Bearing</Text></View>}
  </View>;
}

function Secret({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return <Field label={label} secureTextEntry value={value} onChangeText={change}
    autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={256} />;
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  panel: { gap: 12, paddingHorizontal: 20, paddingBottom: 16 },
  navigation: { flexDirection: "row", padding: 4, gap: 4, borderTopWidth: 1, borderColor: colors.muted },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.page, padding: 20 },
  body: { color: colors.ink, fontSize: 17 },
  saveFeedback: { marginHorizontal: 12, marginBottom: 4 },
  saveDetails: { maxHeight: 112 },
});
