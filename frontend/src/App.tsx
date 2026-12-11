import { useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import type { InferenceRun, Profile, Scenario } from "./api/types";
import { Button, ButtonLink, DemoLabel, Message, ScreenStatus, Wordmark } from "./components/common";
import { errorText } from "./display";
import { readRoute, scenarios } from "./route";
import type { Route } from "./route";
import { Onboarding } from "./views/Onboarding";
import { Overview, Welcome } from "./views/Overview";
import { WeeklyPlan } from "./views/Plan";
import { Workspace } from "./views/Workspace";

const profileKey = "bearing.localProfileId";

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
  const [missingProfile, setMissingProfile] = useState(false);
  const main = useRef<HTMLElement>(null);
  const screen = route.kind === "local" ? `local/${route.page}/${route.page === "add" ? route.method : ""}`
    : route.kind === "example" ? `example/${route.page}` : route.kind;

  useEffect(() => {
    function syncRoute() { setRoute(readRoute()); }
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  useEffect(() => {
    main.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen]);

  function updateProfile(id: string) {
    try {
      if (id) localStorage.setItem(profileKey, id);
      else localStorage.removeItem(profileKey);
    } catch {
      // Private browser settings can prevent resume storage. This session still works.
    }
    setProfileId(id);
  }

  function finishSetup(profile: Profile) {
    if (!profile.user) return;
    updateProfile(profile.user.id);
    setMissingProfile(false);
    window.location.hash = "/local";
  }

  function clearMissingProfile() {
    updateProfile("");
    setMissingProfile(true);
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
      {route.kind === "setup" && <Onboarding onComplete={finishSetup} />}
      {route.kind === "example" && <Example route={route} localHref={profileId ? "#/local" : "#/setup"} />}
      {route.kind === "local" && (profileId
        ? <Workspace key={profileId} id={profileId} route={route} onMissing={clearMissingProfile} />
        : <ScreenStatus>
          <h1>{missingProfile ? "That local profile is unavailable." : "Start with a local profile."}</h1>
          <p>{missingProfile ? "Create a new profile in this workspace or explore the invented example." : "Set up a profile before adding dates or notes."}</p>
          <div className="button-row">
            <ButtonLink href="#/setup">Create my local profile</ButtonLink>
            <ButtonLink variant="secondary" href="#/example/hero">Explore an invented example</ButtonLink>
          </div>
        </ScreenStatus>)}
    </main>
  </>;
}

function Navigation({ route, hasProfile }: { route: Route; hasProfile: boolean }) {
  if (route.kind === "example") return <nav className="site-nav" aria-label="Example navigation">
    <a href={`#/example/${route.scenario}`} aria-current={route.page === "home" ? "page" : undefined}>Example result</a>
    <a href={`#/example/${route.scenario}/plan`} aria-current={route.page === "plan" ? "page" : undefined}>This week</a>
    <a href={hasProfile ? "#/local" : "#/setup"}>My data</a>
  </nav>;
  if (route.kind === "local" && hasProfile) {
    const links = [
      ["home", "#/local", "Overview"], ["add", "#/local/add/date", "Add data"],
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
  const { scenario, page } = route;
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<{ scenario: Scenario; run?: InferenceRun; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    api.demo(scenario, request.signal).then((run) => {
      if (!request.signal.aborted) setLoad({ scenario, run });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) setLoad({ scenario, error: errorText(error) });
    });
    return () => request.abort();
  }, [scenario, attempt]);
  const current = load?.scenario === scenario ? load : undefined;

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
    {!current ? <ScreenStatus loading><h1>Loading the example</h1></ScreenStatus>
      : current.error ? <ScreenStatus>
        <h1>The example couldn’t load.</h1>
        <Message kind="error">{current.error}</Message>
        <Button onClick={() => { setLoad(undefined); setAttempt((value) => value + 1); }}>Try again</Button>
      </ScreenStatus> : current.run && (page === "plan" ? <WeeklyPlan run={current.run} />
        : <>
          <div className="page-heading"><h1>Your bearing</h1></div>
          <Overview run={current.run} localHref={localHref} />
        </>)}
  </div>;
}
