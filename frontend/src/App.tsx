import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import type { InferenceRun, Profile, Scenario } from "./api/types";
import { Button, ButtonLink, DemoLabel, Disclosure, Message, ScreenStatus, Wordmark } from "./components/common";
import { dateLabel, errorText } from "./display";
import { checkpointLabels, readRoute, scenarios, supportsCheckpoints } from "./route";
import type { Route } from "./route";
import { Onboarding } from "./views/Onboarding";
import { Overview, Welcome } from "./views/Overview";
import { WeeklyPlan } from "./views/Plan";
import { Workspace } from "./views/Workspace";
import { BriefCard, PersonaContext, SimulatedInterrupt } from "./views/DecisionOutputs";

const profileKey = "bearing.localProfileId";
const profileMessages = {
  new: {
    title: "Start with a local profile.",
    description: "Set up a profile before adding dates or notes.",
  },
  missing: {
    title: "That local profile is unavailable.",
    description: "Create a new profile in this workspace or explore the invented example.",
  },
  deleted: {
    title: "Local profile deleted.",
    description: "Bearing removed the record from this database. Copies you downloaded are still on your device.",
  },
};

function screenKey(route: Route) {
  if (route.kind === "example") return `example/${route.page}`;
  if (route.kind !== "local") return route.kind;
  if (route.page === "add") return `add/${route.method}`;
  if (route.page === "checkin") return `checkin/${route.cadence}`;
  return route.page;
}

function savedProfile() {
  try {
    const value = localStorage.getItem(profileKey);
    return value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : "";
  } catch {
    return "";
  }
}

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [profileId, setProfileId] = useState(savedProfile);
  const [profileStatus, setProfileStatus] = useState<keyof typeof profileMessages>("new");
  const main = useRef<HTMLElement>(null);
  const screen = screenKey(route);

  useEffect(() => {
    function syncRoute() { setRoute(readRoute()); }
    function syncProfile(event: StorageEvent) {
      if (event.key !== profileKey && event.key !== null) return;
      const id = savedProfile();
      setProfileId(id);
      setProfileStatus(id ? "new" : "missing");
    }
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("storage", syncProfile);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("storage", syncProfile);
    };
  }, []);

  useEffect(() => {
    main.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen, profileId]);

  const updateProfile = useCallback((id: string, status: keyof typeof profileMessages) => {
    try {
      if (id) localStorage.setItem(profileKey, id);
      else localStorage.removeItem(profileKey);
    } catch {
      // Keep the session usable when browser storage is blocked.
    }
    setProfileId(id);
    setProfileStatus(status);
  }, []);

  const clearMissingProfile = useCallback(() => updateProfile("", "missing"), [updateProfile]);

  function finishSetup(profile: Profile) {
    if (!profile.user) return;
    updateProfile(profile.user.id, "new");
    window.location.hash = "/local";
  }

  return <>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault();
      main.current?.focus();
    }}>Skip to content</a>
    <header className="site-header">
      <div className="page-width header-inner">
        <Wordmark />
        <Navigation route={route} hasProfile={Boolean(profileId)} />
      </div>
    </header>
    <main id="main-content" ref={main} tabIndex={-1} className="page-width">
      {route.kind === "welcome" && <Welcome hasProfile={Boolean(profileId)} />}
      {route.kind === "setup" && (profileId ? <ScreenStatus>
        <h1>You already have a local profile.</h1>
        <p>This browser remembers one profile at a time. You can export or delete your record from Profile.</p>
        <ButtonLink href="#/local/profile">Open my profile</ButtonLink>
      </ScreenStatus> : <Onboarding onComplete={finishSetup} />)}
      {route.kind === "example" && <Example route={route} localHref={profileId ? "#/local" : "#/setup"} />}
      {route.kind === "local" && (profileId
        ? <Workspace key={profileId + "/" + route.page} id={profileId} route={route} onMissing={clearMissingProfile}
          onDeleted={() => updateProfile("", "deleted")} />
        : <ScreenStatus>
          <h1>{profileMessages[profileStatus].title}</h1>
          <p>{profileMessages[profileStatus].description}</p>
          <div className="button-row">
            <ButtonLink href="#/setup">Create my local profile</ButtonLink>
            <ButtonLink variant="secondary" href="#/example/hero">Explore an invented example</ButtonLink>
          </div>
        </ScreenStatus>)}
    </main>
    <footer className="site-footer page-width"><p>Fictional data only. Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.</p><p>Local clinical alerts and emergency screening are disabled pending qualified review.</p></footer>
  </>;
}

