import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { User } from "../api/types";
import { Button, ButtonLink, Icon, Message } from "../components/common";
import { errorText } from "../display";

export function PrivacyControls({ user, vault, onDeleted, onMissing }: {
  user: User; vault: boolean; onDeleted: () => void; onMissing: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(false);
  const confirmBox = useRef<HTMLInputElement>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (confirming) confirmBox.current?.focus();
  }, [confirming]);

  async function download() {
    setBusy("export");
    setError("");
    setRequested(false);
    try {
      const file = await api.exportProfile(user.id);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "bearing-records.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setRequested(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404 && error.detail === "unknown profile") onMissing();
      else setError(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!accepted || busy) return;
    setBusy("delete");
    setError("");
    try {
      if (await api.deleteProfile(user.id)) onDeleted();
      else onMissing();
    } catch {
      setError("Bearing couldn’t confirm deletion. Check the local service and try again.");
      setBusy(null);
    }
  }

  return <section className="privacy-controls" aria-labelledby="records-heading">
    <h2 id="records-heading">Your local records</h2>
    <p>Download a copy of your profile, notes, check-ins, corrections, import history, saved assessments and prompt activity. The JSON file is unencrypted. Keep it somewhere private.</p>
    {vault && <p>An encrypted workspace backup includes every local profile. Keep your passphrase to restore it.</p>}
    <div className="button-row">
      <Button disabled={!!busy} onClick={download}><Icon name="file" />
        {busy === "export" ? "Preparing copy…" : "Download records (JSON)"}
      </Button>
      {vault && <ButtonLink variant="secondary" href="/api/vault/backup" download>Download encrypted workspace</ButtonLink>}
      <Button variant="quiet" aria-expanded={confirming} disabled={!!busy}
        onClick={() => { setConfirming(!confirming); setAccepted(false); setError(""); }}>
        {confirming ? "Cancel deletion" : "Delete local profile"}
      </Button>
    </div>
    {requested && <Message>Download requested. Check your downloads before deleting anything.</Message>}
    {confirming && <div className="delete-confirmation">
      <h3>Delete the profile for {user.nickname}?</h3>
      <p>This permanently removes this profile and all its records from Bearing’s local database. Downloaded copies and backups remain.</p>
      <label className="choice">
        <input ref={confirmBox} type="checkbox" checked={accepted} disabled={!!busy}
          onChange={(event) => setAccepted(event.target.checked)} />
        <span>I understand this can’t be undone.</span>
      </label>
      <Button variant="secondary" disabled={!!busy || !accepted} onClick={remove}>
        {busy === "delete" ? "Deleting…" : "Permanently delete profile"}
      </Button>
    </div>}
    {error && <Message kind="error">{error}</Message>}
  </section>;
}
