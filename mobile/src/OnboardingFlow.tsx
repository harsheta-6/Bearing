import { useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { Action, Field, Heading, styles } from "./Controls";
import { requireEligibleBirthDate } from "./birthDate";
import { cleanAnswers, currentSteps, onboardingAnswers, onboardingSteps, skipStep, visibleFields } from "./onboarding";
import type { Answers } from "./onboarding";
import { colors } from "./tokens";
import { useDraftField } from "./vault/drafts";

function readAnswers(raw: string) {
  try { return cleanAnswers(JSON.parse(raw)); } catch { return {}; }
}

export function OnboardingFlow({ today, busy, finish, scrollTop }: {
  today: string; busy: boolean; finish: (answers: Answers, done: () => void) => void; scrollTop: () => void;
}) {
  const [stored, setStored] = useDraftField<string>("onboarding.answers.v2", "{}");
  const [stepId, setStepId] = useDraftField<string>("onboarding.step.v2", "welcome");
  const [fromReview, setFromReview] = useDraftField<boolean>("onboarding.fromReview.v2", false);
  const [answers, setAnswers] = useState(() => readAnswers(stored));
  const [error, setError] = useState("");
  const steps = currentSteps(answers, today);
  const total = answers.dob ? steps.length : onboardingSteps.length;
  const index = Math.max(0, steps.findIndex(step => step.id === stepId));
  const step = steps[index];

  function remember(next: Answers) {
    setAnswers(next);
    const draft = cleanAnswers(next);
    try {
      requireEligibleBirthDate(String(draft.dob ?? ""), today);
      const allowed = new Set(currentSteps(draft, today).flatMap(item => visibleFields(item, draft).map(field => field.key)));
      setStored(JSON.stringify(Object.fromEntries(Object.entries(draft).filter(([key]) => allowed.has(key)))));
    } catch {
      delete draft.dob;
      setStored(JSON.stringify(draft));
    }
  }

  function update(key: string, value: string | string[]) {
    const next = { ...answers, [key]: value };
    if (value.length === 0) delete next[key];
    if (key === "units" && (answers.units === "imperial") !== (next.units === "imperial")) {
      for (const metric of ["height", "inches", "weight", "waist"]) delete next[metric];
    }
    remember(next);
    setError("");
  }

  function go(id: string) {
    setStepId(id);
    setError("");
    scrollTop();
    const destination = steps.find(item => item.id === id);
    if (destination) AccessibilityInfo.announceForAccessibility(destination.title);
  }

  function advance(skipRest = false) {
    try {
      if (step.id === "about") requireEligibleBirthDate(String(answers.dob ?? ""), today);
      if (skipRest || fromReview) {
        setFromReview(false);
        go("review");
      } else go(steps[index + 1].id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check your answers.");
    }
  }

  function complete() {
    try {
      finish(onboardingAnswers(answers, today), () => {
        setStored("{}");
        setStepId("welcome");
        setFromReview(false);
        scrollTop();
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check your answers.");
    }
  }

  return <View style={styles.panel}>
    <View accessibilityRole="progressbar" accessibilityLabel="Onboarding progress"
      accessibilityValue={{ min: 0, max: total, now: index + 1 }} style={progress.track}>
      <View style={[progress.fill, { width: `${(index + 1) * 100 / total}%` }]} />
    </View>
    <Text style={styles.muted}>Step {index + 1} of {total}</Text>
    <Heading>{step.title}</Heading>
    <Text style={styles.body}>{step.why}</Text>
    {step.id === "welcome" && <Text style={styles.body}>Bearing keeps your period and symptom records on this device and offers source-linked education. It is not a medical device. Use fictional records for this evaluation.</Text>}
    {step.id === "about" && <Text style={styles.muted}>Only your birth month and year are required. You can leave the day blank. Bearing’s interface is currently in English. Changing units clears any draft measurements.</Text>}
    {step.id === "periods" && answers.periods !== "not_started" && <Text style={styles.muted}>Entering a last period start saves it in History when you finish.</Text>}
    {visibleFields(step, answers).map(field => {
      const value = answers[field.key];
      if (field.choices) return <View key={field.key} style={styles.panel}>
        <Text style={styles.body}>{field.label}</Text>
        <View style={styles.row}>{field.choices.map(([key, label]) => {
          const selected = Array.isArray(value) ? value.includes(key) : value === key;
          return <Action key={key} label={label} selected={selected} disabled={busy} run={() => {
            const group = Array.isArray(value) ? value : [];
            update(field.key, field.multiple ? selected ? group.filter(item => item !== key) : [...group, key] : selected ? "" : key);
          }} />;
        })}</View>
      </View>;
      const imperial = answers.units === "imperial";
      const unit = field.key === "height" ? imperial ? "feet" : "cm" : field.key === "weight" ? imperial ? "lb" : "kg" :
        field.key === "waist" ? imperial ? "in" : "cm" : "";
      return <Field key={field.key} label={unit ? `${field.label} · ${unit}` : field.label}
        value={typeof value === "string" ? value : ""} onChangeText={text => update(field.key, text)}
        editable={!busy} maxLength={field.maxLength ?? 12} keyboardType={field.numeric ? "decimal-pad" : "default"} />;
    })}
    {step.id === "review" && steps.filter(item => item.fields.length).map(item => {
      const fields = visibleFields(item, answers).flatMap(field => {
        const value = answers[field.key];
        if (!value?.length) return [];
        const labels = (Array.isArray(value) ? value : [value]).map(key => field.choices?.find(choice => choice[0] === key)?.[1] ?? key);
        return [`${field.label} · ${labels.join(", ")}`];
      });
      return <View key={item.id} style={styles.card}>
        <Text style={styles.body} accessibilityRole="header">{item.title}</Text>
        {fields.length ? fields.map(text => <Text style={styles.muted} key={text}>{text}</Text>) : <Text style={styles.muted}>Not provided</Text>}
        <Action label={`Edit ${item.title.toLowerCase()}`} selected={false} disabled={busy}
          run={() => { setFromReview(true); go(item.id); }} />
      </View>;
    })}
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
    <View style={styles.row}>
      {step.id === "review" ? <Action label="Create profile" disabled={busy} run={complete} />
        : <Action label={step.id === "welcome" ? "I agree, continue" : fromReview ? "Return to review" : "Continue"}
          disabled={busy} run={() => advance()} />}
      {index > 0 && <Action label="Back" selected={false} disabled={busy}
        run={() => { setFromReview(false); go(fromReview ? "review" : steps[index - 1].id); }} />}
      {index > 1 && step.id !== "review" && <Action label="Skip" selected={false} disabled={busy}
        run={() => { remember(skipStep(answers, step.id)); advance(); }} />}
      {step.id !== "welcome" && step.id !== "review" && !fromReview &&
        <Action label="Skip the rest" selected={false} disabled={busy} run={() => advance(true)} />}
    </View>
  </View>;
}

const progress = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: colors.fog },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.ink },
});