function Navigation({ route, hasProfile }: { route: Route; hasProfile: boolean }) {
  if (route.kind === "example") return <nav className="site-nav" aria-label="Example navigation">
    <a href={`#/example/${route.scenario}?checkpoint=${route.checkpoint}`} aria-current={route.page === "home" ? "page" : undefined}>Example result</a>
    <a href={`#/example/${route.scenario}/plan?checkpoint=${route.checkpoint}`} aria-current={route.page === "plan" ? "page" : undefined}>This week</a>
    <a href={hasProfile ? "#/local" : "#/setup"}>My data</a>
  </nav>;
  if (route.kind === "local" && hasProfile) {
    const links = [
      ["home", "#/local", "Overview"], ["add", "#/local/add/date", "Add data"],
      ["checkin", "#/local/checkin/weekly", "Check-in"],
      ["timeline", "#/local/timeline", "Timeline"], ["profile", "#/local/profile", "Profile"],
    ] as const;
    return <nav className="site-nav" aria-label="Local profile navigation">
      {links.map(([page, href, label]) =>
        <a key={page} href={href} aria-current={route.page === page ? "page" : undefined}>{label}</a>,
      )}
    </nav>;
  }
  return null;
}

function Example({ route, localHref }: { route: Extract<Route, { kind: "example" }>; localHref: string }) {
  const { scenario, page, checkpoint } = route;
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<{ scenario: Scenario; checkpoint: string; run?: InferenceRun; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    api.demo(scenario, request.signal, checkpoint).then((run) => {
      if (!request.signal.aborted) setLoad({ scenario, checkpoint, run });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) setLoad({ scenario, checkpoint, error: errorText(error) });
    });
    return () => request.abort();
  }, [scenario, checkpoint, attempt]);
  const current = load?.scenario === scenario && load.checkpoint === checkpoint ? load : undefined;

  return <div className="example-page">
    <div className="workspace-topline">
      <DemoLabel />
      <label className="scenario-control form-field">Example profile
        <select value={scenario} onChange={(event) => {
          window.location.hash = `/example/${event.target.value}${page === "plan" ? "/plan" : ""}`;
        }}>
          {scenarios.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    {supportsCheckpoints(scenario) && <div className="simulation-controls">
      <Disclosure title="Fast-forward an invented record">
        <p>Explore earlier and later checkpoints from this fixed example. Each checkpoint runs through the same engine with only its available observations. This does not simulate an upload or predict how your health will change.</p>
        <div className="button-row">
          {Object.entries(checkpointLabels).map(([value, label]) =>
            <Button key={value} variant={checkpoint === value ? "primary" : "secondary"}
              aria-pressed={checkpoint === value}
              onClick={() => { window.location.hash = `/example/${scenario}${page === "plan" ? "/plan" : ""}?checkpoint=${value}`; }}>
              {label}
            </Button>
          )}
        </div>
      </Disclosure>
      {current?.run && <p className="metadata">Simulation record through {dateLabel(current.run.snapshot.as_of_date, true)} · {checkpointLabels[checkpoint]}</p>}
    </div>}
    {!current ? <ScreenStatus loading><h1>Loading the example</h1></ScreenStatus>
      : current.error ? <ScreenStatus>
        <h1>The example couldn’t load.</h1>
        <Message kind="error">{current.error}</Message>
        <Button onClick={() => { setLoad(undefined); setAttempt((value) => value + 1); }}>Try again</Button>
      </ScreenStatus> : current.run && (current.run.result.result_json.status === "urgent_interrupt" ? <SimulatedInterrupt run={current.run} /> : page === "plan" ? <WeeklyPlan run={current.run} />
        : <>
          <div className="page-heading"><h1>Your bearing</h1></div>
          <Overview run={current.run} localHref={localHref} />
          <PersonaContext run={current.run} />
          <BriefCard run={current.run} />
        </>)}
  </div>;
}
