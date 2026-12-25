import { CycleStrip } from "../components/CycleStrip";
import { localIntervals } from "../cycleStrip";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { CandidateEvent, CycleView, Profile, Timeline } from "../api/types";
import { Button, ButtonLink, Message, ScreenStatus } from "../components/common";
import { dateLabel, errorText, eventSummary, eventTypes, scopeMessages, sources, titleCase, todayIso } from "../display";
import type { LocalRoute } from "../route";
import { ReadingLibrary } from "./Plan";
import { Onboarding } from "./Onboarding";
import { Capture } from "./Capture";
import { GapCard } from "./GapForm";
import { Checkin } from "./Checkin";
import { BriefCard, PromptCard } from "./DecisionOutputs";
import { ScopeNotice } from "./Overview";
import { PrivacyControls } from "./PrivacyControls";
import { ProposalEditor } from "./ProposalEditor";

type WorkspaceData = { profile: Profile; timeline?: Timeline; cycles?: CycleView[] };

export function Workspace({ id, route, vault, onMissing, onDeleted }: {
  id: string; route: LocalRoute; vault: boolean; onMissing: () => void; onDeleted: () => void;
}) {
  const [data, setData] = useState<WorkspaceData>();
  const [completing, setCompleting] = useState(false);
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
    {route.page === "profile" ? <>
        <ProfileView profile={profile} vault={vault} onMissing={onMissing} onDeleted={onDeleted} />
        {!blocked && (!knownKinds.has("period_status") || !knownKinds.has("pregnancy_status") || !knownKinds.has("medication")) &&
          <section className="profile-completion">
            <h2>Complete your profile</h2>
            <p>Share optional details to add context to your cycle record.</p>
            <Button variant="secondary" onClick={() => setCompleting(true)}>Add profile details</Button>
          </section>}
      </>
      : blocked ? <ScopeNotice profile={profile}>
        <ButtonLink href="#/local/profile">View my profile</ButtonLink>
      </ScopeNotice>
      : route.page === "suggestions" ? <div className="workspace-screen">
        <div className="page-heading"><h1>This week</h1></div>
        <ReadingLibrary key={id + revision} id={id} />
      </div>
      : route.page === "add" || route.page === "checkin" ? <div className="workspace-screen">
        <nav className="log-input-nav" aria-label="Choose what to log">
          <a className="text-link" aria-current={route.page === "add" ? "page" : undefined}
            href="#/local/add/date">Period dates and notes</a>
          <a className="text-link" aria-current={route.page === "checkin" ? "page" : undefined}
            href="#/local/checkin/weekly">Symptoms and flow</a>
        </nav>
        {route.page === "add" ? <Capture key={route.method} method={route.method} id={id} dob={profile.user?.dob ?? ""}
          onSaved={refresh} /> : <Checkin key={route.cadence} id={id} dob={profile.user?.dob ?? ""} age={profile.age}
          cadence={route.cadence} starts={timeline?.starts ?? []} onSaved={refresh} />}
      </div>
      : timeline && cycles && <div className="workspace-screen">
        <div className="page-heading"><h1>Saved logs</h1></div>
        <CycleStrip intervals={localIntervals(timeline, cycles)} age={profile.age} actions={false} />
        <GapCard cycles={cycles} id={id} onSaved={refresh} />
        <SavedNotes timeline={timeline} id={id} dob={profile.user?.dob ?? ""} onSaved={refresh} />
        <PromptCard key={revision} id={id} />
        {timeline.events.length > 0 && <BriefCard id={id} />}
      </div>}
  </div>;
}

function SavedNotes({ timeline, id, dob, onSaved }: {
  timeline: Timeline; id: string; dob: string; onSaved: () => void;
}) {
  const [visibleEvents, setVisibleEvents] = useState(12);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [notice, setNotice] = useState("");
  const inferredStarts = new Set(timeline.starts.filter(start => start.from_flow).map(start => start.anchor_event_id));
  async function saveEdit(eventId: string, updated: CandidateEvent) {
    if (busy) return;
    setBusy(true);
    setEditError("");
    try {
      await api.correctEvent(id, eventId, updated);
      setEditing("");
      setNotice("Changes saved.");
      onSaved();
    } catch (reason) {
      setEditError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }
  const newest = [...timeline.events].reverse().filter(event =>
    [eventTypes[event.type], eventSummary(event), event.payload_json.month].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="saved-observations" aria-labelledby="saved-observations-heading">
    <h2 id="saved-observations-heading">Dates and notes</h2>
    <label className="form-field">Search notes and observations
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
    </label>
    {!newest.length && <p>{timeline.events.length ? "No matching observations." : "No observations saved yet."}</p>}
    {notice && <Message>{notice}</Message>}
    <ol className="timeline-list">
      {newest.slice(0, visibleEvents).map((event) => <li key={event.id}>
        {event.payload_json.undated ? <span className="metadata">{String(event.payload_json.month ?? "Date unknown")}</span> :
        <time dateTime={event.event_date} className="metadata">{dateLabel(event.event_date, true)}</time>}
        <strong>{event.payload_json.lengths ? "Cycle lengths in days" : eventTypes[event.type]}</strong>
        <span className="metadata">{sources[event.source]}{event.date_uncertainty_days > 0 ? ` · Approximate date` : ""}</span>
        {inferredStarts.has(event.id) && <span className="metadata">Period start inferred from this flow entry</span>}
        {eventSummary(event) && <p>{eventSummary(event)}</p>}
        {editing === event.id ? <>
          <ProposalEditor key={event.id} initial={event} recalled={event.source === "recalled"}
            minDate={dob} maxDate={todayIso()} busy={busy} submitLabel="Save changes"
            onApply={updated => void saveEdit(event.id, updated)} onCancel={() => setEditing("")} />
          {editError && <Message kind="error">{editError}</Message>}
        </> : <Button variant="secondary" disabled={busy} onClick={() => {
          setNotice("");
          setEditError("");
          setEditing(event.id);
        }}>Edit</Button>}
      </li>)}
    </ol>
    {visibleEvents < newest.length && <Button variant="quiet" onClick={() => setVisibleEvents((value) => value + 12)}>Show more observations</Button>}
  </section>;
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

function ProfileView({ profile, vault, onMissing, onDeleted }: {
  profile: Profile; vault: boolean; onMissing: () => void; onDeleted: () => void;
}) {
  const user = profile.user;
  if (!user) return null;
  function label(value: unknown) {
    return typeof value === "string" ? contextValues[value] ?? titleCase(value) : "—";
  }
  return <div className="profile-page">
    <div className="page-heading"><h1>Your profile</h1><p className="lede">Review your details or manage your local records.</p></div>
    <PrivacyControls user={user} vault={vault} onMissing={onMissing} onDeleted={onDeleted} />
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
