import { useEffect, useId, useState } from "react";
import { api, ApiError } from "../api/client";
import { dateLabel, errorText } from "../display";
import type { InferenceRun, KnowledgeBaseEntry, Myth, ReadingContext } from "../api/types";
import { Button, ButtonLink, Disclosure, Message, StageChip } from "../components/common";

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

function PlanItem({ item, showMyths = true }: { item: KnowledgeBaseEntry; showMyths?: boolean }) {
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
      {item.matched_because && <p><strong>Seen</strong> · {item.matched_because}</p>}
      {!!item.observation_groups?.length && <dl className="observation-groups">
        {item.observation_groups.map(group => <div key={group.label}>
          <dt>{group.label}</dt>
          <dd>{group.dates.length} {group.dates.length === 1 ? "day" : "days"} · {group.dates.slice(-4).map(day => dateLabel(day, true)).join(", ")}
            {group.dates.length > 4 && " · Most recent four shown"}</dd>
        </div>)}
      </dl>}
      {!item.observation_groups?.length && !!item.observation_days?.length && <p className="metadata">
        {item.observation_days.length} recorded {item.observation_days.length === 1 ? "day" : "days"}
        {" · "}{item.observation_days.slice(-4).map(day => dateLabel(day, true)).join(", ")}
      </p>}
      {item.timing_note && <p>{item.timing_note}</p>}
      {item.observation_note && <p>{item.observation_note}</p>}
      {item.history_note && <p>{item.history_note}</p>}
      {item.evidence ? <div className="evidence-detail">
        <h4>Because</h4>
        <p>{item.evidence.finding}</p>
        <h4>Limits of the evidence</h4>
        <p>{item.evidence.limitation}</p>
        <p className="metadata">{item.evidence.kind} · {item.evidence.section}</p>
      </div> : <p><strong>Because</strong> · {item.rationale}</p>}
      {item.cautions.map(caution => <p key={caution}>{caution}</p>)}
      {item.checked_at && <p className="metadata">Source checked {dateLabel(item.checked_at)}</p>}
      <a href={item.source_citation} target="_blank" rel="noopener noreferrer" className="text-link">{item.evidence?.title ?? "Read the source on " + domain}</a>
      {item.additional_source && <a href={item.additional_source} className="text-link" target="_blank" rel="noopener noreferrer">
        Additional source · {new URL(item.additional_source).hostname}
      </a>}
      {showMyths && (item.myths ?? []).map(myth => <MythCard myth={myth} key={myth.url} />)}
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

const readingTabs = [
  ["food", "Food"], ["movement", "Movement"], ["watch", "What to watch"], ["myths", "Myths"],
] as const;

export function ReadingLibrary({ id }: { id: string }) {
  const tabId = useId();
  const [active, setActive] = useState(0);
  const [context, setContext] = useState<ReadingContext>();
  const [legacy, setLegacy] = useState(false);
  const [pause, setPause] = useState(false);
  const [items, setItems] = useState<KnowledgeBaseEntry[]>();
  const [error, setError] = useState("");
  const [contextError, setContextError] = useState("");
  const [savingContext, setSavingContext] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.readingContext(id, controller.signal).then(data => {
      if (!controller.signal.aborted) setContext(data);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 404 && reason.detail === "Not Found") {
        setLegacy(true);
        setContext({ diet: null, answered: false });
      } else {
        setContextError("Food preferences are unavailable. You can still browse reading.");
      }
    });
    return () => controller.abort();
  }, [id]);

  const diet = context?.diet ?? "";
  useEffect(() => {
    const controller = new AbortController();
    api.reading(id, diet, pause, controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorText(reason));
    });
    return () => controller.abort();
  }, [id, diet, pause]);

  async function saveDiet(diet: ReadingContext["diet"]) {
    setContextError("");
    setSavingContext(true);
    try {
      const saved = legacy ? { diet, answered: true } : await api.saveReadingContext(id, diet);
      if (saved.diet !== context?.diet) {
        setItems(undefined);
        setError("");
      }
      setContext(saved);
    } catch {
      setContextError("Bearing couldn’t save your food preference. Try again.");
    } finally {
      setSavingContext(false);
    }
  }

  const topic = readingTabs[active][0];
  const care = items?.find(item => item.id === "care");
  const visible = items?.filter(item => item.category === topic) ?? [];
  const matched = visible.filter(item => item.matched_because);
  const general = visible.filter(item => !item.matched_because);
  const myths = new Map((items ?? []).flatMap(item => item.myths ?? []).map(myth => [myth.question, myth]));
  const askDiet = context && !context.answered && matched.length > 0;

  return <section className="weekly-reading" aria-label="Weekly suggestions">
    <h2>Suggestions for your record</h2>
    <div className="reading-tabs" role="tablist" aria-label="Reading topics">
      {readingTabs.map(([key, label], index) => <button type="button" role="tab" key={key}
        id={tabId + "-" + key} aria-controls={tabId + "-panel-" + key}
        aria-selected={active === index} tabIndex={active === index ? 0 : -1}
        onClick={() => setActive(index)}
        onKeyDown={event => {
          const last = readingTabs.length - 1;
          const next = event.key === "ArrowRight" ? (index + 1) % readingTabs.length
            : event.key === "ArrowLeft" ? (index + last) % readingTabs.length
            : event.key === "Home" ? 0 : event.key === "End" ? last : null;
          if (next === null) return;
          event.preventDefault();
          setActive(next);
          document.getElementById(tabId + "-" + readingTabs[next][0])?.focus();
        }}>{label}</button>)}
    </div>
    <Disclosure title="Reading settings">
      <label className="choice">
        <input type="checkbox" checked={pause} onChange={event => {
          setItems(undefined);
          setError("");
          setPause(event.target.checked);
        }} />
        No period for three months or more with heavy training or restricted eating
      </label>
    </Disclosure>
    {care && <div className="reading-content"><PlanItem item={care} showMyths={false} /></div>}
    {readingTabs.map(([key]) => <div key={key} id={tabId + "-panel-" + key} role="tabpanel"
      aria-labelledby={tabId + "-" + key} hidden={key !== topic} tabIndex={key === topic ? 0 : -1}
      className="reading-content">
      {key === topic && (error ? <Message kind="error">{error}</Message> : !items
        ? <p role="status">Loading reading…</p> : care ? null : topic === "myths"
        ? myths.size ? [...myths.values()].map(myth => <MythCard myth={myth} key={myth.question} />)
          : <p>No myth checks are available for this reading yet.</p>
        : <>
          {topic === "food" && <div className="reading-food">
            {context && <label className="form-field">
              {askDiet ? "What kinds of food would you like to see?" : "Food preference"}
              <select value={diet} disabled={savingContext}
                onChange={event => saveDiet((event.target.value || null) as ReadingContext["diet"])}>
                <option value="">No preference provided</option><option value="vegan">Vegan</option>
                <option value="vegetarian">Vegetarian</option><option value="omnivore">All foods</option>
              </select>
            </label>}
            {askDiet && <Button variant="quiet" disabled={savingContext} onClick={() => saveDiet(null)}>Skip</Button>}
            {legacy && <p className="metadata">Food preferences apply for this visit.</p>}
            {contextError && <Message kind="error">{contextError}</Message>}
          </div>}
          {matched.length > 0 && <>
            <h3>Based on your record</h3>
            {matched.map(item => <PlanItem item={item} key={item.id} showMyths={false} />)}
          </>}
          {general.length > 0 && (matched.length ? <Disclosure title="General reading">
            {general.map(item => <PlanItem item={item} key={item.id} showMyths={false} />)}
          </Disclosure> : <>
            <h3>General reading</h3>
            {general.slice(0, 3).map(item => <PlanItem item={item} key={item.id} showMyths={false} />)}
            {general.length > 3 && <Disclosure title="More general reading">
              {general.slice(3).map(item => <PlanItem item={item} key={item.id} showMyths={false} />)}
            </Disclosure>}
          </>)}
          {!visible.length && <p>No reading is available in this topic yet.</p>}
        </>)}
    </div>)}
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
