import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Action, Field, Heading, IconAction, styles } from "./Controls";
import { dateLabel } from "./saveOutcome";
import { colors } from "./tokens";
import { useDraftField } from "./vault/drafts";
import { bmiBand, bodyAccess, displayedBmi, measurement } from "./workspace";
import type { Measurement, Profile, Workspace } from "./workspace";

const references = {
  who: { label: "WHO adult reference", points: [18.5, 25, 30], url: "https://www.who.int/data/nutrition/nlis/info/malnutrition-in-women" },
  asian_action_points: { label: "Asian population action points", points: [18.5, 23, 27.5], url: "https://pubmed.ncbi.nlm.nih.gov/14726171/" },
} as const;

const number = (value: number) => String(Math.round(value * 100) / 100);
export function measurementLabel(record: Measurement, units: Profile["units"]) {
  const imperial = units === "imperial";
  const totalInches = record.heightCm ? Math.round(record.heightCm / 2.54 * 100) / 100 : 0;
  return [record.heightCm && (imperial ? `${Math.floor(totalInches / 12)} ft ${number(totalInches % 12)} in` : `${number(record.heightCm)} cm`),
    record.weightKg && (imperial ? `${number(record.weightKg / 0.45359237)} lb` : `${number(record.weightKg)} kg`),
    record.waistCm && (imperial ? `${number(record.waistCm / 2.54)} in waist` : `${number(record.waistCm)} cm waist`)].filter(Boolean).join(", ");
}

