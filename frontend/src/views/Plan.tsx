import { useEffect, useState } from "react";
import { api } from "../api/client";
import { dateLabel, errorText } from "../display";
import type { InferenceRun, KnowledgeBaseEntry, Myth } from "../api/types";
import { ButtonLink, Disclosure, Message, StageChip } from "../components/common";

const categoryLabels: Record<KnowledgeBaseEntry["category"], string> = {
  food: "Food",
  movement: "Movement",
  watch: "What to watch",
};

const evidenceLabels: Record<KnowledgeBaseEntry["evidence_level"], string> = {
  guideline_backed: "Strong",
  emerging_evidence: "Some evidence",
  general_wellness: "Common advice",
};

export function WeeklyPlan({ run }: { run: InferenceRun }) {
  const stage = run.result.result_json.top_stage;
  const categories = ["food", "movement", "watch"] as const;
  return <section className="plan-page">
    <div className="plan-intro">
      <div><h1>This week</h1><p className="lede">Ideas for this invented profile only. Clinical review is pending. Open an idea to see the reason and source.</p></div>
      {stage && <StageChip stage={stage} />}
    </div>
    {run.plan.length ? <div className="plan-groups">
      {categories.map((category) => {
        const items = run.plan.filter((item) => item.category === category);
        return items.length > 0 && <section className="plan-group" key={category} aria-label={categoryLabels[category]}>
          <h2>{categoryLabels[category]}</h2>
          <div>{items.map((item) => <PlanItem item={item} key={item.id} />)}</div>
        </section>;
      })}
    </div> : <div className="empty-panel"><h2>This example has no plan</h2>
      <p>Return to the result to see why it pauses here, or choose another example.</p>
    </div>}
    {run.plan.length > 0 && <MythChecks items={run.plan} />}
    <ButtonLink variant="secondary" href={`#/example/${run.scenario}?checkpoint=${run.checkpoint ?? "full"}`}>Back to the example result</ButtonLink>
  </section>;
}

function PlanItem({ item }: { item: KnowledgeBaseEntry }) {
  const domain = new URL(item.source_citation).hostname.replace(/^www\./, "");
  return <article className="plan-item">
    <div className="plan-item-title">
      <h3>{item.title}</h3>
      <span className={`evidence-chip evidence-chip--${item.evidence_level}`}>
        {evidenceLabels[item.evidence_level]}
      </span>
    </div>
    <p>{item.body}</p>
    <p className="metadata">
      <a className="text-link" href={item.source_citation} target="_blank" rel="noopener noreferrer">Source · {domain}</a>
      {" · "}{item.source_status === "clinician_approved" && item.reviewer && item.reviewed_at
        ? `Reviewed by ${item.reviewer} on ${dateLabel(item.reviewed_at)}` : "Awaiting clinical review"}
    </p>
    <Disclosure title="Why this?">
      <p>{item.rationale}</p>
      {item.cautions.map(caution => <p key={caution}>{caution}</p>)}
      {item.checked_at && <p className="metadata">Source checked {dateLabel(item.checked_at)}</p>}
      <a href={item.source_citation} target="_blank" rel="noopener noreferrer" className="text-link">Read the source on {domain}</a>
      {item.additional_source && <a href={item.additional_source} className="text-link" target="_blank" rel="noopener noreferrer">
        Additional source · {new URL(item.additional_source).hostname}
      </a>}
      {(item.myths ?? []).map(myth => <MythCard myth={myth} key={myth.url} />)}
    </Disclosure>
  </article>;
}

function MythCard({ myth }: { myth: Myth }) {
  return <Disclosure title={myth.question}>
    <p>{myth.answer}</p>
    <p className="metadata">{myth.strength} · Awaiting clinical review · Source checked {dateLabel(myth.checked_at)}</p>
    {[myth.url, myth.additional].map(url => url && <a key={url} href={url} className="text-link"
      target="_blank" rel="noopener noreferrer">Read {new URL(url).hostname} ↗</a>)}
  </Disclosure>;
}

function MythChecks({ items }: { items: KnowledgeBaseEntry[] }) {
  const myths = new Map(items.flatMap(item => item.myths ?? []).map(m => [m.url, m]));
  return myths.size ? <section className="myth-checks"><h2>Myth checks</h2>
    {[...myths.values()].map(myth => <MythCard key={myth.url} myth={myth} />)}
  </section> : null;
}

export function ReadingLibrary({ id }: { id: string }) {
  const [diet, setDiet] = useState("");
  const [pause, setPause] = useState(false);
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<KnowledgeBaseEntry[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.reading(id, diet, pause, controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorText(reason));
    });
    return () => controller.abort();
  }, [id, diet, pause]);
  function refresh() {
    setItems(undefined);
    setError("");
    setFilter("");
  }
  const care = items?.some(item => item.id === "care");
  const visible = items?.filter(item => !filter || item.category === filter) ?? [];
  return <section className="reading-library" aria-label="Health library">
    <h2>Food, movement and wellbeing</h2>
    <p>Educational reading for fictional profiles. Topics reflect your age, declared context and the last 28 days of logs. No stage estimate is needed.</p>
    <label className="choice">
      <input type="checkbox" checked={pause} onChange={e => { refresh(); setPause(e.target.checked); }} />
      No period for three months or more with heavy training or restricted eating
    </label>
    {!pause && !care && <div className="form-grid">
      <label className="form-field">Food preferences
        <select value={diet} onChange={e => { refresh(); setDiet(e.target.value); }}>
          <option value="">Profile or plant-based</option><option value="vegan">Vegan</option>
          <option value="vegetarian">Vegetarian</option><option value="omnivore">All foods</option>
        </select>
      </label>
      <label className="form-field">Browse by topic
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All topics</option>
          {Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>}
    <p className="metadata">These filters reset when you leave. Strong means guideline-backed. Some evidence means research is limited. Common advice describes practical ideas with less direct evidence.</p>
    {error ? <Message kind="error">{error}</Message> : !items ? <p role="status">Loading reading…</p> : <>
      {visible.slice(0, 3).map(item => <PlanItem item={item} key={item.id} />)}
      {visible.length > 3 && <Disclosure title={`Browse ${visible.length - 3} more ideas`}>
        {visible.slice(3).map(item => <PlanItem item={item} key={item.id} />)}
      </Disclosure>}
      <MythChecks items={items} />
    </>}
  </section>;
}
