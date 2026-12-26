import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { allergens, plannerSources, previewMeals, previewMovement, profilePlanGate, shoppingList, swapMeal } from "bearing-core";
import type { Allergen, PlannerInput, Recipe } from "bearing-core";
import { Action, Heading, styles } from "./Controls";

const initial: PlannerInput = {
  diet: "vegan", allergies: { status: "known", avoid: [] }, medication: "none", conditions: "none",
  adult: true, supportive: false, readiness: "no_flags", level: "starting", equipment: "none",
};
const explanations = {
  age: "This example uses adult meal and movement formats.",
  supportive: "The planner is paused in this support context.",
  medication: "Medication review is required before a plan can be offered. A pharmacist or clinician can review the medicines involved.",
  conditions: "Condition and dietary requirements need qualified review before planning.",
  allergies: "Allergies outside the example list or missing allergy information pause meal planning.",
  readiness: "Movement planning is paused until readiness has been reviewed.",
  availability: "There are too few distinct recipes for this combination.",
};

export function Planner({ mode }: { mode: "food" | "movement" }) {
  const [show, setShow] = useState(false);
  const [input, setInput] = useState(initial);
  const [selection, setSelection] = useState<Recipe[]>();
  const [editDay, setEditDay] = useState<number>();
  const [showShopping, setShowShopping] = useState(false);
  const [showChecks, setShowChecks] = useState(false);
  const result = previewMeals(input);
  const movement = previewMovement(input);
  const meals = result.status === "preview" ? selection ?? result.value.days : [];
  function change(patch: Partial<PlannerInput>) {
    setInput(current => ({ ...current, ...patch }));
    setSelection(undefined);
    setEditDay(undefined);
  }
  function toggleAllergen(tag: Allergen) {
    if (input.allergies.status !== "known") return;
    const avoid = input.allergies.avoid;
    change({ allergies: { ...input.allergies, avoid: avoid.includes(tag) ? avoid.filter(item => item !== tag) : [...avoid, tag] } });
  }
  return <View style={styles.card}>
    <Heading>{mode === "food" ? "Meal planner" : "Movement planner"}</Heading>
    <Text style={styles.muted}>{profilePlanGate.reason}</Text>
    <Action label={show ? "Close fictional preview" : "Open fictional preview"} selected={false}
      expanded={show} run={() => setShow(value => !value)} />
    {show && <>
      <Text style={styles.body}>Fictional preview · Awaiting qualified review</Text>
      <Text style={styles.muted}>These example settings are separate from your saved health profile.</Text>
      {mode === "food" && <Choices label="Example diet" values={[
        ["vegan", "Vegan"], ["vegetarian", "Vegetarian"], ["omnivore", "All foods"],
      ]} value={input.diet} onPick={diet => change({ diet })} />}
      {mode === "movement" && <>
        <Choices label="Example activity level" values={[["starting", "Starting out"], ["active", "Already active"]]}
          value={input.level} onPick={level => change({ level })} />
        <Choices label="Example setting" values={[["none", "Indoor space"], ["chair", "Chair"], ["outdoors", "Outdoor route"]]}
          value={input.equipment} onPick={equipment => change({ equipment })} />
      </>}
      <Action label={showChecks ? "Hide example checks" : "Try example checks"} selected={false}
        expanded={showChecks} run={() => setShowChecks(value => !value)} />
      {showChecks && <>
        <Choices label="Example medication status" values={[["none", "None declared"], ["declared", "Medication declared"], ["unknown", "Unknown"]]}
          value={input.medication} onPick={medication => change({ medication })} />
        <Choices label="Example condition requiring review" values={[["none", "None declared"], ["declared", "Condition declared"], ["unknown", "Unknown"]]}
          value={input.conditions} onPick={conditions => change({ conditions })} />
        {mode === "food" ? <>
          <Text style={styles.body}>Example allergens to exclude</Text>
          <View style={styles.row}>{allergens.map(tag => <Action key={tag} label={tag}
            disabled={input.allergies.status === "unknown"} selected={input.allergies.status === "known" && input.allergies.avoid.includes(tag)}
            run={() => toggleAllergen(tag)} />)}</View>
          <Choices label="Example allergy information" values={[["known", "Use listed exclusions"], ["other", "Other allergy"], ["unknown", "Unknown"]]}
            value={input.allergies.status === "known" && input.allergies.other ? "other" : input.allergies.status}
            onPick={status => change({ allergies: status === "unknown" ? { status }
              : { status: "known", avoid: input.allergies.status === "known" ? input.allergies.avoid : [], other: status === "other" } })} />
          <Source title="FDA · Allergen labels" url={plannerSources.allergens} />
        </> : <Choices label="Example movement readiness" values={[["no_flags", "No concern reported"], ["flag", "Concern reported"], ["unknown", "Unknown"]]}
          value={input.readiness} onPick={readiness => change({ readiness })} />}
      </>}
      {mode === "food" ? result.status === "blocked" ? <Text style={styles.body}>{explanations[result.reason]}</Text> : <>
        <Text style={styles.body}>Seven days · One example meal per day</Text>
        <Text style={styles.muted}>Prepared ingredient amounts. Check labels and how foods are prepared for cross-contact.</Text>
        <Text style={styles.muted}>Recipes reflect the example diet and selected ingredient exclusions.</Text>
        <Source title="NHS · General food guidance" url={result.value.source} />
        {meals.map((recipe, index) => <View key={index} style={styles.card}>
          <Text style={styles.body}>Day {index + 1} · {recipe.title}</Text>
          <Text style={styles.muted}>{recipe.ingredients.map(item => `${item.cups} cup ${item.name.toLowerCase()}`).join(" · ")}</Text>
          <Text style={styles.muted}>{recipe.directions}</Text>
          <Action label={editDay === index ? "Cancel swap" : "Swap meal"} selected={false}
            run={() => setEditDay(editDay === index ? undefined : index)} />
          {editDay === index && result.value.eligible.filter(item => !meals.some(current => current.id === item.id)).map(item =>
            <Action key={item.id} label={item.title} selected={false} run={() => {
              setSelection(swapMeal(index, item.id, meals, input));
              setEditDay(undefined);
            }} />)}
        </View>)}
        <Action label={showShopping ? "Hide shopping list" : "Shopping list"} selected={false} expanded={showShopping}
          run={() => setShowShopping(value => !value)} />
        {showShopping && shoppingList(meals).map(item => <Text key={item.name} style={styles.body}>
          {item.name} · {item.cups} {item.cups === 1 ? "cup" : "cups"}
        </Text>)}
      </> : movement.status === "blocked" ? <Text style={styles.body}>{explanations[movement.reason]}</Text> : <>
        <Text style={styles.body}>{movement.value.session.title} · Days {movement.value.days.join(", ")}</Text>
        <Text style={styles.muted}>{movement.value.exampleMinutes} minutes per example session · Based on the selected setting and activity level</Text>
        <Text style={styles.body}>{movement.value.session.action}</Text>
        <Text style={styles.muted}>{movement.value.session.easier}</Text>
        <Text style={styles.muted}>{movement.value.session.progression}</Text>
        <Source title="WHO · General physical activity guidance" url={movement.value.source} />
      </>}
      {input.medication !== "none" && <Source title="FDA · Medicine and food interactions" url={plannerSources.medication} />}
    </>}
  </View>;
}

function Choices<T extends string>({ label, values, value, onPick }: {
  label: string; values: readonly (readonly [T, string])[]; value: T; onPick: (value: T) => void;
}) {
  return <View style={styles.panel}>
    <Text style={styles.body}>{label}</Text>
    <View style={styles.row}>{values.map(([key, title]) =>
      <Action key={key} label={title} selected={key === value} run={() => onPick(key)} />)}</View>
  </View>;
}

function Source({ title, url }: { title: string; url: string }) {
  const [error, setError] = useState(false);
  return <>
    <Action label={title} role="link" selected={false} run={() => {
      setError(false);
      void Linking.openURL(url).catch(() => setError(true));
    }} />
    {error && <Text accessibilityRole="alert" style={styles.muted}>Could not open the source.</Text>}
  </>;
}
