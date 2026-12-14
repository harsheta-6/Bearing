import { CycleStrip } from "../components/CycleStrip";
import { localIntervals } from "../cycleStrip";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { CycleView, Profile, Timeline } from "../api/types";
import { Button, ButtonLink, Disclosure, Message, ScreenStatus } from "../components/common";
import { dateLabel, errorText, eventSummary, eventTypes, scopeMessages, sources, titleCase } from "../display";
import type { LocalRoute } from "../route";
import { ReadingLibrary } from "./Plan";
import { Onboarding } from "./Onboarding";
import { Capture } from "./Capture";
import { GapCard } from "./GapForm";
import { Checkin } from "./Checkin";
import { BriefCard, PromptCard } from "./DecisionOutputs";
import { ScopeNotice } from "./Overview";
import { PrivacyControls } from "./PrivacyControls";

type WorkspaceData = { profile: Profile; timeline?: Timeline; cycles?: CycleView[] };

export function Workspace({ id, route, onMissing, onDeleted }: {
  id: string; route: LocalRoute; onMissing: () => void; onDeleted: () => void;
}) {
  const [data, setData] = useState<WorkspaceData>();
  const [completing, setCompleting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
        const [timeline, cycles] = await Promise.all([
          page === "timeline" || page === "home" || page === "checkin" ? api.timeline(id, request.signal) : undefined,
          page === "timeline" || page === "home" ? api.cycles(id, request.signal) : undefined,
        ]);
        if (!request.signal.aborted) setData({ profile, timeline, cycles });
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
  const { profile, timeline, cycles } = data;
  const blocked = profile.scope_status === "out_of_scope";

  const knownKinds = new Set(profile.contexts.filter(context =>
    !context.valid_to &&
    context.value_json !== "unknown" && !(Array.isArray(context.value_json) && context.value_json.includes("unknown"))
  ).map(context => context.kind));
  if (completing) return <Onboarding existing={profile} onComplete={() => { setCompleting(false); refresh(); }} />;

  return <div className="local-page">
    <div className="workspace-topline local-topline">
      <p className="local-label">Local profile <span>{profile.user?.nickname}</span></p>
    </div>
    {error && <div className="refresh-error">
      <Message kind="error">The displayed data could not refresh. {error}</Message><Button variant="secondary" onClick={refresh}>Refresh data</Button>
    </div>}
    {route.page === "profile" ? <ProfileView profile={profile} onMissing={onMissing} onDeleted={onDeleted} />
      : blocked ? <ScopeNotice profile={profile}>
        <div className="button-row"><ButtonLink href="#/local/profile">View my profile</ButtonLink>
          <a className="text-link" href="#/example/hero">Try a sample</a></div>
      </ScopeNotice>
      : route.page === "add" ? <Capture age={profile.age} key={route.method} method={route.method} id={id} dob={profile.user?.dob ?? ""}
        onSaved={refresh} />
      : route.page === "checkin" ? <Checkin key={route.cadence} id={id} dob={profile.user?.dob ?? ""} age={profile.age}
        cadence={route.cadence} starts={timeline?.starts ?? []} onSaved={refresh} />
      : timeline && cycles && <>
        <h1 className="sr-only">Your bearing</h1>
        <CycleStrip intervals={localIntervals(timeline, cycles)} age={profile.age} />
        <GapCard cycles={cycles} id={id} onSaved={refresh} />
        {(!knownKinds.has("period_status") || !knownKinds.has("pregnancy_status") || !knownKinds.has("medication")) &&
          <section className="next-step">
            <h2>Complete your profile</h2>
            <p>Share optional details to add context to your cycle record.</p>
            <Button variant="secondary" onClick={() => setCompleting(true)}>Add profile details</Button>
          </section>}
        {route.page === "timeline" && <SavedNotes timeline={timeline} />}
        <details className="disclosure" onToggle={event => setMoreOpen(event.currentTarget.open)}>
          <summary>More</summary>
          <div className="disclosure-body">
          <div className="button-row">
            <a className="text-link" href="#/local/checkin/weekly">Catch up</a>
            {route.page !== "timeline" && <a className="text-link" href="#/local/timeline">Saved dates and notes</a>}
            <a className="text-link" href="#/local/profile">Profile</a>
            <a className="text-link" href="#/example/hero">Try a sample</a>
          </div>
          {profile.age < 18 && <p className="trusted-adult">A trusted adult can help you talk through changes.</p>}
          {moreOpen && <PromptCard key={revision} id={id} />}
          <ReadingLibrary key={id + revision} id={id} />
          {timeline.events.length > 0 && <BriefCard id={id} />}
          </div>
        </details>
      </>}
  </div>;
}

function SavedNotes({ timeline }: { timeline: Timeline }) {
  const [visibleEvents, setVisibleEvents] = useState(12);
  const [search, setSearch] = useState("");
  const newest = [...timeline.events].reverse().filter(event =>
    [eventTypes[event.type], eventSummary(event), event.payload_json.month].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <Disclosure title="Saved dates and notes">
        <label className="form-field">Search notes and observations
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        {!newest.length && <p>No matching observations.</p>}
        <ol className="timeline-list">
          {newest.slice(0, visibleEvents).map((event) => <li key={event.id}>
            {event.payload_json.undated ? <span className="metadata">{String(event.payload_json.month ?? "Date unknown")}</span> :
            <time dateTime={event.event_date} className="metadata">{dateLabel(event.event_date, true)}</time>}
            <strong>{event.payload_json.lengths ? "Cycle lengths in days" : eventTypes[event.type]}</strong>
            <span className="metadata">{sources[event.source]}{event.date_uncertainty_days > 0 ? ` · Approximate date` : ""}</span>
            {eventSummary(event) && <p>{eventSummary(event)}</p>}
          </li>)}
        </ol>
        {visibleEvents < newest.length && <Button variant="quiet" onClick={() => setVisibleEvents((value) => value + 12)}>Show more observations</Button>}
  </Disclosure>;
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
