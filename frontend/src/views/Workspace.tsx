import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "../api/client";
import type { CycleView, GapResolutionRequest, InferenceRun, Profile, Timeline } from "../api/types";
import { Button, ButtonLink, Disclosure, Icon, Message, ScreenStatus } from "../components/common";
import { dateLabel, errorText, eventSummary, eventTypes, scopeMessages, shiftDate, sources, titleCase, wordCount } from "../display";
import type { LocalRoute } from "../route";
import { Capture } from "./Capture";
import { Overview, ScopeNotice } from "./Overview";

type WorkspaceData = { profile: Profile; timeline: Timeline; cycles: CycleView[]; run?: InferenceRun };

export function Workspace({ id, route, onMissing }: { id: string; route: LocalRoute; onMissing: () => void }) {
  const [data, setData] = useState<WorkspaceData>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const profile = await api.profile(id, request.signal);
        if (request.signal.aborted) return;
        const [timeline, cycles, run] = await Promise.all([
          api.timeline(id, request.signal), api.cycles(id, request.signal),
          profile.scope_status === "eligible" ? api.infer(id, request.signal) : undefined,
        ]);
        if (!request.signal.aborted) setData({ profile, timeline, cycles, run });
      } catch (error) {
        if (request.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) onMissing();
        else setError(errorText(error));
      }
    }
    void load();
    return () => request.abort();
  // Profile identity and explicit data saves determine when a new snapshot is needed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, revision]);

  function refresh() {
    setError("");
    setRevision((value) => value + 1);
  }

  if (!data) return <ScreenStatus loading={!error}>
    <h1>{error ? "Your workspace couldn’t load." : "Opening your workspace"}</h1>
    {error && <><Message kind="error">{error}</Message><Button onClick={refresh}>Try again</Button></>}
  </ScreenStatus>;
  const { profile, timeline, cycles, run } = data;
  const blocked = profile.scope_status === "out_of_scope";

  return <div className="local-page">
    <div className="workspace-topline local-topline">
      <p className="local-label">Local profile <span>{profile.user?.nickname}</span></p>
      <a className="text-link" href="#/example/hero">Explore the invented example</a>
    </div>
    {error && <div className="refresh-error">
      <Message kind="error">The displayed data could not refresh. {error}</Message><Button variant="secondary" onClick={refresh}>Refresh data</Button>
    </div>}
    {route.page === "profile" ? <ProfileView profile={profile} />
      : blocked ? <ScopeNotice profile={profile}>
        <div className="button-row"><ButtonLink href="#/local/profile">View my profile</ButtonLink>
          <ButtonLink variant="secondary" href="#/example/hero">Open the invented example</ButtonLink></div>
      </ScopeNotice>
      : route.page === "add" ? <Capture key={route.method} method={route.method} id={id} dob={profile.user?.dob ?? ""}
        onSaved={refresh} />
      : route.page === "timeline" ? <TimelineView timeline={timeline} cycles={cycles} id={id} onSaved={refresh} />
      : run && <>
        <div className="page-heading"><h1>Your bearing</h1></div>
        <Overview run={run} profile={profile} localHref="#/local" />
      </>}
  </div>;
}

