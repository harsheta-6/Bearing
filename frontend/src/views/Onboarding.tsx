import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api/client";
import type { OnboardingRequest, Profile } from "../api/types";
import { Button, ButtonLink, Dial, Message } from "../components/common";
import { errorText, todayIso } from "../display";

type Medication = NonNullable<OnboardingRequest["medication_context"]>[number];
type Surgery = NonNullable<OnboardingRequest["surgery_context"]>[number];
type Condition = NonNullable<OnboardingRequest["condition_context"]>[number];
type Draft = Omit<OnboardingRequest, "period_status" | "pregnancy_status" | "consent_version"> & {
  period_status: OnboardingRequest["period_status"] | "";
  pregnancy_status: OnboardingRequest["pregnancy_status"] | "";
  medication_context: Medication[];
  surgery_context: Surgery[];
  condition_context: Condition[];
};

const initial: Draft = {
  consent: false, nickname: "", dob: "", period_status: "", pregnancy_status: "",
  medication_context: [], surgery_context: [], condition_context: [], last_period_start: "",
};

const steps = [
  { id: "consent", title: "Make it yours.", why: "Use invented details for this demo. Bearing saves records on this computer without a password or encryption. This browser remembers your profile ID." },
  { id: "nickname", title: "What should we call you?", why: "A nickname is enough to identify your local profile." },
  { id: "dob", title: "When were you born?", why: "Your birth date helps Bearing use the right age safeguards." },
  { id: "period_status", title: "What best describes your periods?", why: "The status you share helps Bearing check whether this cycle workflow fits." },
  { id: "pregnancy_status", title: "What fits your situation today?", why: "This answer comes from you. Bearing uses the status you declare to check which workflows fit." },
  { id: "medication_context", title: "Any hormones or contraception to note?", why: "These details help explain which cycle observations may be harder to interpret." },
  { id: "surgery_context", title: "Any relevant surgery to share?", why: "These details can affect whether the cycle workflow fits. Share what you’re comfortable with." },
  { id: "condition_context", title: "Any diagnosed conditions to share?", why: "These optional details provide context for the dates and symptoms you record." },
  { id: "last_period_start", title: "When did your last period start?", why: "An exact date gives your timeline a starting point. You can add an approximate date later." },
] as const;

const periods: [OnboardingRequest["period_status"], string][] = [
  ["menstruating", "I have periods"], ["not_started", "My periods haven’t started"],
  ["stopped_12_months", "My periods stopped at least 12 months ago"], ["unknown", "I’m unsure or prefer not to say"],
];
const pregnancy: [OnboardingRequest["pregnancy_status"], string][] = [
  ["not_pregnant", "None of these apply"], ["pregnant", "Pregnant"], ["breastfeeding", "Breastfeeding"],
  ["postpartum", "Postpartum"], ["unknown", "I’m unsure or prefer not to say"],
];
const medications: [Medication, string][] = [
  ["hormonal_contraception", "Hormonal contraception"], ["hormone_therapy", "Hormone therapy"],
  ["copper_iud", "Copper IUD"], ["recent_hormonal_stop", "Recently stopped hormonal medication"],
  ["none", "None of these apply"], ["unknown", "I’m unsure or prefer not to say"],
];
const surgeries: [Surgery, string][] = [
  ["hysterectomy", "Hysterectomy"], ["oophorectomy", "Surgery to remove an ovary or ovaries"],
];
const conditions: [Condition, string][] = [["pcos", "PCOS"], ["thyroid_condition", "Thyroid condition"]];

