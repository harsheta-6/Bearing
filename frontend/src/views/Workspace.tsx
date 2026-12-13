import { CycleStrip } from "../components/CycleStrip";
import { localIntervals } from "../cycleStrip";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { CycleView, InferenceRun, Profile, Timeline } from "../api/types";
import { Button, ButtonLink, Icon, Message, ScreenStatus } from "../components/common";
import { dateLabel, errorText, eventSummary, eventTypes, scopeMessages, sources, titleCase, wordCount } from "../display";
import type { LocalRoute } from "../route";
import { ReadingLibrary } from "./Plan";
import { Capture } from "./Capture";
import { GapCard } from "./GapForm";
import { Checkin } from "./Checkin";
import { BriefCard, PromptCard } from "./DecisionOutputs";
import { Overview, ScopeNotice } from "./Overview";
import { PrivacyControls } from "./PrivacyControls";

type WorkspaceData = { profile: Profile; timeline?: Timeline; cycles?: CycleView[]; run?: InferenceRun };

export function Workspace({ id, route, onMissing, onDeleted }: {
  id: string; route: LocalRoute; onMissing: () => void; onDeleted: () => void;
}) {
  const [data, setData] = useState<WorkspaceData>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const { page } = route;

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const profile = await api.profile(id, request.signal);
        if (request.signal.aborted) return;
        if (profile.scope_status === "out_of_scope") {
          setData({ profile });
          return;
        }
        const [timeline, cycles, run] = await Promise.all([
          page === "timeline" || page === "home" ? api.timeline(id, request.signal) : undefined,
          page === "timeline" || page === "home" || page === "checkin" ? api.cycles(id, request.signal) : undefined,
          page === "home" ? api.overview(id, request.signal) : undefined,
        ]);
        if (!request.signal.aborted) setData({ profile, timeline, cycles, run });
      } catch (error) {
        if (request.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404 && error.detail === "unknown profile") onMissing();
        else setError(errorText(error));
      }
    }
    void load();
    return () => request.abort();
  }, [id, revision, page, onMissing]);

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
    {route.page === "profile" ? <ProfileView profile={profile} onMissing={onMissing} onDeleted={onDeleted} />
      : blocked ? <ScopeNotice profile={profile}>
        <div className="button-row"><ButtonLink href="#/local/profile">View my profile</ButtonLink>
          <ButtonLink variant="secondary" href="#/example/hero">Open the invented example</ButtonLink></div>
      </ScopeNotice>
      : route.page === "add" ? <Capture age={profile.age} key={route.method} method={route.method} id={id} dob={profile.user?.dob ?? ""}
        onSaved={refresh} />
      : route.page === "checkin" && cycles ? <Checkin key={route.cadence} id={id} dob={profile.user?.dob ?? ""} age={profile.age}
        cadence={route.cadence} cycles={cycles} onSaved={refresh} />
      : route.page === "timeline" && timeline && cycles ? <TimelineView timeline={timeline} cycles={cycles} id={id} onSaved={refresh} />
      : run && timeline && cycles && <>
        <h1 className="sr-only">Your bearing</h1>
        <CycleStrip intervals={localIntervals(timeline, cycles)} age={profile.age} />
        {profile.age < 18 && <p className="trusted-adult">If you feel comfortable, talk through changes with a trusted adult. You can choose what to share.</p>}
        {timeline.starts.length > 0 && <>
          <PromptCard key={revision} id={id} />
          <Overview run={run} profile={profile} localHref="#/local" />
          <div className="local-actions"><ButtonLink href="#/local/checkin/weekly">Add a check-in</ButtonLink><ButtonLink variant="secondary" href="#/local/checkin/monthly">Review this month</ButtonLink></div>
        </>}
        {timeline.events.length > 0 && <ReadingLibrary key={id + revision} id={id} />}
        {timeline.events.length > 0 && <BriefCard id={id} />}
      </>}
  </div>;
}

export function TimelineView({ timeline, cycles, id, onSaved }: {
  timeline: Timeline; cycles: CycleView[]; id: string; onSaved: () => void;
}) {
  const [visibleEvents, setVisibleEvents] = useState(12);
  const [visibleCycles, setVisibleCycles] = useState(12);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const newest = [...timeline.events].reverse().filter(event =>
    [eventTypes[event.type], eventSummary(event), event.payload_json.month].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="timeline-page">
    <div className="page-heading heading-with-action">
      <div><h1>Your timeline</h1><p className="lede">Saved observations and the intervals between starts.</p></div>
      {newest.length > 0 && <ButtonLink href="#/local/add/date"><Icon name="plus" /> Add data</ButtonLink>}
    </div>
    {notice && <Message kind="success">{notice}</Message>}
    <GapCard cycles={cycles} id={id} onSaved={message => { setNotice(message); onSaved(); }} />
    {!timeline.events.length ? <div className="empty-panel empty-timeline">
      <h2>No observations saved yet</h2><p>Add a single period start, a file or a dated note to start your timeline.</p>
      <ButtonLink href="#/local/add/date">Add your first date</ButtonLink>
    </div> : <div className="timeline-grid">
      <section aria-labelledby="observations-heading">
        <div className="section-heading"><h2 id="observations-heading">Saved observations</h2>
          <p>{wordCount(timeline.events.length, "observation")} · {wordCount(timeline.starts.length, "period start")}</p></div>
        <label className="form-field">Search notes and observations
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        {!newest.length && <p>No matching observations.</p>}
        <ol className="timeline-list">
          {newest.slice(0, visibleEvents).map((event) => <li key={event.id}>
            {event.payload_json.undated ? <span className="metadata">{String(event.payload_json.month ?? "Date unknown")}</span> :
            <time dateTime={event.event_date} className="metadata">{dateLabel(event.event_date, true)}</time>}
            <strong>{event.payload_json.lengths ? "Cycle lengths in days" : eventTypes[event.type]}</strong>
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
            <span className="metadata">{cycle.answered_unknown ? "Unknown · excluded" : cycle.gap_status === "unconfirmed" ? "Awaiting gap review"
              : cycle.gap_status === "skipped_confirmed" ? "Confirmed no intervening start" : "Completed interval"}</span>
          </li>)}
        </ol> : <p>Two distinct period starts make a completed interval.</p>}
        {visibleCycles < cycles.length && <Button variant="quiet" onClick={() => setVisibleCycles((value) => value + 12)}>Show more intervals</Button>}
      </section>
    </div>}
  </div>;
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

function ProfileView({ profile, onMissing, onDeleted }: {
  profile: Profile; onMissing: () => void; onDeleted: () => void;
}) {
  const user = profile.user;
  if (!user) return null;
  function label(value: unknown) {
    return typeof value === "string" ? contextValues[value] ?? titleCase(value) : "—";
  }
  return <div className="profile-page">
    <div className="page-heading"><h1>Your profile</h1><p className="lede">Review your details or manage your local records.</p></div>
    <PrivacyControls user={user} onMissing={onMissing} onDeleted={onDeleted} />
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
