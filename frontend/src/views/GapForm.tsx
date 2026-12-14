import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api/client";
import type { CycleView, GapResolutionRequest } from "../api/types";
import { Button, Disclosure, Message } from "../components/common";
import { dateLabel, errorText, shiftDate, wordCount } from "../display";

function GapForm({ cycle, id, onSaved }: {
  cycle: CycleView; id: string; onSaved: (message: string) => void;
}) {
  const [date, setDate] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  async function resolve(body: GapResolutionRequest) {
    if (working || done) return;
    setWorking(true);
    setError("");
    try {
      await api.resolveGap(id, cycle.id, body);
      setDone(true);
      onSaved("Gap review saved. Your intervals are updating.");
    } catch (error) {
      setError(errorText(error));
    } finally {
      setWorking(false);
    }
  }
  function addDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (date) void resolve({ missing_start_date: date });
  }
  return <article className="gap-row">
    <div><h3>{wordCount(cycle.length_days, "day")} between starts</h3>
      <p>{dateLabel(cycle.start_date, true)} to {dateLabel(cycle.next_start_date, true)}</p></div>
    <div className="button-row">
      <Button variant="secondary" disabled={working || done}
        onClick={() => void resolve({ resolution: "skipped_confirmed" })}>No period</Button>
      <Button variant="secondary" disabled={working || done}
        onClick={() => void resolve({ resolution: "unknown" })}>Not sure</Button>
      <Button variant="quiet" disabled={working || done}
        onClick={() => void resolve({ resolution: "unknown" })}>Skip</Button>
    </div>
    {error && <Message kind="error">{error}</Message>}
    <Disclosure title="Yes, a period">
      <form className="gap-date-form" onSubmit={addDate}>
        <label className="form-field">Missing start date
          <input type="date" required value={date} min={shiftDate(cycle.start_date, 1)} max={shiftDate(cycle.next_start_date, -1)}
            onInput={(event) => setDate(event.currentTarget.value)} />
        </label>
        <Button type="submit" disabled={working || done}>Save missing start</Button>
      </form>
    </Disclosure>
  </article>;
}


export function GapCard({ cycles, id, onSaved }: {
  cycles: CycleView[]; id: string; onSaved: (message: string) => void;
}) {
  const pending = cycles.filter(c => c.gap_status === "unconfirmed" && !c.answered_unknown);
  if (!pending.length) return null;
  return <section id="possible-missing-period" tabIndex={-1} className="timeline-gaps" aria-label="Gaps awaiting review">
    <h2>A possible missing period</h2>
    <p>Did you have a period between these dates? Choose Not sure or Skip to leave the gap out of calculations. We won’t ask again.</p>
    {pending.map(cycle => <GapForm key={cycle.id} cycle={cycle} id={id} onSaved={onSaved} />)}
  </section>;
}
