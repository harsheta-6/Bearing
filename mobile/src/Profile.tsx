import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Field, Heading, styles } from "./Controls";
import { displayedBmi, history, measurement, metricsAllowed } from "./workspace";
import type { Measurement, Profile, Workspace } from "./workspace";
import { useDraftField } from "./vault/drafts";
import { ageMonthsFor, minimumAgeMonths, requireEligibleBirthDate } from "./birthDate";

export function ProfileForm({ profile, today, busy, save }: {
  profile?: Profile; today: string; busy: boolean; save: (value: Omit<Profile, "id">) => void;
}) {
  const prefix = profile ? "profile" : "onboarding";
  const [birthDraft, saveBirthDraft] = useDraftField<string>(`${prefix}.eligibleBirthDate`, profile?.dob ?? "");
  const [dob, setDob] = useState(birthDraft);
  const [periods, setPeriods] = useDraftField(`${prefix}.periods`, profile?.periods);
  const [name, setName] = useDraftField<string>(`${prefix}.name`, profile?.name ?? "");
  const [pregnancy, setPregnancy] = useDraftField(`${prefix}.pregnancy`, profile?.pregnancy);
  const [restriction, setRestriction] = useDraftField(`${prefix}.restriction`, profile?.restriction);
  const [error, setError] = useState("");
  let months: number | undefined;
  try { months = ageMonthsFor(dob.trim(), today); } catch { months = undefined; }
  const underMinimum = months !== undefined && months < minimumAgeMonths;
  const canShowPregnancy = months !== undefined && months >= 13 * 12;
  const canShowAdultFields = months !== undefined && months >= 18 * 12;
  return <View style={styles.panel}>
    <Heading>{profile ? "Profile" : "Create a local profile"}</Heading>
    <Text style={styles.body}>Your birth month and year help Bearing choose age-appropriate reading. You can leave the day blank.</Text>
    <Field label="Birth date · YYYY-MM or YYYY-MM-DD" value={dob}
      onChangeText={value => {
        setDob(value);
        setError("");
        try {
          requireEligibleBirthDate(value.trim(), today);
          saveBirthDraft(value.trim());
        } catch {
          saveBirthDraft(profile?.dob ?? "");
        }
      }} maxLength={10} editable={!busy} />
    {underMinimum ? <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.body}>Bearing is available from age 10</Text>
      <Text style={styles.body}>If you’ve turned 10 and entered only your birth month, add the day. You can ask an adult you trust if you have questions about periods.</Text>
    </View> : months !== undefined && <>
      <Field label="Nickname (optional)" value={name} onChangeText={setName} maxLength={60} />
      <Text style={styles.body}>Have your periods started? (optional)</Text>
      <View style={styles.row}>{([
        ["started", "Yes"], ["not_started", "Not yet"], [undefined, "Skip"],
      ] as const).map(([value, title]) => <Action key={title} label={title} selected={periods === value} run={() => setPeriods(value)} />)}</View>
      {canShowPregnancy && <>
        <Text style={styles.body}>Pregnancy, postpartum, or breastfeeding (optional)</Text>
        <View style={styles.row}>{([
          ["pregnant", "Pregnant"], ["postpartum", "Postpartum"], ["breastfeeding", "Breastfeeding"],
          ["neither", "None apply"], [undefined, "Skip"],
        ] as const).map(([value, title]) => <Action key={title} label={title} selected={pregnancy === value} run={() => setPregnancy(value)} />)}</View>
      </>}
      {canShowAdultFields && <>
        <Text style={styles.body}>Would you prefer to hide body measurements for eating or weight-related support?</Text>
        <View style={styles.row}>
          <Action label="Hide measurements" selected={restriction === true} run={() => setRestriction(true)} />
          <Action label="Clear preference" selected={restriction === undefined} run={() => setRestriction(undefined)} />
        </View>
      </>}
    </>}
    {!underMinimum && <Action label={profile ? "Save profile" : "Create profile"} disabled={busy} run={() => {
      try {
        const age = requireEligibleBirthDate(dob.trim(), today);
        setError("");
        const next = { dob: dob.trim(), periods, name: name.trim() || undefined,
          pregnancy: age >= 13 * 12 ? pregnancy : profile?.pregnancy,
          restriction: age >= 18 * 12 ? restriction : profile?.restriction,
          units: profile?.units, readingContext: profile?.readingContext };
        save({ ...next, showBmi: profile?.showBmi && metricsAllowed({ ...next, id: profile.id }, today) });
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the profile."); }
    }} />}
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
  </View>;
}