export function Onboarding({ onComplete }: { onComplete: (profile: Profile) => void }) {
  const [draft, setDraft] = useState(initial);
  const [stepIndex, setStepIndex] = useState(0);
  const [underage, setUnderage] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const canAddDate = !["not_started", "stopped_12_months"].includes(draft.period_status)
    && !["pregnant", "breastfeeding", "postpartum"].includes(draft.pregnancy_status)
    && !draft.surgery_context.length;
  const stepList = canAddDate ? steps : steps.slice(0, -1);
  const current = stepList[stepIndex];
  const finalStep = stepIndex === stepList.length - 1;
  const today = todayIso();
  const isTeen = Boolean(draft.dob) && exactAge(draft.dob, today) >= 13 && exactAge(draft.dob, today) < 18;
  const stepTitle = isTeen && current.id === "medication_context" ? "Any hormonal medication to note?" : current.title;

  useEffect(() => {
    heading.current?.focus();
  }, [stepIndex, underage]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    if (current.id === "nickname" && !draft.nickname.trim()) {
      setError("Enter a nickname to continue.");
      return;
    }
    if (current.id === "dob" && exactAge(draft.dob, today) < 13) {
      setUnderage(true);
      return;
    }
    if (!finalStep) {
      setStepIndex((previous) => previous + 1);
      return;
    }
    if (!draft.period_status || !draft.pregnancy_status) {
      setError("Choose a period and pregnancy status to continue. You can choose unsure.");
      return;
    }
    setSaving(true);
    try {
      const profile = await api.onboard({
        ...draft, nickname: draft.nickname.trim(), consent_version: "bearing-local-v1",
        medication_context: draft.medication_context.length ? draft.medication_context : ["unknown"],
        last_period_start: canAddDate && draft.last_period_start ? draft.last_period_start : null,
        period_status: draft.period_status, pregnancy_status: draft.pregnancy_status,
      });
      if (profile.user) onComplete(profile);
      else setUnderage(true);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  if (underage) return <section className="wizard scope-notice">
    <Dial confidence={null} />
    <h1 ref={heading} tabIndex={-1}>Bearing supports ages 13 and up.</h1>
    <p>Your local profile hasn’t been saved. You can go back if you entered a different birth date than you meant to.</p>
    <div className="button-row">
      <Button onClick={() => { setStepIndex(2); setUnderage(false); }}>Back to birth date</Button>
      <ButtonLink variant="secondary" href="#/">Back to welcome</ButtonLink>
    </div>
  </section>;

  return <section className="wizard">
    <p className="metadata progress-label">Step {stepIndex + 1} of {stepList.length}</p>
    <div className="progress-bar" aria-hidden="true"><span style={{ width: `${(stepIndex + 1) / stepList.length * 100}%` }} /></div>
    <h1 ref={heading} tabIndex={-1}>{stepTitle}</h1>
    <p className="lede wizard-why">{current.why}</p>
    {current.id === "consent" && <p>You can export or delete your records in Profile. Clearing browser data removes the link to your record, but leaves the database intact.</p>}
    {draft.dob && exactAge(draft.dob, today) >= 13 && exactAge(draft.dob, today) < 18 && <p className="trusted-adult">If you feel comfortable, ask a trusted adult to help you talk through changes. You can choose what to share.</p>}
    <form key={current.id} onSubmit={submit} className="stack-form" aria-label={stepTitle}>
      {current.id === "consent" && <label className="choice">
        <input type="checkbox" required checked={draft.consent} onChange={(event) => set("consent", event.target.checked)} />
        <span>I agree to save a local profile and the observations I choose to add.</span>
      </label>}
      {current.id === "nickname" && <label className="form-field">Nickname
        <input type="text" value={draft.nickname} required maxLength={60} autoComplete="off"
          onChange={(event) => set("nickname", event.target.value)} />
      </label>}
      {current.id === "dob" && <label className="form-field">Date of birth
        <input type="date" value={draft.dob} required max={today} onInput={(event) => set("dob", event.currentTarget.value)} />
      </label>}
      {current.id === "period_status" && <fieldset>
        <legend className="sr-only">Period status</legend>
        {periods.map(([value, label]) => <label className="choice" key={value}>
          <input type="radio" name="period-status" value={value} required checked={draft.period_status === value}
            onChange={() => set("period_status", value)} />{label}
        </label>)}
      </fieldset>}
      {current.id === "pregnancy_status" && <fieldset>
        <legend className="sr-only">Pregnancy and postpartum context</legend>
        {pregnancy.map(([value, label]) => <label className="choice" key={value}>
          <input type="radio" name="pregnancy-status" value={value} required checked={draft.pregnancy_status === value}
            onChange={() => set("pregnancy_status", value)} />{label}
        </label>)}
      </fieldset>}
      {current.id === "medication_context" && <Choices legend="Medication and contraception" options={medications}
        selected={draft.medication_context} onToggle={(value) => {
          const previous = draft.medication_context;
          if (previous.includes(value)) set("medication_context", previous.filter((entry) => entry !== value));
          else if (value === "none" || value === "unknown") set("medication_context", [value]);
          else set("medication_context", [...previous.filter((entry) => entry !== "none" && entry !== "unknown"), value]);
        }} />}
      {current.id === "surgery_context" && <Choices legend="Surgical history" options={surgeries}
        selected={draft.surgery_context} onToggle={(value) => set("surgery_context", toggle(draft.surgery_context, value))} />}
      {current.id === "condition_context" && <Choices legend="Diagnosed conditions" options={conditions}
        selected={draft.condition_context} onToggle={(value) => set("condition_context", toggle(draft.condition_context, value))} />}
      {current.id === "last_period_start" && <label className="form-field">Last period start <span className="metadata">(optional)</span>
        <input type="date" min={draft.dob} max={today} value={draft.last_period_start ?? ""}
          onInput={(event) => set("last_period_start", event.currentTarget.value)} />
      </label>}
      {error && <Message kind="error">{error}</Message>}
      <div className="button-row wizard-actions">
        <Button type="submit" disabled={saving}>{saving ? "Saving profile…" : finalStep ? "Save my profile" : "Continue"}</Button>
        {stepIndex > 0 ? <Button variant="quiet" disabled={saving} onClick={() => { setError(""); setStepIndex((previous) => previous - 1); }}>
          Back
        </Button> : <ButtonLink variant="quiet" href="#/">Back to welcome</ButtonLink>}
      </div>
    </form>
  </section>;
}

function Choices<T extends string>({ legend, options, selected, onToggle }: {
  legend: string; options: [T, string][]; selected: T[]; onToggle: (value: T) => void;
}) {
  return <fieldset><legend className="sr-only">{legend}</legend>
    {options.map(([value, label]) => <label className="choice" key={value}>
      <input type="checkbox" checked={selected.includes(value)} onChange={() => onToggle(value)} />{label}
    </label>)}
  </fieldset>;
}

function toggle<T>(values: T[], item: T) {
  return values.includes(item) ? values.filter((value) => value !== item) : [...values, item];
}

function exactAge(dob: string, today: string) {
  return Number(today.slice(0, 4)) - Number(dob.slice(0, 4))
    - Number(today.slice(5) < dob.slice(5));
}
