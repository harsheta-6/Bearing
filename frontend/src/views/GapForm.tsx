import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api/client";
import type { CycleView, GapResolutionRequest } from "../api/types";
import { Button, Disclosure, Message } from "../components/common";
import { dateLabel, errorText, shiftDate, wordCount } from "../display";

export function GapForm({ cycle, id, onSaved }: {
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
    <Disclosure title="Review this gap">
      <p>Was there another period start between these dates?</p>
      <Button variant="secondary" disabled={working || done}
        onClick={() => void resolve({ resolution: "skipped_confirmed" })}>Confirm no intervening start</Button>
      <form className="gap-date-form" onSubmit={addDate}>
        <label className="form-field">Missing start date
          <input type="date" required value={date} min={shiftDate(cycle.start_date, 1)} max={shiftDate(cycle.next_start_date, -1)}
            onInput={(event) => setDate(event.currentTarget.value)} />
        </label>
        <Button type="submit" disabled={working || done}>Save missing start</Button>
      </form>
      {error && <Message kind="error">{error}</Message>}
    </Disclosure>
  </article>;
}

