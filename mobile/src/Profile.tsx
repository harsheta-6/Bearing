import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Field, Heading, styles } from "./Controls";
import { ageBandFor, displayedBmi, history, measurement, metricsAllowed, readingAllowed } from "./workspace";
import type { AgeBand, Measurement, Profile, Workspace } from "./workspace";
import { useDraftField } from "./vault/drafts";

const bands: AgeBand[] = ["13–17", "18–39", "40+"];

export function ProfileForm({ profile, today, busy, save }: {
  profile?: Profile; today: string; busy: boolean; save: (value: Omit<Profile, "id">) => void;
}) {
  const prefix = profile ? "profile" : "onboarding";
  const [age, setAge] = useDraftField(`${prefix}.age`, profile?.ageBand);
  const [dob, setDob] = useDraftField<string>(`${prefix}.dob`, profile?.dob ?? "");
  const [name, setName] = useDraftField<string>(`${prefix}.name`, profile?.name ?? "");
  const [pregnancy, setPregnancy] = useDraftField(`${prefix}.pregnancy`, profile?.pregnancy);
  const [restriction, setRestriction] = useDraftField(`${prefix}.restriction`, profile?.restriction);
  const [error, setError] = useState("");
  return <View style={styles.panel}>
    <Heading>{profile ? "Profile" : "Create a local profile"}</Heading>
    <Text style={styles.body}>Choose an age range or enter a birth date. You can skip the other fields.</Text>
    <View style={styles.row}>{bands.map(band => <Action key={band} label={band} selected={age === band && !dob}
      run={() => { setAge(band); setDob(""); }} />)}</View>
    <Field label="Birth date · YYYY-MM-DD" value={dob} onChangeText={setDob} />
    <Field label="Nickname (optional)" value={name} onChangeText={setName} maxLength={60} />
    <Text style={styles.body}>Pregnancy, postpartum, or breastfeeding (optional)</Text>
    <View style={styles.row}>{([
      ["pregnant", "Pregnant"], ["postpartum", "Postpartum"], ["breastfeeding", "Breastfeeding"],
      ["neither", "None apply"], [undefined, "Skip"],
    ] as const).map(([value, title]) => <Action key={title} label={title} selected={pregnancy === value} run={() => setPregnancy(value)} />)}</View>
    <Text style={styles.body}>Would you prefer to hide body measurements for eating or weight-related support?</Text>
    <View style={styles.row}>
      <Action label="Hide measurements" selected={restriction === true} run={() => setRestriction(true)} />
      <Action label="Clear preference" selected={restriction === undefined} run={() => setRestriction(undefined)} />
    </View>
    <Action label={profile ? "Save profile" : "Create profile"} disabled={busy} run={() => {
      try {
        const ageBand = dob.trim() ? ageBandFor(dob.trim(), today) : age;
        if (!ageBand) throw new Error("Choose an age range or enter a birth date.");
        setError("");
        save({ ageBand, dob: dob.trim() || undefined, name: name.trim() || undefined, pregnancy, restriction,
          units: profile?.units, readingContext: profile?.readingContext, showBmi: profile?.showBmi &&
            ageBand !== "13–17" && !restriction && readingAllowed({ pregnancy }) });
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the profile."); }
    }} />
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
  if (!metricsAllowed(profile, today, history(workspace).events)) return <Text style={styles.body}>Body measurements are hidden for this profile.</Text>;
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
