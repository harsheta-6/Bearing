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
      <div><h1>This week</h1><p className="lede">Open an idea to see why it’s here.</p></div>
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
    {run.scenario && ["adolescent", "reproductive_pcos", "hero"].includes(run.scenario) &&
      <SampleMeals key={run.scenario} scenario={run.scenario} />}
    <Disclosure title="More">
      {run.plan.length > 0 && <MythChecks items={run.plan} />}
      <ButtonLink variant="secondary" href={`#/example/${run.scenario}`}>Back to the sample</ButtonLink>
    </Disclosure>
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
      {item.matched_because && <p>{item.matched_because}</p>}
      {!!item.observation_days?.length && <p className="metadata">
        {item.observation_days.length} recorded {item.observation_days.length === 1 ? "day" : "days"}
        {" · "}{item.observation_days.slice(-4).map(day => dateLabel(day, true)).join(", ")}
      </p>}
      {item.evidence ? <div className="evidence-detail">
        <h4>What the source found</h4>
        <p>{item.evidence.finding}</p>
        <h4>Limits of the evidence</h4>
        <p>{item.evidence.limitation}</p>
        <p className="metadata">{item.evidence.kind} · {item.evidence.section}</p>
      </div> : <p>{item.rationale}</p>}
      {item.cautions.map(caution => <p key={caution}>{caution}</p>)}
      {item.checked_at && <p className="metadata">Source checked {dateLabel(item.checked_at)}</p>}
      <a href={item.source_citation} target="_blank" rel="noopener noreferrer" className="text-link">{item.evidence?.title ?? "Read the source on " + domain}</a>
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
  const matched = visible.filter(item => item.matched_because);
  const grouped = (["food", "movement", "watch"] as const).flatMap(category =>
    matched.filter(item => item.category === category)
      .sort((left, right) => Number(Boolean(right.evidence)) - Number(Boolean(left.evidence))).slice(0, category === "food" ? 3 : category === "movement" ? 2 : 1),
  );
  const starterReading = matched.length ? [] : visible.slice(0, 3);
  const featured = matched.length ? grouped : starterReading;
  const remaining = visible.filter(item => !featured.includes(item));
  return <section className="reading-library weekly-reading" aria-label="Weekly suggestions">
    <h2>Suggestions for your record</h2>
    <p>Source-linked food, movement and wellbeing ideas based on your profile and your last 28 days of logs.</p>

    <Disclosure title="Reading preferences">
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
    </Disclosure>
    {error ? <Message kind="error">{error}</Message> : !items ? <p role="status">Loading reading…</p> : <>
      {!matched.length && <p>No matching observations for this view yet. Start with general reading or record how you felt.</p>}
      {featured.map(item => <PlanItem item={item} key={item.id} />)}
      {remaining.length > 0 && <Disclosure title="Browse more ideas">
        {remaining.map(item => <PlanItem item={item} key={item.id} />)}
      </Disclosure>}
      <MythChecks items={items} />
    </>}
  </section>;
}


type Meal = { title: string; ingredients: Record<string, number> };
type MealPreview = {
  focus: string;
  reason: string;
  action: string;
  source: string;
  meals: Meal[];
  swaps: Meal[];
  movement: string[];
  movement_source: string;
};

function SampleMeals({ scenario }: { scenario: string }) {
  const [excludeSoy, setExcludeSoy] = useState(false);
  const [preview, setPreview] = useState<MealPreview>();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ scenario, exclude_soy: String(excludeSoy) });
    fetch(`/api/demo/meal-preview?${params}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Meal examples are unavailable.");
        const data: MealPreview = await response.json();
        if (!controller.signal.aborted) {
          setPreview(data);
          setMeals(data.meals);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError("Meal examples are unavailable."); });
    return () => controller.abort();
  }, [scenario, excludeSoy]);

  const shopping = new Map<string, number>();
  for (const meal of meals) {
    for (const [food, amount] of Object.entries(meal.ingredients)) {
      shopping.set(food, (shopping.get(food) ?? 0) + amount);
    }
  }
  const available = preview ? [...preview.meals, ...preview.swaps].filter(
    item => !meals.some(meal => meal.title === item.title),
  ) : [];
  return <section className="reading-library">
    <h2>Seven sample meal ideas</h2>
    <p className="metadata">Fictional example · Awaiting clinical and dietitian review</p>
    <label className="choice">
      <input type="checkbox" checked={excludeSoy} onChange={event => {
        setPreview(undefined);
        setMeals([]);
        setError("");
        setExcludeSoy(event.target.checked);
      }} /> Exclude soy ingredients
    </label>
    {error && <Message kind="error">{error}</Message>}
    {!preview && !error && <p role="status">Loading meal ideas…</p>}
    {preview && <>
      <h3>{preview.focus}</h3>
      <p>{preview.reason} {preview.action}</p>
      <a className="text-link" href={preview.source} target="_blank" rel="noopener noreferrer">Read the food guidance</a>
      <ol className="reason-list">
        {meals.map((meal, index) => <li key={index}>
          <strong>{meal.title}</strong>
          <p>{Object.entries(meal.ingredients).map(([food, amount]) => `${amount === 0.5 ? "½ cup" : `${amount} cups`} ${food}`).join(", ")}</p>
          <label className="form-field">Swap meal {index + 1}
            <select value="" onChange={event => {
              const replacement = available.find(item => item.title === event.target.value);
              if (replacement) setMeals(current => current.map((item, position) => position === index ? replacement : item));
            }}>
              <option value="">Choose a swap</option>
              {available.map(item => <option key={item.title}>{item.title}</option>)}
            </select>
          </label>
        </li>)}
      </ol>
      <Disclosure title="Shopping list">
        <p>Amounts are for prepared ingredients. Check ingredient labels for your dietary needs.</p>
        <ul>{[...shopping.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([food, amount]) =>
          <li key={food}>{food} · {amount} {amount === 1 ? "cup" : "cups"}</li>)}</ul>
      </Disclosure>
      <Disclosure title="Movement examples">
        <ul>{preview.movement.map(step => <li key={step}>{step}</li>)}</ul>
        <a className="text-link" href={preview.movement_source} target="_blank" rel="noopener noreferrer">WHO activity guidance</a>
      </Disclosure>
    </>}
  </section>;
}
