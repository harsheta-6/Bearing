import { requireEligibleBirthDate } from "./birthDate.ts";

type Choice = readonly [string, string];
type Field = { key: string; label: string; choices?: readonly Choice[]; multiple?: boolean; numeric?: boolean; maxLength?: number };
type Step = { id: string; title: string; why: string; fields: readonly Field[]; adult?: boolean };
const choices = (...values: string[]): Choice[] => values.map(value => [value.toLowerCase().replaceAll(" ", "_"), value]);

export const onboardingSteps: readonly Step[] = [
  { id: "welcome", title: "Welcome to Bearing", why: "Know where your records go before you start.", fields: [] },
  { id: "about", title: "About you", why: "Your birth date helps Bearing choose age-appropriate education.", fields: [
    { key: "dob", label: "Birth date (required) · YYYY-MM or YYYY-MM-DD", maxLength: 10 },
    { key: "name", label: "Nickname", maxLength: 60 }, { key: "language", label: "Preferred language", maxLength: 40 },
    { key: "units", label: "Measurement units", choices: choices("Metric", "Imperial") },
  ] },
  { id: "periods", title: "Periods", why: "Tell Bearing what you already know about your periods.", fields: [
    { key: "periods", label: "Have your periods started?", choices: [["started", "Yes"], ["not_started", "Not yet"], ["stopped", "They’ve stopped"], ["unsure", "Not sure"]] },
    { key: "firstPeriodAge", label: "Age at first period", numeric: true },
    { key: "lastStart", label: "Last period start · YYYY-MM-DD", maxLength: 10 },
    { key: "cycleDays", label: "Usual cycle length in days", numeric: true },
    { key: "regularity", label: "Usual timing", choices: [["regular", "Fairly regular"], ["irregular", "It varies"], ["unsure", "Not sure"]] },
    { key: "periodDays", label: "Usual period length in days", numeric: true },
    { key: "flow", label: "Usual flow", choices: choices("Light", "Medium", "Heavy", "Varies") },
  ] },
  { id: "hormones", title: "Hormones", why: "Pregnancy, feeding, and hormones can change which reading applies.", fields: [
    { key: "contraception", label: "Contraception", choices: [["hormonal", "Hormonal method"], ["copper_iud", "Copper IUD"], ["none", "Neither"]] },
    { key: "hormoneTherapy", label: "Hormone therapy", choices: choices("Yes", "No", "Not sure") },
    { key: "pregnancy", label: "Pregnancy, postpartum, or breastfeeding", choices: [["pregnant", "Pregnant"], ["postpartum", "Postpartum"], ["breastfeeding", "Breastfeeding"], ["neither", "None apply"]] },
  ], adult: true },
  { id: "health", title: "Health context", why: "A declared diagnosis can help Bearing find relevant education.", adult: true, fields: [
    { key: "conditions", label: "Conditions you’ve been diagnosed with", multiple: true, choices: choices("PCOS", "Endometriosis", "Thyroid condition", "Anaemia", "Diabetes", "Migraine", "Anxiety or depression", "Other") },
    { key: "eatingHistory", label: "Would you like to record a private history of eating disorder or restrictive eating?", choices: [["declared", "Record history"]] },
    { key: "restriction", label: "Would you like to hide body measurements for eating or weight-related support?", choices: [["yes", "Hide measurements"]] },
  ] },
  { id: "medicines", title: "Medicines", why: "Categories record context without asking for medicine names or doses.", adult: true, fields: [
    { key: "medications", label: "Categories you use", multiple: true, choices: choices("Thyroid", "Blood thinners", "Diabetes", "Antidepressants", "Iron or vitamin D", "Other") },
  ] },
  { id: "priorities", title: "What matters to you", why: "Keep a record of which topics you want to come back to.", fields: [
    { key: "concerns", label: "Topics you care about", multiple: true, choices: choices("Pain", "Heavy bleeding", "Mood", "Sleep", "Hot flushes", "Energy", "Skin", "Other") },
  ] },
  { id: "food", title: "Food", why: "Your diet choice can filter food reading. Other answers are saved for review.", adult: true, fields: [
    { key: "diet", label: "Diet pattern", choices: [["omnivore", "All foods"], ["vegetarian", "Vegetarian"], ["vegan", "Vegan"]] },
    { key: "allergies", label: "Allergies or intolerances", maxLength: 160 }, { key: "avoidedFoods", label: "Foods you avoid", maxLength: 160 },
    { key: "cookTime", label: "Usual time for cooking", choices: choices("Under 15 minutes", "15–30 minutes", "Over 30 minutes") },
    { key: "budget", label: "Food budget preference", choices: choices("Keep costs low", "Flexible") },
  ] },
  { id: "movement", title: "Movement and sleep", why: "Record your routine and any limits you want to remember.", fields: [
    { key: "activity", label: "Current activity level", choices: choices("Mostly resting", "Lightly active", "Regularly active") },
    { key: "limits", label: "Injuries or movement limits", maxLength: 160 }, { key: "equipment", label: "Equipment or space available", maxLength: 160 },
    { key: "sleepPattern", label: "Typical sleep pattern", choices: choices("Fairly regular", "Often varies", "Shift work") },
  ] },
  { id: "body", title: "Body measurements", why: "You can record measurements if they are useful to you.", adult: true, fields: [
    { key: "height", label: "Height", numeric: true }, { key: "inches", label: "Additional height in inches", numeric: true },
    { key: "weight", label: "Weight", numeric: true }, { key: "waist", label: "Waist (optional)", numeric: true },
    { key: "bmiReference", label: "BMI reference", choices: [["who", "WHO adult reference"], ["asian_action_points", "Asian population action points"]] },
  ] },
  { id: "region", title: "Region and reminders", why: "Keep these preferences with your profile. Bearing doesn’t send reminders yet.", fields: [
    { key: "region", label: "Country or region", maxLength: 60 },
    { key: "reminders", label: "Reminder preference", choices: choices("Daily check-in", "Weekly review", "None") },
  ] },
  { id: "review", title: "Review your profile", why: "Check your answers or go back to edit them before saving.", fields: [] },
];

