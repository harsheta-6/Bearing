import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { activeEvents, evidenceFor, nextContextQuestion } from "bearing-core";
import type { ContextQuestion, ReadingCard, WeekContext } from "bearing-core";
import { Action, Heading, styles } from "./Controls";
import { Planner } from "./Planner";
import { metricsAllowed, profileAgeMonths, pubertyReadingOnly, readingAllowed, weekReading } from "./workspace";
import type { Workspace } from "./workspace";

const tabs = [
  ["food", "Food"], ["movement", "Movement"], ["watch", "What to watch"], ["myths", "Myths"],
] as const;
const grades: Record<string, string> = {
  guideline_backed: "Guideline-backed", emerging_evidence: "Some evidence", general_wellness: "General wellness",
};

export function Week({ workspace, today, busy, save }: {
  workspace: Workspace; today: string; busy: boolean; save: (name: ContextQuestion, value: string) => void;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("food");
  const [preferences, setPreferences] = useState(false);
  const [limit, setLimit] = useState(6);
  const profile = workspace.profile;
  if (!readingAllowed(profile)) return <View style={styles.panel}>
    <Heading>This week</Heading>
    <Text style={styles.body}>Bearing’s cycle reading is paused for your selected pregnancy, postpartum, or breastfeeding context. You can still review your saved observations in History.</Text>
  </View>;
  if (profileAgeMonths(profile, today) === undefined) return <View style={styles.panel}>
    <Heading>This week</Heading>
    <Text style={styles.body}>Add your birth month and year in Profile to see age-appropriate reading.</Text>
  </View>;
  if (pubertyReadingOnly(profile, today)) return <View style={styles.panel}>
    <Heading>Puberty and first periods</Heading>
    <View style={styles.card}>
      <Text style={styles.body}>As you grow, you may notice breast development or hair under your arms. Your first period may be light, and early periods can be irregular.</Text>
      <Text style={styles.body}>If you have questions about when to expect your first period or what to use, talk with an adult you trust. A school nurse or healthcare professional can also help.</Text>
      <Text style={styles.muted}>General education · Bearing clinical review pending</Text>
      <Action label="Starting your periods · NHS" role="link" selected={false}
        run={() => { void Linking.openURL("https://www.nhs.uk/conditions/periods/starting-periods/").catch(() => undefined); }} />
    </View>
  </View>;
  const { age, context, cards: reading } = weekReading(workspace, today);
  const showPlanner = metricsAllowed(profile, today, activeEvents(workspace.events, workspace.undone));
  const question = nextContextQuestion(reading, context, age);
  const availableMyths = reading.flatMap<ReadingCard["myths"][number]>(card => card.myths);
  const myths = [...new Map(availableMyths.map(myth => [myth.question, myth])).values()]
    .filter(myth => !!evidenceFor(myth.question, true));
  const cards = reading.filter(card => card.category === tab)
    .sort((a, b) => Number(!!b.matched_because) - Number(!!a.matched_because));
  return <View style={styles.panel}>
    <Heading>This week</Heading>
    <Text style={styles.body}>Source-linked education for your saved observations.</Text>
    <View accessibilityRole="tablist" accessibilityLabel="Reading topics" style={styles.row}>
      {tabs.map(([key, title]) => <Action key={key} label={title} role="tab" selected={tab === key}
        run={() => { setTab(key); setLimit(6); }} />)}
    </View>
    {question && !preferences && <ContextPrompt name={question} context={context} busy={busy} save={save} />}
    <Action label={preferences ? "Close reading preferences" : "Reading preferences"} selected={false}
      run={() => setPreferences(value => !value)} />
    {preferences && <>
      <ContextPrompt name="diet" context={context} busy={busy} save={save} />
      {age >= 18 && <ContextPrompt name="pcos" context={context} busy={busy} save={save} />}
      {age >= 18 && <ContextPrompt name="contraception" context={context} busy={busy} save={save} />}
    </>}
    {showPlanner && (tab === "food" || tab === "movement") && <Planner key={tab} mode={tab} />}
    {tab === "myths" ? <>
      {myths.length === 0 && <Text style={styles.muted}>No myth checks are available for this reading yet.</Text>}
      {myths.map(myth => <View key={myth.question} style={styles.card}>
        <Heading>{myth.question}</Heading>
        <Text style={styles.body}>{myth.answer}</Text>
        <Text style={styles.muted}>{myth.strength} · Awaiting clinical review</Text>
        <Sources claim={myth.question} myth />
      </View>)}
    </> : <>
      {cards.length === 0 && <Text style={styles.muted}>No reading is available for this topic.</Text>}
      {cards.slice(0, limit).map(card => <Card key={card.id} card={card} />)}
      {limit < cards.length && <Action label="Show more reading" selected={false} run={() => setLimit(limit + 6)} />}
    </>}
  </View>;
}

function ContextPrompt({ name, context, busy, save }: {
  name: ContextQuestion; context: WeekContext; busy: boolean; save: (name: ContextQuestion, value: string) => void;
}) {
  const options = name === "diet"
    ? [["vegan", "Vegan"], ["vegetarian", "Vegetarian"], ["omnivore", "All foods"]]
    : name === "pcos" ? [["declared", "Yes, diagnosed"], ["none", "No"]]
      : [["hormonal", "Hormonal method"], ["copper_iud", "Copper IUD"], ["none", "Neither"]];
  const titles = {
    diet: "Which foods would you like to see?",
    pcos: "Have you been diagnosed with PCOS?",
    contraception: "Are you using either of these contraceptive methods?",
  };
  const explanations = {
    diet: "This helps choose examples that fit your diet.",
    pcos: "This can add reading about your declared condition.",
    contraception: "This can make bleeding-related reading more relevant to your method.",
  };
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.body}>
      {titles[name]}
    </Text>
    <Text style={styles.muted}>{explanations[name]}</Text>
    <View style={styles.row}>
      {[...options, ["not_provided", "Skip"]].map(([value, title]) =>
        <Action key={value} label={title} selected={context[name] === value} disabled={busy} run={() => save(name, value)} />)}
    </View>
  </View>;
}

