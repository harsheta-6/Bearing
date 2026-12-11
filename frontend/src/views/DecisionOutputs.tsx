import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { InferenceRun, LoggingPrompt } from "../api/types";
import { Button, ButtonLink, Disclosure, Icon, Message } from "../components/common";
import { errorText, inputText } from "../display";

export function BriefCard({ id, run }: { id?: string; run?: InferenceRun }) {
  const href = id ? `/api/users/${encodeURIComponent(id)}/brief.pdf`
    : `/api/demo/brief.pdf?scenario=${encodeURIComponent(run?.scenario ?? "hero")}&checkpoint=${run?.checkpoint ?? "full"}`;
  return <section className="brief-card">
    <div><h2>A record to bring along</h2><p>{id ? "Your saved dates, observed symptoms and declared context, ready for a healthcare conversation." : "A one-page summary of this invented example, with its data and limitations."}</p>
      <p className="metadata">Includes a timeline, source quality and five questions. {id ? "No clinical assessment or stage estimate." : "Not a clinical assessment. All observations are invented."} Generated locally; no report is saved on the server.</p></div>
    <ButtonLink href={href} download><Icon name="file" />Download summary (PDF)</ButtonLink>
  </section>;
}

export function PersonaContext({ run }: { run: InferenceRun }) {
  const context = run.decision_context;
  if (!context) return null;
  return <section className="persona-context">
    <h2>{context.title}</h2><p>{context.observation}</p><p>{context.boundary}</p>
    {context.trusted_adult && <p className="trusted-adult">If you feel comfortable, bring a trusted adult into the conversation. You can choose what to share.</p>}
    <Disclosure title="Sources and review status"><p>These sources inform the demonstration candidates. Qualified content review is pending.</p>
      <ul className="reason-list">{context.source_citations.map(source => <li key={source}><a className="text-link" href={source} target="_blank" rel="noopener noreferrer">Read {new URL(source).hostname.replace(/^www\./, "")} <span className="sr-only">(new tab)</span></a></li>)}</ul>
    </Disclosure>
  </section>;
}

export function SimulatedInterrupt({ run }: { run: InferenceRun }) {
  return <section className="simulated-interrupt">
    <p className="metadata">Invented interrupt · clinical rules remain disabled</p>
    <h1>A simulated urgent cue</h1>
    <p className="lede">The demonstration pauses before stage scoring and the weekly plan.</p>
    {run.alerts.map(alert => <Message key={alert.id}>{inputText(alert.evidence_json.message)}</Message>)}
    <p>This tests decision priority using a fixed invented cue. It does not screen your symptoms or offer personal triage.</p>
    <div className="button-row"><ButtonLink href="#/example/hero">Return to the changing-cycles example</ButtonLink></div>
    <BriefCard run={run} />
  </section>;
}

export function PromptCard({ id }: { id: string }) {
  const [prompt, setPrompt] = useState<LoggingPrompt | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    api.nextPrompt(id, abort.signal).then(value => { if (!abort.signal.aborted) setPrompt(value); })
      .catch(error => { if (!abort.signal.aborted) setError(errorText(error)); });
    return () => abort.abort();
  }, [id]);
  if (!prompt) return error ? <Message>Optional prompt unavailable. {error}</Message> : null;
  return <aside className="logging-prompt" aria-label="Optional logging prompt">
    <h2>{prompt.title}</h2><p>{prompt.reason}</p>
    <div className="button-row"><ButtonLink href={prompt.href}>Open {prompt.kind === "period" ? "period logging" : prompt.kind === "weekly" ? "weekly check-in" : "monthly review"}</ButtonLink>
      <Button variant="quiet" disabled={working} onClick={async () => {
        setWorking(true); setError("");
        try { await api.dismissPrompt(id, prompt); setPrompt(null); }
        catch (error) { setError(errorText(error)); } finally { setWorking(false); }
      }}>Dismiss this prompt</Button></div>
    {error && <Message kind="error">{error}</Message>}
  </aside>;
}
