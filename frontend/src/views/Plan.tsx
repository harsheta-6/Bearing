import type { InferenceRun, KnowledgeBaseEntry } from "../api/types";
import { ButtonLink, Disclosure, Icon, StageChip } from "../components/common";

const categoryLabels: Record<KnowledgeBaseEntry["category"], string> = {
  food: "Food",
  movement: "Movement",
  watch: "What to watch",
};

const evidenceLabels: Record<KnowledgeBaseEntry["evidence_level"], string> = {
  guideline_backed: "Guideline-backed",
  emerging_evidence: "Emerging evidence",
  general_wellness: "General wellness",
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
    <ButtonLink variant="secondary" href={`#/example/${run.scenario}?checkpoint=${run.checkpoint ?? "full"}`}>Back to the example result</ButtonLink>
  </section>;
}

function PlanItem({ item }: { item: KnowledgeBaseEntry }) {
  const domain = new URL(item.source_citation).hostname.replace(/^www\./, "");
  return <article className="plan-item">
    <div className="plan-item-title">
      <h3>{item.title}</h3>
      <span className={`evidence-chip evidence-chip--${item.evidence_level}`}>
        {item.evidence_level === "guideline_backed" && <Icon name="check" />}{evidenceLabels[item.evidence_level]}
      </span>
    </div>
    <p>{item.body}</p>
    <Disclosure title="Why this?">
      <p>{item.rationale}</p>
      {item.cautions.length > 0 && <ul className="reason-list">{item.cautions.map((item) => <li key={item}>{item}</li>)}</ul>}
      <p className="metadata">Content review pending.</p>
      <a href={item.source_citation} target="_blank" rel="noopener noreferrer" className="text-link">
        Read the source on {domain} <span className="sr-only">(new tab)</span>
      </a>
    </Disclosure>
  </article>;
}