function Card({ card }: { card: ReadingCard }) {
  const [open, setOpen] = useState(false);
  return <View style={styles.card}>
    <Heading>{card.title}</Heading>
    <Text style={styles.body}>{card.body}</Text>
    <Text style={styles.muted}>
      {grades[card.evidence_level]} · {card.source_status === "clinician_approved" ? "Clinician reviewed" : "Awaiting clinical review"}
    </Text>
    <Sources claim={card.id} />
    <Action label={open ? "Hide why this appears" : "Why this?"} selected={false} expanded={open} run={() => setOpen(!open)} />
    {open && <>
      <Text style={styles.body}>{card.matched_because ?? "General reading for your selected context."}</Text>
      {card.observation_groups.map(group => <Text key={group.label} style={styles.body}>
        {group.label} · {group.dates.join(", ")}
      </Text>)}
      <Text style={styles.body}>{card.evidence?.finding ?? card.rationale}</Text>
      {[
        card.observation_note, card.timing_note, card.history_note, card.evidence?.limitation, ...card.cautions,
      ].filter(Boolean).map((value, index) => <Text key={index} style={styles.muted}>{value}</Text>)}
    </>}
  </View>;
}

function Sources({ claim, myth = false }: { claim: string; myth?: boolean }) {
  const [error, setError] = useState(false);
  const evidence = evidenceFor(claim, myth);
  if (!evidence) return null;
  return <View style={styles.panel}>
    <Text style={styles.muted}>Sources checked {evidence.source_checked}</Text>
    {evidence.sources.map(source => <Action key={source.url} role="link" label={"Source · " + source.host}
      selected={false} run={() => {
        setError(false);
        void Linking.openURL(source.url).catch(() => setError(true));
      }} />)}
    {error && <Text accessibilityRole="alert" style={styles.muted}>Could not open the source.</Text>}
  </View>;
}
