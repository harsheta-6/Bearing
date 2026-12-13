import { exampleIntervals } from "../cycleStrip";
import { CycleStrip } from "../components/CycleStrip";
import type { ReactNode } from "react";
import type { InferenceOutput, InferenceRun, Profile } from "../api/types";
import { ButtonLink, Disclosure, Icon, StageShape } from "../components/common";
import { inputText, plainText, scopeMessages, stages, titleCase } from "../display";

export function Welcome({ hasProfile }: { hasProfile: boolean }) {
  return <div className="welcome">
    <div className="welcome-direct">
      <h1>Know where<br />you are.</h1>
      <p className="lede">Bring your period dates and symptom notes together. Get a clearer view of what you’ve logged and what to add next.</p>
      <div className="welcome-actions">
        <ButtonLink href="#/example/hero">Explore an invented example</ButtonLink>
        <ButtonLink variant="secondary" href={hasProfile ? "#/local" : "#/setup"}>
          {hasProfile ? "Resume my local profile" : "Create my local profile"}
        </ButtonLink>
      </div>
      <p className="metadata welcome-footnote">The example is preloaded. Your own records stay in a separate local workspace.</p>
    </div>
    <div className="welcome-graphic" aria-hidden="true">
      <svg viewBox="0 0 360 210" width="100%">
        <rect x="0" y="59" width="360" height="62" rx="6" fill="var(--color-page)" />
        {[110, 118, 124, 104, 135, 163, 145].map((height, i) =>
          <rect key={i} x={12 + i * 49} y={190 - height} width="32" height={height} rx="5"
            className={i === 6 ? "strip-dashed" : i === 5 ? "strip-outside" : "strip-logged"} />)}
      </svg>
    </div>
  </div>;
}

const confounderText: Record<string, string> = {
  hormonal_medication: "The declared hormonal medication removes cycle effects from this example’s score.",
  recent_hormonal_stop: "A recent medication change limits how much the simulation uses cycle dates.",
  medication_status_unknown: "Medication status is unknown, so cycle dates have less influence.",
  thyroid_condition: "The declared thyroid condition gives cycle dates less influence in this simulation.",
  pcos: "The simulation relies less on cycle dates because this example declares PCOS.",
};

type OverviewProps = {
  run: InferenceRun;
  profile?: Profile;
  localHref: string;
};

