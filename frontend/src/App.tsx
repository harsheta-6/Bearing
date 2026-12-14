import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import type { InferenceRun, Profile, Scenario } from "./api/types";
import { Button, ButtonLink, DemoLabel, Disclosure, Message, ScreenStatus, Wordmark } from "./components/common";
import { errorText } from "./display";
import { readRoute, scenarios } from "./route";
import type { Route } from "./route";
import { Onboarding } from "./views/Onboarding";
import { Overview, Welcome } from "./views/Overview";
import { WeeklyPlan } from "./views/Plan";
import { Workspace } from "./views/Workspace";
import { BriefCard, PersonaContext } from "./views/DecisionOutputs";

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
  const [runtime, setRuntime] = useState<{ sample_only: boolean; vault: boolean; locked: boolean }>();
  const [runtimeError, setRuntimeError] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    async function refreshRuntime() {
      try {
        const response = await fetch("/api/runtime", { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Runtime unavailable");
        const status = await response.json();
        if (request.signal.aborted) return;
        if (status.locked) window.location.replace("/unlock");
        else {
          setRuntime(status);
          setRuntimeError(false);
        }
      } catch {
        if (!request.signal.aborted) setRuntimeError(true);
      }
    }
    void refreshRuntime();
    const timer = window.setInterval(refreshRuntime, 30_000);
    return () => { request.abort(); window.clearInterval(timer); };
  }, []);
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
        {runtime && <Navigation route={route} hasProfile={Boolean(profileId)} sampleOnly={runtime.sample_only} />}
        {runtime?.vault && <a className="text-link" href="/lock">Lock</a>}
      </div>
    </header>
    <main id="main-content" ref={main} tabIndex={-1} className="page-width">
      {!runtime && <ScreenStatus loading={!runtimeError}>
        <h1>{runtimeError ? "Bearing couldn’t open" : "Opening Bearing"}</h1>
        {runtimeError && <Button onClick={() => window.location.reload()}>Try again</Button>}
      </ScreenStatus>}
      {runtime?.sample_only && route.kind !== "example" && <ScreenStatus>
        <h1>Explore fictional records</h1><ButtonLink href="#/example/hero">Try a sample</ButtonLink>
      </ScreenStatus>}
      {runtime && !runtime.sample_only && route.kind === "welcome" && <Welcome hasProfile={Boolean(profileId)} />}
      {runtime && !runtime.sample_only && route.kind === "setup" && (profileId ? <ScreenStatus>
        <h1>You already have a local profile.</h1>
        <p>This browser remembers one profile at a time. You can export or delete your record from Profile.</p>
        <ButtonLink href="#/local/profile">Open my profile</ButtonLink>
      </ScreenStatus> : <Onboarding onComplete={finishSetup} />)}
      {runtime?.sample_only && route.kind === "example" && <SampleFeedback />}
      {runtime && route.kind === "example" && <Example route={route} localHref={runtime.sample_only ? "" : profileId ? "#/local" : "#/setup"} />}
      {runtime && !runtime.sample_only && route.kind === "local" && (profileId
        ? <Workspace key={profileId + "/" + route.page} id={profileId} route={route} onMissing={clearMissingProfile}
          onDeleted={() => updateProfile("", "deleted")} />
        : <ScreenStatus>
          <h1>{profileMessages[profileStatus].title}</h1>
          <p>{profileMessages[profileStatus].description}</p>
          <div className="button-row">
            <ButtonLink href="#/setup">Create my local profile</ButtonLink>
            <a className="text-link" href="#/example/hero">Try a sample</a>
          </div>
        </ScreenStatus>)}
    </main>
    <footer className="site-footer page-width"><p>Fictional data only. Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.</p><p>Local clinical alerts and emergency screening are disabled pending qualified review.</p></footer>
  </>;
}

function SampleFeedback() {
  const [status, setStatus] = useState<"idle" | "sending" | "error" | "sent">("idle");
  async function send(answer: "clear" | "unclear") {
    setStatus("sending");
    try {
      const response = await fetch("/api/demo/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer }),
      });
      setStatus(response.ok ? "sent" : "error");
    } catch {
      setStatus("error");
    }
  }
  return <Disclosure title="Optional feedback">
    {status === "sent" ? <p role="status">Feedback saved for this demo session.</p> : <>
      <p>Was the sample easy to understand?</p>
      <div className="button-row">
        <Button variant="secondary" disabled={status === "sending"} onClick={() => void send("clear")}>Yes</Button>
        <Button variant="secondary" disabled={status === "sending"} onClick={() => void send("unclear")}>No</Button>
      </div>
      {status === "error" && <Message kind="error">Feedback did not save. Try again.</Message>}
    </>}
  </Disclosure>;
}

function Navigation({ route, hasProfile, sampleOnly }: { route: Route; hasProfile: boolean; sampleOnly: boolean }) {
  if (route.kind === "example") return <nav className="site-nav" aria-label="Example navigation">
    <a href={`#/example/${route.scenario}`} aria-current={route.page === "home" ? "page" : undefined}>Example result</a>
    <a href={`#/example/${route.scenario}/plan`} aria-current={route.page === "plan" ? "page" : undefined}>This week</a>
    {!sampleOnly && <a href={hasProfile ? "#/local" : "#/setup"}>My data</a>}
  </nav>;
  if (!sampleOnly && route.kind === "local" && hasProfile) {
    const links = [
      ["home", "#/local", "Overview"], ["add", "#/local/add/text", "Add data"],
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
    <p className="metadata">Fictional data</p>
    {localHref && <a className="text-link" href={localHref}>{localHref === "#/local" ? "My profile workspace" : "Start my own profile"}</a>}
    {!current ? <ScreenStatus loading><h1>Loading the example</h1></ScreenStatus>
      : current.error ? <ScreenStatus>
        <h1>The example couldn’t load.</h1>
        <Message kind="error">{current.error}</Message>
        <Button onClick={() => { setLoad(undefined); setAttempt((value) => value + 1); }}>Try again</Button>
      </ScreenStatus> : current.run && (current.run.result.result_json.status === "urgent_interrupt" ? <ScreenStatus>
        <h1>Choose another sample</h1>
        <ButtonLink href="#/example/hero">Try changing cycles</ButtonLink>
      </ScreenStatus> : page === "plan" ? <WeeklyPlan run={current.run} />
        : <>
          <div className="page-heading"><h1>Your bearing</h1></div>
          <Overview run={current.run} localHref={localHref} />
          <PersonaContext run={current.run} />
          {localHref && scenario === "reproductive_pcos" && <Disclosure title="Try the same kind of import">
            <p>Paste these fictional lines into Add data in your local workspace.</p>
            <pre>{"Jan 1, Mar 1\n31 Feb\ncramps after exams"}</pre>
            <ButtonLink variant="secondary" href={localHref === "#/local" ? "#/local/add/text" : localHref}>Open my workspace</ButtonLink>
          </Disclosure>}
          <BriefCard run={current.run} />
        </>)}
  </div>;
}
