import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Field, Heading, styles } from "./Controls";
import type { Profile } from "./workspace";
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
  const [eatingHistory, setEatingHistory] = useDraftField<boolean>(`${prefix}.eatingHistory`, profile?.setupContext?.eatingHistory === "declared");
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
        <Text style={styles.body}>Private eating or weight-related health history</Text>
        <View style={styles.row}>
          <Action label="Record history" selected={eatingHistory} run={() => setEatingHistory(true)} />
          <Action label="Clear history" selected={!eatingHistory} run={() => setEatingHistory(false)} />
        </View>
      </>}
    </>}
    {!underMinimum && <Action label={profile ? "Save profile" : "Create profile"} disabled={busy} run={() => {
      try {
        const age = requireEligibleBirthDate(dob.trim(), today);
        setError("");
        const setupContext = { ...profile?.setupContext };
        if (age >= 18 * 12) {
          if (eatingHistory) setupContext.eatingHistory = "declared";
          else delete setupContext.eatingHistory;
        }
        const next = { dob: dob.trim(), periods, name: name.trim() || undefined,
          pregnancy: age >= 13 * 12 ? pregnancy : profile?.pregnancy,
          restriction: age >= 18 * 12 ? restriction : profile?.restriction,
          units: profile?.units, readingContext: profile?.readingContext, bodySettings: profile?.bodySettings,
          setupContext: Object.keys(setupContext).length ? setupContext : undefined };
        save(next);
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Check the profile."); }
    }} />}
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
  </View>;
}

export function BodySettings({ profile, busy, change }: {
  profile: Profile; busy: boolean; change: (settings: Pick<Profile, "units" | "bodySettings">) => void;
}) {
  const settings = profile.bodySettings;
  return <View style={styles.card}>
    <Text style={styles.body} accessibilityRole="header">Body display settings</Text>
    <View style={styles.row}>
      <Action label="Metric" selected={profile.units !== "imperial"} disabled={busy} run={() => change({ units: "metric", bodySettings: settings })} />
      <Action label="Imperial" selected={profile.units === "imperial"} disabled={busy} run={() => change({ units: "imperial", bodySettings: settings })} />
    </View>
    <Action label={settings?.hidden ? "Show body measurements" : "Hide body measurements"} selected={false} disabled={busy}
      run={() => change({ units: profile.units, bodySettings: { ...settings, hidden: !settings?.hidden } })} />
    {!settings?.hidden && <Action label={settings?.hideBmi ? "Show BMI on Body" : "Hide BMI on Body"} selected={false} disabled={busy}
      run={() => change({ units: profile.units, bodySettings: { ...settings, hideBmi: !settings?.hideBmi } })} />}
  </View>;
}