function source(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

export function Body({ workspace, today, busy, save, setReference, openReading, id }: {
  workspace: Workspace; today: string; busy: boolean;
  save: (record: Measurement, done: () => void) => void;
  setReference: (reference: keyof typeof references) => void;
  openReading: () => void; id: () => string;
}) {
  const [editing, setEditing] = useDraftField<string | null>("metrics.editing", null);
  const [date, setDate] = useDraftField<string>("metrics.date", today);
  const [height, setHeight] = useDraftField<string>("metrics.height", "");
  const [inches, setInches] = useDraftField<string>("metrics.inches", "");
  const [weight, setWeight] = useDraftField<string>("metrics.weight", "");
  const [waist, setWaist] = useDraftField<string>("metrics.waist", "");
  const [draftUnits, setDraftUnits] = useDraftField<string>("metrics.units", "");
  const [error, setError] = useState("");
  const [showLimits, setShowLimits] = useState(false);
  const { profile } = workspace;
  const access = bodyAccess(workspace, today);
  if (access !== "visible") return <View style={styles.panel}>
    <Heading>Body</Heading>
    <Text style={styles.body}>{access === "unavailable" ? "Body measurements are unavailable for this profile."
      : "Body measurements are hidden."}</Text>
    {access === "supportive" && <View style={styles.card}>
      <Text style={styles.body}>You can focus on regular meals and how you feel. If eating or body concerns are affecting you, a healthcare professional can help.</Text>
      <Action label="Eating disorder support · NHS" role="link" selected={false} run={() => source("https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/behaviours/eating-disorders/overview/")} />
    </View>}
  </View>;

  const unitSystem = draftUnits === "imperial" || !draftUnits && profile.units === "imperial" ? "imperial" : "metric";
  const imperial = unitSystem === "imperial";
  const reference = profile.bodySettings?.reference ?? "who";
  const scale = references[reference];
  const bmi = displayedBmi(workspace, today);
  const measurements = [...workspace.metrics].reverse().sort((a, b) => b.date.localeCompare(a.date));

  function fields(record?: Measurement, useImperial = imperial) {
    const totalInches = record?.heightCm ? Math.round(record.heightCm / 2.54 * 100) / 100 : 0;
    return {
      height: record?.heightCm ? useImperial ? String(Math.floor(totalInches / 12)) : String(record.heightCm) : "",
      inches: record?.heightCm && useImperial ? number(totalInches % 12) : "",
      weight: record?.weightKg ? useImperial ? number(record.weightKg / 0.45359237) : String(record.weightKg) : "",
      waist: record?.waistCm ? useImperial ? number(record.waistCm / 2.54) : String(record.waistCm) : "",
    };
  }

  function edit(record?: Measurement) {
    const units = profile.units ?? "metric";
    const values = fields(record, units === "imperial");
    setEditing(record?.id ?? "new");
    setDraftUnits(units);
    setDate(record?.date ?? today);
    setHeight(values.height); setInches(values.inches); setWeight(values.weight); setWaist(values.waist);
    setError("");
  }

  function closeEditor() {
    setEditing(null); setDraftUnits(""); setDate(today); setHeight(""); setInches(""); setWeight(""); setWaist("");
  }

  function submit() {
    try {
      const existing = measurements.find(record => record.id === editing);
      if (editing !== "new" && !existing) throw new Error("This measurement is no longer available.");
      const entry = measurement({ id: existing?.id ?? id(), date, height, weight, waist, inches }, { ...profile, units: unitSystem }, today);
      const previous = fields(existing);
      if (existing && previous.height === height && previous.inches === inches) entry.heightCm = existing.heightCm;
      if (existing && previous.weight === weight) entry.weightKg = existing.weightKg;
      if (existing && previous.waist === waist) entry.waistCm = existing.waistCm;
      setError("");
      save(entry, closeEditor);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the measurements."); }
  }

  return <View style={styles.panel}>
    <Heading>Body</Heading>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.body}>Measurements</Text>
      {!measurements.length && <Text style={styles.muted}>No measurements saved.</Text>}
      {measurements.map(record => <View key={record.id} style={bodyStyles.measurement}>
        <Text style={[styles.body, bodyStyles.measurementText]}>{record.date} · {measurementLabel(record, profile.units)}</Text>
        <IconAction label={`Edit measurements for ${dateLabel(record.date)}`} icon="edit" disabled={busy || !!editing} run={() => edit(record)} />
      </View>)}
      {editing ? <View style={styles.panel}>
        <Field label="Measurement date · YYYY-MM-DD" value={date} onChangeText={setDate} editable={!busy} />
        <Field label={imperial ? "Height · feet" : "Height · cm"} value={height} keyboardType="decimal-pad" onChangeText={setHeight} editable={!busy} />
        {imperial && <Field label="Height · additional inches" value={inches} keyboardType="decimal-pad" onChangeText={setInches} editable={!busy} />}
        <Field label={imperial ? "Weight · lb" : "Weight · kg"} value={weight} keyboardType="decimal-pad" onChangeText={setWeight} editable={!busy} />
        <Field label={imperial ? "Waist · inches" : "Waist · cm"} value={waist} keyboardType="decimal-pad" onChangeText={setWaist} editable={!busy} />
        {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
        <View style={styles.row}>
          <Action label="Save measurements" disabled={busy} run={submit} />
          <Action label="Cancel" selected={false} disabled={busy} run={closeEditor} />
        </View>
      </View> : <Action label="Add measurements" disabled={busy} run={() => edit()} />}
    </View>
    {!profile.bodySettings?.hideBmi && <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.body}>BMI</Text>
      {bmi === undefined ? <Text style={styles.muted}>Save height and weight to see BMI.</Text> : <>
        <Text style={styles.heading}>{bmi.toFixed(1)} kg/m²</Text>
        <Text style={styles.body}>{bmiBand(bmi, reference)}</Text>
        <View accessible={false} style={bodyStyles.scale}>
          {scale.points.map(point => <View key={point} style={[bodyStyles.tick, { left: `${(point - 10) / 30 * 100}%` }]} />)}
          <View style={[bodyStyles.marker, { left: `${Math.min(100, Math.max(0, (bmi - 10) / 30 * 100))}%` }]} />
        </View>
        <Text style={styles.muted}>Reference points · {scale.points.join(" · ")} kg/m²</Text>
      </>}
      <Text style={styles.muted}>Weight (kg) ÷ height (m)² · uses your most recent saved height and weight.</Text>
      <View style={styles.row}>{Object.entries(references).map(([key, item]) => <Action key={key}
        label={item.label} selected={reference === key} disabled={busy} run={() => setReference(key as keyof typeof references)} />)}</View>
      {reference === "asian_action_points" && <Text style={styles.muted}>These are population-level action points proposed by a WHO expert consultation.</Text>}
      <Action label="Read the BMI reference" role="link" selected={false} run={() => source(scale.url)} />
      <Action label="What BMI can’t tell you" expanded={showLimits} selected={false} run={() => setShowLimits(value => !value)} />
      {showLimits && <Text style={styles.body}>BMI can’t distinguish muscle from fat or show where fat is distributed. Age and ancestry can affect how it’s interpreted.</Text>}
    </View>}
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.body}>Food, movement, and symptom reading</Text>
      <Text style={styles.body}>This week uses your saved observations and preferences. Body measurements don’t change its suggestions.</Text>
      <Action label="Open This week" selected={false} run={openReading} />
    </View>
  </View>;
}

const bodyStyles = StyleSheet.create({
  measurement: { flexDirection: "row", alignItems: "center", gap: 8 },
  measurementText: { flex: 1 },
  scale: { height: 8, borderRadius: 4, backgroundColor: colors.page, marginHorizontal: 6, marginVertical: 8 },
  tick: { width: 1, height: 8, position: "absolute", backgroundColor: colors.muted },
  marker: { width: 12, height: 12, borderRadius: 6, position: "absolute", top: -2, marginLeft: -6, backgroundColor: colors.ink },
});
