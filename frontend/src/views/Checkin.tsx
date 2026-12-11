import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api/client";
import type { CheckinCadence, CheckinModule, CheckinResponse, CycleView, PromptPreferences } from "../api/types";
import { Button, ButtonLink, Disclosure, Message } from "../components/common";
import { errorText, todayIso, wordCount } from "../display";
import { GapForm } from "./GapForm";

const symptomLabels: Record<string, string> = {
  cramps: "Cramps", pain: "Pain", tiredness: "Tiredness", dizziness: "Dizziness", acne: "Acne",
  hot_flashes: "Hot flashes", night_sweats: "Night sweats", poor_sleep: "Interrupted sleep",
  mood_changes: "Changes in mood", daily_activity_impact: "Effect on usual activities",
};
const modules: Record<CheckinModule, { title: string; symptoms: string[] }> = {
  general: { title: "Everyday observations", symptoms: ["cramps", "tiredness", "poor_sleep", "mood_changes"] },
  changes: { title: "Temperature, sleep and mood", symptoms: ["hot_flashes", "night_sweats", "poor_sleep", "mood_changes"] },
  teen: { title: "School and everyday life", symptoms: ["tiredness", "dizziness", "cramps", "daily_activity_impact"] },
  cycles: { title: "Pain, skin and cycle changes", symptoms: ["pain", "acne", "tiredness", "daily_activity_impact"] },
};
const names: Record<CheckinCadence, string> = { daily: "A quick check-in", weekly: "Your weekly check-in", monthly: "A monthly look back" };

export function Checkin({ id, dob, age, cadence, cycles, onSaved }: {
  id: string; dob: string; age: number; cadence: CheckinCadence; cycles: CycleView[]; onSaved: () => void;
}) {
  const [day, setDay] = useState(todayIso);
  const [module, setModule] = useState<CheckinModule>(age < 18 ? "teen" : "general");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [symptoms, setSymptoms] = useState<Record<string, string>>({});
  const [flow, setFlow] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<CheckinResponse>();
  const [gapNotice, setGapNotice] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const status = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (saved) status.current?.focus(); }, [saved]);
  const pendingGaps = cycles.filter(item => item.gap_status === "unconfirmed");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const ratings = Object.fromEntries(Object.entries(answers).filter(([, value]) => value).map(([key, value]) => [key, Number(value)]));
    const selected = Object.entries(symptoms).filter(([, value]) => value).map(([name, severity]) => ({ name, severity: Number(severity) }));
    if (!Object.keys(ratings).length && !selected.length && !flow && !reviewed) {
      setError("Choose at least one observation, or confirm a monthly date review."); return;
    }
    setBusy(true); setError("");
    try {
      const response = await api.checkin(id, {
        request_id: requestId.current, event_date: day, cadence, module, answers: ratings,
        symptoms: selected, flow: flow || null, reviewed_dates: reviewed,
      });
      setSaved(response); onSaved();
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }

  return <section className="checkin-page">
    <div className="page-heading"><h1>{names[cadence]}</h1><p className="lede">A few observations, at your pace. Unanswered questions stay unknown.</p></div>
    <nav className="capture-nav" aria-label="Check-in cadence">
      {(["daily", "weekly", "monthly"] as const).map(value => <a key={value} href={`#/local/checkin/${value}`} aria-current={cadence === value ? "page" : undefined}>{value === "daily" ? "Quick check-in" : value === "weekly" ? "Weekly" : "Monthly review"}</a>)}
    </nav>
    <p className="checkin-boundary">Check-ins save observations. Clinical alerts and emergency screening are unavailable in this build.</p>
    {age < 18 && <p className="trusted-adult">If you feel comfortable, talk through changes with a trusted adult. You can choose what to share.</p>}
    {saved ? <div className="capture-done">
      <h2 ref={status} tabIndex={-1}>Your check-in is saved</h2>
      <Message kind="success">{wordCount(saved.events.length, "observation")} saved to your local timeline. This is not a clinical assessment.</Message>
      <div className="button-row"><ButtonLink href="#/local/timeline">View timeline</ButtonLink><ButtonLink variant="secondary" href="#/local">Back to overview</ButtonLink></div>
    </div> : <form className="stack-form checkin-form" onSubmit={submit}>
      <label className="form-field">Observation date<input type="date" required min={dob} max={todayIso()} value={day} onInput={event => setDay(event.currentTarget.value)} /></label>
      {cadence === "weekly" && <label className="form-field">What would you like to record?
        <select value={module} onChange={event => { setModule(event.target.value as CheckinModule); setSymptoms({}); }}>
          {Object.entries(modules).map(([value, entry]) => <option value={value} key={value}>{entry.title}</option>)}
        </select><span className="metadata">A choice of topics, not a life-stage selection or estimate.</span>
      </label>}
      {cadence !== "monthly" && <>
        <fieldset className="checkin-ratings"><legend>How was the day you’re recording?</legend>
          <p className="metadata">Ratings describe that date, even in a weekly check-in. They do not count as seven days of symptoms.</p>
          <div className="form-grid">{[["sleep", "Sleep quality", "Very poor", "Very good"], ["energy", "Energy", "Very low", "Very high"], ["stress", "Stress", "Very low", "Very high"]].map(([name, label, low, high]) =>
            <label className="form-field" key={name}>{label}<select value={answers[name] ?? ""} onChange={event => setAnswers({ ...answers, [name]: event.target.value })}>
              <option value="">Leave unanswered</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value}{value === 1 ? ` · ${low}` : value === 5 ? ` · ${high}` : ""}</option>)}
            </select></label>)}</div>
        </fieldset>
        <fieldset className="checkin-ratings"><legend>Any observations to add?</legend>
          <p className="metadata">Optional severity: 1 is mild, 5 is very strong. Only selected observations are saved.</p>
          <div className="form-grid">{modules[cadence === "daily" ? "general" : module].symptoms.map(name => <label className="form-field" key={name}>{symptomLabels[name]}
            <select value={symptoms[name] ?? ""} onChange={event => setSymptoms({ ...symptoms, [name]: event.target.value })}>
              <option value="">Leave unanswered</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value}{value === 1 ? " · Mild" : value === 5 ? " · Very strong" : ""}</option>)}
            </select></label>)}</div>
        </fieldset>
        <label className="form-field">Flow on this date<select value={flow} onChange={event => setFlow(event.target.value)}>
          <option value="">Leave unanswered</option><option value="none">No bleeding</option><option value="spotting">Spotting</option><option value="light">Light</option><option value="medium">Medium</option><option value="heavy">Heavy</option><option value="very_heavy">Very heavy</option>
        </select><span className="metadata">Bleeding observations can derive a period start in your timeline.</span></label>
      </>}
      {cadence === "monthly" && <div className="monthly-review">
        <h2>Start with the dates</h2><p>Review your saved timeline and any gaps below. A review check-in does not resolve a gap by itself.</p>
        <ButtonLink variant="secondary" href="#/local/timeline">Open my timeline</ButtonLink>
        <label className="choice"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />I’ve looked through my saved dates.</label>
        <p>Anything changed? Add a dated note with the details you want to bring to a conversation.</p><a className="text-link" href="#/local/add/text">Add a dated note</a>
      </div>}
      {error && <Message kind="error">{error}</Message>}
      <Button type="submit" disabled={busy}>{busy ? "Saving check-in…" : "Save check-in"}</Button>
    </form>}
    {cadence === "monthly" && <section className="monthly-gaps"><h2>Gaps to review</h2>
      {gapNotice && <Message kind="success">{gapNotice}</Message>}
      {pendingGaps.length ? pendingGaps.map(cycle => <GapForm key={cycle.id} cycle={cycle} id={id} onSaved={message => { setGapNotice(message); onSaved(); }} />) : <p>No gaps awaiting review in the saved timeline.</p>}
    </section>}
    <Disclosure title="About emergency screening"><p>Clinical rules are disabled pending qualified review. Check-ins do not identify urgent symptoms or confirm that you are safe.</p>
      <a href="#/example/urgent_out_of_scope" className="text-link">View a separate invented interrupt example</a>
    </Disclosure>
    <PromptSettings id={id} />
  </section>;
}