export function Overview({ run, profile, localHref }: OverviewProps) {
  const result = run.result.result_json;
  return <>
    {run.synthetic && <CycleStrip example intervals={exampleIntervals(run.snapshot)} age={Number(run.snapshot.features_json.age)} />}
    <div className="overview-grid">
      <aside className="overview-sidebar" aria-label="Next step">
        {run.synthetic ? <div className="next-step">
          <h2>Next step</h2>
          <p>{result.what_would_help[0] ?? "Review the declared context in this example."}</p>
          <ButtonLink variant="secondary" href={localHref}>{localHref === "#/local" ? "Open my local profile" : "Use my own data"}</ButtonLink>
        </div> : profile && <div className="next-step">
          <ButtonLink href="#/local/add/text"><Icon name="plus" /> Add period dates</ButtonLink>
          <a className="text-link standalone-link" href="#/local/timeline">View my timeline</a>
        </div>}
      </aside>
      <div className="overview-main">
        <StageField result={result} synthetic={run.synthetic} />
        <ExampleAlerts alerts={run.alerts} />
        <div className="explanations">
          <Disclosure title="Why this result?">
            {result.contributions.length ? <ul className="reason-list">
              {[...result.contributions].sort((left, right) => Math.abs(right.effect) - Math.abs(left.effect)).map((item) =>
                <li key={item.feature}><strong>{featureLabel(item.feature)}</strong><p>{item.text.replaceAll("the simulated log-odds", "the example’s score")}</p></li>,
              )}
            </ul> : <p>{result.status === "estimated" ? "In this example the adolescent stage comes from the declared age range." : resultSummary(result, run.synthetic)}</p>}
          </Disclosure>
          <Disclosure title="Other explanations">
            {run.synthetic && result.confounders_applied.length > 0 && <ul className="reason-list">
              {result.confounders_applied.map((item) => <li key={item}>{confounderText[item] ?? titleCase(item)}</li>)}
            </ul>}
            <ul className="reason-list">
              {result.limitations.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </Disclosure>
          {run.synthetic && result.what_would_help.length > 0 && <Disclosure title="What would help?">
            <ul className="reason-list">{result.what_would_help.map((item) => <li key={item}>{item}</li>)}</ul>
          </Disclosure>}
        </div>
        {run.synthetic && run.plan.length > 0 && <div className="plan-callout">
          <div><h2>This week</h2><p>Three food ideas, two ways to move and one thing to watch.</p></div>
          <ButtonLink href={`#/example/${run.scenario}/plan?checkpoint=${run.checkpoint ?? "full"}`}>See the example plan</ButtonLink>
        </div>}
        {!run.synthetic && <div className="local-plan-note">
          <h2>This week</h2>
          <p>Personal plans and clinical alerts are disabled pending review. Browse the educational library below.</p>
        </div>}
      </div>
    </div>
  </>;
}

export function StageField({ result, synthetic }: { result: InferenceOutput; synthetic: boolean }) {
  const stage = result.top_stage;
  const heading = stage ? stages[stage] : "No stage estimate";
  return <section className={`stage-field${stage ? ` field--${stage}` : " field--neutral"}`} aria-label={heading}>
    <div className="stage-copy">
      <p className="stage-overline">{synthetic ? "Stage in this example" : "Your stage assessment"}</p>
      <h2>{stage && <StageShape stage={stage} />}{heading}</h2>
      <p className="stage-caption">{stage
        ? result.confidence === "low" ? "This invented estimate is especially uncertain." : "An illustrative estimate awaiting clinical review."
        : resultSummary(result, synthetic)}</p>
    </div>
  </section>;
}

function resultSummary(result: InferenceOutput, synthetic: boolean) {
  if (result.status === "urgent_interrupt") return "A simulated urgent cue pauses this example before a stage can be estimated.";
  if (result.status === "out_of_scope") return "The declared context is outside the scope of this stage model.";
  if (result.gate_reason === "declared_status_unknown") return "This example needs a clearer declaration before showing a stage.";
  return synthetic ? "The available observations don’t support an example estimate." : "A reviewed model is pending. You can still build your timeline and see what you’ve logged.";
}

function featureLabel(value: string) {
  if (value === "vasomotor_signal") return "Hot flashes and night sweats";
  if (value === "sleep_disruption_signal") return "Interrupted sleep";
  return titleCase(value);
}

export function ExampleAlerts({ alerts }: { alerts: InferenceRun["alerts"] }) {
  if (!alerts.length) return null;
  const alertName = {
    seek_care_now: "Simulated urgent cue",
    see_doctor_soon: "Simulated prompt for review",
    mention_at_checkup: "Simulated checkup note",
    none: "Simulated alert",
  };
  return <section className="example-alerts" aria-label="Example alerts">
    {alerts.map((alert) => {
      const source = inputText(alert.evidence_json.source_citation);
      return <div className="example-alert" key={alert.id}>
        <Icon name="info" />
        <div><strong>{alertName[alert.level]}</strong><p>{inputText(alert.evidence_json.message)}</p>
          {source && <a href={source} target="_blank" rel="noopener noreferrer" className="text-link">Read the source <span className="sr-only">(new tab)</span></a>}
        </div>
      </div>;
    })}
  </section>;
}

export function ScopeNotice({ profile, children }: { profile: Profile; children?: ReactNode }) {
  return <section className="scope-notice">
    <h1>Bearing doesn’t cover this life stage yet.</h1>
    <ul className="reason-list">
      {profile.scope_reasons.map((reason) => <li key={reason}>{scopeMessages[reason] ?? titleCase(plainText(reason))}</li>)}
    </ul>
    <p>You can view the details you shared or explore an invented example separately.</p>
    {children}
  </section>;
}