export function Metrics({ workspace, today, busy, change, save, id }: {
  workspace: Workspace; today: string; busy: boolean;
  change: (profile: Profile) => void; save: (entry: Measurement, done: () => void) => void; id: () => string;
}) {
  const { profile } = workspace;
  const [editing, setEditing] = useDraftField<string | null>("metrics.editing", null);
  const [date, setDate] = useDraftField<string>("metrics.date", today);
  const [height, setHeight] = useDraftField<string>("metrics.height", "");
  const [inches, setInches] = useDraftField<string>("metrics.inches", "");
  const [weight, setWeight] = useDraftField<string>("metrics.weight", "");
  const [waist, setWaist] = useDraftField<string>("metrics.waist", "");
  const [error, setError] = useState("");
  const imperial = profile.units === "imperial";
  const bmi = displayedBmi(workspace, today);
  if (!metricsAllowed(profile, today, history(workspace, today).events)) return <Text style={styles.body}>Body measurements are hidden for this profile.</Text>;
  const round = (value: number) => String(Math.round(value * 100) / 100);
  const display = (record: Measurement) => [
    record.heightCm ? imperial ? `${Math.floor(record.heightCm / 30.48)} ft ${round(record.heightCm / 2.54 % 12)} in`
      : `${round(record.heightCm)} cm height` : "",
    record.weightKg ? `${round(imperial ? record.weightKg / 0.45359237 : record.weightKg)} ${imperial ? "lb" : "kg"}` : "",
    record.waistCm ? `${round(imperial ? record.waistCm / 2.54 : record.waistCm)} ${imperial ? "in" : "cm"} waist` : "",
  ].filter(Boolean).join(" · ");
  function edit(record?: Measurement) {
    setEditing(record?.id ?? "new");
    setDate(record?.date ?? today);
    setHeight(record?.heightCm ? imperial ? String(Math.floor(record.heightCm / 30.48)) : String(record.heightCm) : "");
    setInches(record?.heightCm && imperial ? round(record.heightCm / 2.54 % 12) : "");
    setWeight(record?.weightKg ? round(imperial ? record.weightKg / 0.45359237 : record.weightKg) : "");
    setWaist(record?.waistCm ? round(imperial ? record.waistCm / 2.54 : record.waistCm) : "");
    setError("");
  }
  function closeEditor() {
    setEditing(null); setDate(today); setHeight(""); setInches(""); setWeight(""); setWaist("");
  }
  return <View style={styles.panel}>
    <Heading>Body measurements</Heading>
    <View style={styles.row}>
      <Action label="Metric" selected={!imperial} disabled={busy || !!editing} run={() => change({ ...profile, units: "metric" })} />
      <Action label="Imperial" selected={imperial} disabled={busy || !!editing} run={() => change({ ...profile, units: "imperial" })} />
    </View>
    <Action label={profile.showBmi ? "Hide BMI" : "Show BMI"} disabled={busy} selected={false}
      run={() => change({ ...profile, showBmi: !profile.showBmi })} />
    {profile.showBmi && <Text style={styles.body}>{bmi === undefined
      ? "BMI needs height and weight." : `BMI ${bmi}. Muscle mass, body shape, age, and ancestry can affect how this number is interpreted.`}</Text>}
    {workspace.metrics.slice().sort((a, b) => b.date.localeCompare(a.date)).map(record => <View style={styles.card} key={record.id}>
      <Text style={styles.body}>{record.date} · {display(record)}</Text>
      <Action label="Edit measurement" selected={false} disabled={busy} run={() => edit(record)} />
    </View>)}
    {editing ? <View style={styles.card}>
      <Field label="Measurement date · YYYY-MM-DD" value={date} onChangeText={setDate} />
      <Field label={imperial ? "Height · feet" : "Height · cm"} value={height} keyboardType="decimal-pad" onChangeText={setHeight} />
      {imperial && <Field label="Height · additional inches" value={inches} keyboardType="decimal-pad" onChangeText={setInches} />}
      <Field label={imperial ? "Weight · lb" : "Weight · kg"} value={weight} keyboardType="decimal-pad" onChangeText={setWeight} />
      <Field label={imperial ? "Waist · inches" : "Waist · cm"} value={waist} keyboardType="decimal-pad" onChangeText={setWaist} />
      <Action label="Save measurements" disabled={busy} run={() => {
        try {
          setError("");
          save(measurement({ id: editing === "new" ? id() : editing, date, height, weight, waist, inches }, profile, today),
            closeEditor);
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the measurements."); }
      }} />
      <Action label="Cancel" selected={false} disabled={busy} run={closeEditor} />
    </View> : <Action label="Add measurements" disabled={busy} run={() => edit()} />}
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
  </View>;
}