function PromptSettings({ id }: { id: string }) {
  const [prefs, setPrefs] = useState<PromptPreferences>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    api.promptPreferences(id, abort.signal).then(value => { if (!abort.signal.aborted) setPrefs(value); })
      .catch(error => { if (!abort.signal.aborted) setError(errorText(error)); });
    return () => abort.abort();
  }, [id, attempt]);
  return <section className="prompt-settings"><h2>A prompt, when you want one</h2>
    <p>Optional cards on your overview. No push messages, email or background notifications.</p>
    {!prefs && !error && <p role="status">Loading preferences…</p>}
    {prefs && <form className="stack-form" onSubmit={async event => {
      event.preventDefault(); if (busy) return; setBusy(true); setSaved(false); setError("");
      try { setPrefs(await api.savePromptPreferences(id, prefs)); setSaved(true); }
      catch (error) { setError(errorText(error)); } finally { setBusy(false); }
    }}>
      <label className="choice"><input type="checkbox" checked={prefs.enabled} onChange={event => { setPrefs({ ...prefs, enabled: event.target.checked }); setSaved(false); }} />Show optional logging prompts</label>
      <div className="form-grid"><label className="form-field">Weekly day<select value={prefs.weekday} onChange={event => { setPrefs({ ...prefs, weekday: Number(event.target.value) }); setSaved(false); }}>
        {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day, index) => <option key={day} value={index}>{day}</option>)}
      </select></label><label className="form-field">Maximum cards per week<select value={prefs.weekly_cap} onChange={event => { setPrefs({ ...prefs, weekly_cap: Number(event.target.value) }); setSaved(false); }}>
        {[1, 2, 3].map(value => <option key={value} value={value}>{value}</option>)}
      </select></label></div>
      <p className="metadata">A week starts Monday. Monthly review and eligible period-window cards share this cap. A card dismissed or already shown in its period will not be issued again; returning to the same card today does not use another slot.</p>
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save prompt preferences"}</Button>
      {saved && <Message kind="success">Prompt preferences saved.</Message>}
    </form>}
    {error && <><Message kind="error">{error}</Message>{!prefs && <Button onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry preferences</Button>}</>}
  </section>;
}