export function TimelineView({ timeline, cycles, id, onSaved }: {
  timeline: Timeline; cycles: CycleView[]; id: string; onSaved: () => void;
}) {
  const [visibleEvents, setVisibleEvents] = useState(12);
  const [visibleCycles, setVisibleCycles] = useState(12);
  const [notice, setNotice] = useState("");
  const pending = cycles.filter((cycle) => cycle.gap_status === "unconfirmed");
  const newest = [...timeline.events].reverse();
  return <div className="timeline-page">
    <div className="page-heading heading-with-action">
      <div><h1>Your timeline</h1><p className="lede">Saved observations and the intervals between starts.</p></div>
      <ButtonLink href="#/local/add/date"><Icon name="plus" /> Add data</ButtonLink>
    </div>
    {notice && <Message kind="success">{notice}</Message>}
    {pending.length > 0 && <section className="timeline-gaps" aria-label="Gaps awaiting review">
      <div className="section-heading"><h2>Gaps to review</h2><p>These intervals stay out of the data meter until you confirm what happened.</p></div>
      {pending.map((cycle) => <GapForm key={cycle.id} cycle={cycle} id={id} onSaved={(message) => { setNotice(message); onSaved(); }} />)}
    </section>}
    {!timeline.events.length ? <div className="empty-panel">
      <h2>No observations saved yet</h2><p>Add a single period start, a file or a dated note to start your timeline.</p>
      <ButtonLink href="#/local/add/date">Add your first date</ButtonLink>
    </div> : <div className="timeline-grid">
      <section aria-labelledby="observations-heading">
        <div className="section-heading"><h2 id="observations-heading">Saved observations</h2>
          <p>{wordCount(timeline.events.length, "observation")} · {wordCount(timeline.starts.length, "period start")}</p></div>
        <ol className="timeline-list">
          {newest.slice(0, visibleEvents).map((event) => <li key={event.id}>
            <time dateTime={event.event_date} className="metadata">{dateLabel(event.event_date, true)}</time>
            <strong>{eventTypes[event.type]}</strong>
            <span className="metadata">{sources[event.source]}{event.date_uncertainty_days > 0 ? ` · Up to ${wordCount(event.date_uncertainty_days, "day")} uncertain` : ""}</span>
            {eventSummary(event) && <p>{eventSummary(event)}</p>}
          </li>)}
        </ol>
        {visibleEvents < newest.length && <Button variant="quiet" onClick={() => setVisibleEvents((value) => value + 12)}>Show more observations</Button>}
      </section>
      <section aria-labelledby="intervals-heading">
        <div className="section-heading"><h2 id="intervals-heading">Cycle intervals</h2><p>Each interval runs from one start to the next.</p></div>
        {cycles.length ? <ol className="timeline-list cycle-list">
          {[...cycles].reverse().slice(0, visibleCycles).map((cycle) => <li key={cycle.id}>
            <strong>{wordCount(cycle.length_days, "day")}</strong>
            <p>{dateLabel(cycle.start_date, true)} to {dateLabel(cycle.next_start_date, true)}</p>
            <span className="metadata">{cycle.gap_status === "unconfirmed" ? "Awaiting gap review"
              : cycle.gap_status === "skipped_confirmed" ? "Confirmed no intervening start" : "Completed interval"}</span>
          </li>)}
        </ol> : <p>Two distinct period starts make a completed interval.</p>}
        {visibleCycles < cycles.length && <Button variant="quiet" onClick={() => setVisibleCycles((value) => value + 12)}>Show more intervals</Button>}
      </section>
    </div>}
  </div>;
}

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

const contextNames: Record<string, string> = {
  pregnancy_status: "Pregnancy and postpartum", period_status: "Period status", medication: "Medication and contraception",
  surgical_history: "Surgery", condition: "Diagnosed conditions",
};

const contextValues: Record<string, string> = {
  not_pregnant: "None of the listed states apply", menstruating: "Has periods", not_started: "Periods haven’t started",
  stopped_12_months: "Periods stopped at least 12 months ago", none: "None declared", unknown: "Not sure or prefer not to say",
  pcos: "PCOS", copper_iud: "Copper IUD", recent_hormonal_stop: "Recently stopped hormonal medication",
  oophorectomy: "Surgery to remove an ovary or ovaries",
};

function ProfileView({ profile }: { profile: Profile }) {
  const user = profile.user;
  if (!user) return null;
  function label(value: unknown) {
    return typeof value === "string" ? contextValues[value] ?? titleCase(value) : "—";
  }
  return <div className="profile-page">
    <div className="page-heading"><h1>Your profile</h1><p className="lede">The details you shared when setting up this local workspace.</p></div>
    {profile.scope_reasons.length > 0 && <Message>
      {profile.scope_reasons.map((reason) => <p key={reason}>{scopeMessages[reason] ?? titleCase(reason)}</p>)}
    </Message>}
    <dl className="profile-details">
      <div><dt>Nickname</dt><dd>{user.nickname}</dd></div>
      <div><dt>Date of birth</dt><dd>{dateLabel(user.dob)} · Age {profile.age}</dd></div>
      {profile.contexts.map((context) => <div key={context.id}>
        <dt>{contextNames[context.kind] ?? titleCase(context.kind)}</dt>
        <dd>{Array.isArray(context.value_json) ? context.value_json.map(label).join(", ") || "Nothing shared"
          : label(context.value_json)}</dd>
      </div>)}
      <div><dt>Consent saved</dt><dd>{dateLabel(user.consent_at.slice(0, 10))}</dd></div>
    </dl>
  </div>;
}
