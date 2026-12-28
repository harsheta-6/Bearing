import { useState } from "react";
import { MobileWorkspace } from "../../mobile/src/MobileWorkspace";
import { DraftContext } from "../../mobile/src/vault/drafts";
import { describeSave, observationLabel } from "../../mobile/src/saveOutcome";
import { undoObservationSave } from "../../mobile/src/workspace";
import "./preview.css";

const top = () => window.scrollTo(0, 0);

export function Preview() {
  const [workspace, setWorkspace] = useState(null);
  const [page, setPage] = useState("Today");
  const [notice, setNotice] = useState(null);
  const [drafts] = useState(() => {
    const fields = new Map();
    return { read: key => fields.get(key), write: (key, value) => fields.set(key, value) };
  });

  function navigate(next) {
    setNotice(null);
    setPage(next);
    top();
  }

  function attempt(action) {
    try { action(); }
    catch (error) { setNotice({ text: error.message }); top(); }
  }

  function save(change, message, done) {
    attempt(() => {
      const next = change(workspace);
      setWorkspace(next);
      setNotice({ text: typeof message === "function" ? message(next) : message });
      done?.();
      top();
    });
  }

  function saveLogs(plan, done, imported, choices = new Map()) {
    attempt(() => {
      const { workspace: next, conflict, changes, writtenIds, deletedIds } = plan(workspace, choices);
      if (conflict) {
        setNotice({
          text: conflict.entry.event_date + " already has " + conflict.existing.map(observationLabel).join(", ") + ".",
          incoming: conflict.existing.length === 1 && observationLabel(conflict.entry),
          choose: choice => saveLogs(plan, done, imported, new Map(choices).set(conflict.key, choice)),
        });
      } else {
        setWorkspace(next);
        setNotice({ ...describeSave(changes, imported),
          undo: () => save(current => undoObservationSave(current, writtenIds, deletedIds), "Save undone.") });
        done?.();
      }
      top();
    });
  }

  return <div className="trial">
    <header><strong>Bearing</strong><span>Mobile preview</span>
      <button onClick={() => confirm("Clear this preview and start again?") && location.reload()}>Start over</button>
    </header>
    <p>Use fictional data. This tab forgets your profile and logs when you refresh or close it.</p>
    {workspace && <nav aria-label="Workspace">{["Today", "History", "This week", "Profile"].map(tab =>
      <button key={tab} aria-current={(page === "Body" ? "Profile" : page) === tab ? "page" : undefined}
        onClick={() => navigate(tab)}>{tab}</button>)}</nav>}
    {notice && <aside role="status">{notice.text}
      {notice.details?.map((line, i) => <div key={i}>{line}</div>)}
      {notice.undoLabel && <button onClick={notice.undo}>{notice.undoLabel}</button>}
      {notice.choose && <><button onClick={() => notice.choose("keep")}>Keep existing</button>
        {notice.incoming && <button onClick={() => notice.choose("replace")}>Use {notice.incoming}</button>}
        <button onClick={() => setNotice(null)}>Cancel</button></>}
    </aside>}
    <main><DraftContext.Provider value={drafts}>
      <MobileWorkspace key={page} page={page} workspace={workspace} stagedProfiles={0} busy={false}
        save={save} saveLogs={saveLogs} navigate={navigate} scrollTop={top}
        run={task => task(() => true)} systemDialog={show => show()} />
    </DraftContext.Provider></main>
    <footer>Education only. Bearing is not a medical device and does not screen for emergencies. Vault and biometric features require the native app.</footer>
  </div>;
}