export type Answers = Record<string, string | string[]>;
export const bodyAllowed = (answers: Answers) => answers.restriction !== "yes" && answers.eatingHistory !== "declared" && answers.periods !== "not_started" &&
  !["pregnant", "postpartum", "breastfeeding"].includes(String(answers.pregnancy));

export function currentSteps(answers: Answers, today: string) {
  let adult = false;
  try { adult = requireEligibleBirthDate(String(answers.dob ?? ""), today) >= 216; } catch { adult = false; }
  return onboardingSteps.filter(step => (!step.adult || adult) && (step.id !== "body" || bodyAllowed(answers)));
}

export function visibleFields(step: Step, answers: Answers) {
  return step.fields.filter(field => !(step.id === "periods" && field.key !== "periods" && answers.periods === "not_started") &&
    !(field.key === "inches" && answers.units !== "imperial"));
}

export function cleanAnswers(input: unknown): Answers {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const raw = input as Answers;
  const answers: Answers = {};
  for (const field of onboardingSteps.flatMap(step => step.fields)) {
    const value = raw[field.key];
    if (field.multiple && Array.isArray(value)) {
      const matches = field.choices?.filter(([key]) => value.includes(key)).map(([key]) => key) ?? [];
      if (matches.length) answers[field.key] = matches;
    } else if (typeof value === "string" && value.trim() && (!field.choices || field.choices.some(([key]) => key === value))) {
      answers[field.key] = field.choices ? value : value.trim().slice(0, field.maxLength ?? 12);
    }
  }
  return answers;
}

export function onboardingAnswers(input: Answers, today: string) {
  const answers = cleanAnswers(input);
  const age = requireEligibleBirthDate(String(answers.dob ?? ""), today);
  const allowed = new Set(currentSteps(answers, today).flatMap(step => visibleFields(step, answers).map(field => field.key)));
  const result = Object.fromEntries(Object.entries(answers).filter(([key]) => allowed.has(key))) as Answers;
  for (const [key, max, label] of [["firstPeriodAge", Math.floor(age / 12), "age at first period"],
    ["cycleDays", 999, "usual cycle length"], ["periodDays", 999, "usual period length"]] as const) {
    const value = result[key];
    if (value && (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > max)) {
      throw new Error(`Check the ${label} under Periods.`);
    }
  }
  return result;
}

export function skipStep(answers: Answers, stepId: string) {
  const keys = new Set(onboardingSteps.find(step => step.id === stepId)?.fields.map(field => field.key));
  return Object.fromEntries(Object.entries(answers).filter(([key]) => !keys.has(key)));
}
