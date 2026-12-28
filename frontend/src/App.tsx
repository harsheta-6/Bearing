import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import type { InferenceRun, Profile, Scenario } from "./api/types";
import { Button, ButtonLink, DemoLabel, Disclosure, Message, ScreenStatus, Wordmark } from "./components/common";
import { errorText } from "./display";
import { readRoute, scenarios } from "./route";
import type { Route } from "./route";
import { Onboarding } from "./views/Onboarding";
import { Overview } from "./views/Overview";
import { WeeklyPlan } from "./views/Plan";
import { Workspace } from "./views/Workspace";
import { BriefCard, PersonaContext } from "./views/DecisionOutputs";

const profileKey = "bearing.localProfileId";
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
  const main = useRef<HTMLElement>(null);
  const screen = screenKey(route);
  const sampleOnly = runtime?.sample_only === true;
  const localRoute: Extract<Route, { kind: "local" }> = route.kind === "local" ? route
    : { kind: "local", page: "home", method: "text", cadence: "weekly" };

  useEffect(() => {
    function syncRoute() { setRoute(readRoute()); }
    function syncProfile(event: StorageEvent) {
      if (event.key !== profileKey && event.key !== null) return;
      const id = savedProfile();
      setProfileId(id);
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

  const updateProfile = useCallback((id: string) => {
    try {
      if (id) localStorage.setItem(profileKey, id);
      else localStorage.removeItem(profileKey);
    } catch {
      // Profiles remain usable when browser storage is blocked.
    }
    setProfileId(id);
  }, []);

  const clearMissingProfile = useCallback(() => updateProfile(""), [updateProfile]);

  function finishSetup(profile: Profile) {
    if (!profile.user) return;
    updateProfile(profile.user.id);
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
        {runtime && !sampleOnly && <a className="text-link" href="/?mobile" target="_blank" rel="noopener">Try mobile screens</a>}
        {runtime && <Navigation route={sampleOnly ? route : localRoute} hasProfile={Boolean(profileId)} sampleOnly={sampleOnly} />}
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
      {sampleOnly && route.kind === "example" && <>
        <SampleFeedback />
        <Example route={route} localHref="" />
      </>}
      {runtime && !sampleOnly && (profileId
        ? <Workspace key={profileId + "/" + localRoute.page} id={profileId} route={localRoute} vault={runtime.vault}
            onMissing={clearMissingProfile} onDeleted={() => updateProfile("")} />
        : <Onboarding onComplete={finishSetup} />)}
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
      ["add", "#/local/add/date", "Add log"], ["timeline", "#/local/timeline", "Saved logs"],
      ["suggestions", "#/local/suggestions", "This week"], ["profile", "#/local/profile", "Profile"],
    ] as const;
    return <nav className="site-nav" aria-label="Local profile navigation">
      {links.map(([page, href, label]) =>
        <a key={page} href={href} aria-current={(route.page === page || (page === "timeline" && route.page === "home") ||
          (page === "add" && route.page === "checkin")) ? "page" : undefined}>{label}</a>,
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
            <ButtonLink variant="secondary" href={localHref === "#/local" ? "#/local/add/date" : localHref}>Open my workspace</ButtonLink>
          </Disclosure>}
          <BriefCard run={current.run} />
        </>)}
  </div>;
}
