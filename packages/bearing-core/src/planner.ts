export const plannerSources = {
  food: "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/",
  allergens: "https://www.fda.gov/food/buy-store-serve-safe-food/food-allergies-what-you-need-know",
  movement: "https://www.who.int/publications/i/item/9789240015128/",
  medication: "https://www.fda.gov/drugs/resources-drugs/drug-interactions-what-you-should-know",
} as const;

export const allergens = ["milk", "egg", "fish", "shellfish", "tree nuts", "peanuts", "wheat", "soy", "sesame"] as const;
export type Allergen = typeof allergens[number];
type Diet = "vegan" | "vegetarian" | "omnivore";
type Status = "none" | "declared" | "unknown";
type Equipment = "none" | "chair" | "outdoors";
type Level = "starting" | "active";
type Ingredient = { name: string; cups: number; allergens: readonly Allergen[] | null };
export type Recipe = { id: string; title: string; diet: Diet; ingredients: readonly Ingredient[]; directions: string };

const ingredient = (name: string, cups: number, ...tags: Allergen[]): Ingredient =>
  ({ name, cups, allergens: tags });
const bowl = (id: string, title: string, protein: Ingredient, base: Ingredient, veg: Ingredient,
  diet: Diet = "vegan"): Recipe =>
  ({ id, title, diet, ingredients: [protein, base, veg], directions: "Combine the prepared ingredients in a bowl." });

export const recipes: readonly Recipe[] = [
  bowl("lentil-rice", "Lentils, rice and peppers", ingredient("Cooked lentils", 0.5), ingredient("Cooked rice", 0.5), ingredient("Sweet peppers", 0.5)),
  bowl("chickpea-potato", "Chickpeas, potatoes and tomatoes", ingredient("Cooked chickpeas", 0.5), ingredient("Cooked potato", 0.5), ingredient("Tomatoes", 0.5)),
  bowl("rajma", "Rajma and rice bowl", ingredient("Cooked kidney beans", 0.5), ingredient("Cooked rice", 0.5), ingredient("Tomatoes", 0.5)),
  bowl("quinoa-bean", "White beans and quinoa", ingredient("Cooked white beans", 0.5), ingredient("Cooked quinoa", 0.5), ingredient("Sweet peppers", 0.5)),
  bowl("black-corn", "Black beans, corn and cabbage", ingredient("Cooked black beans", 0.5), ingredient("Cooked corn", 0.5), ingredient("Sliced cabbage", 0.5)),
  bowl("pea-millet", "Peas, millet and broccoli", ingredient("Cooked peas", 0.5), ingredient("Cooked millet", 0.5), ingredient("Broccoli", 0.5)),
  bowl("pinto-rice", "Pinto beans and brown rice", ingredient("Cooked pinto beans", 0.5), ingredient("Cooked brown rice", 0.5), ingredient("Tomatoes", 0.5)),
  bowl("red-lentil", "Red lentils and sweet potato", ingredient("Cooked lentils", 0.5), ingredient("Cooked sweet potato", 0.5), ingredient("Broccoli", 0.5)),
  bowl("navy-millet", "Navy beans and millet", ingredient("Cooked navy beans", 0.5), ingredient("Cooked millet", 0.5), ingredient("Tomatoes", 0.5)),
  bowl("tofu-rice", "Tofu and broccoli rice bowl", ingredient("Prepared tofu", 0.5, "soy"), ingredient("Cooked rice", 0.5), ingredient("Broccoli", 0.5)),
  bowl("yogurt-chickpea", "Yogurt and chickpea bowl", ingredient("Plain yogurt", 0.5, "milk"), ingredient("Cooked chickpeas", 0.5), ingredient("Tomatoes", 0.5), "vegetarian"),
  bowl("egg-potato", "Egg, potato and pepper bowl", ingredient("Cooked chopped egg", 0.5, "egg"), ingredient("Cooked potato", 0.5), ingredient("Sweet peppers", 0.5), "vegetarian"),
  bowl("salmon-rice", "Salmon and brown rice bowl", ingredient("Cooked flaked salmon", 0.5, "fish"), ingredient("Cooked brown rice", 0.5), ingredient("Broccoli", 0.5), "omnivore"),
  bowl("chicken-millet", "Chicken, millet and peppers", ingredient("Cooked diced chicken", 0.5), ingredient("Cooked millet", 0.5), ingredient("Sweet peppers", 0.5), "omnivore"),
];

export interface PlannerInput {
  diet: Diet;
  allergies: { status: "known"; avoid: readonly Allergen[]; other?: boolean } | { status: "unknown" };
  medication: Status;
  conditions: Status;
  adult: boolean;
  supportive: boolean;
  readiness: "no_flags" | "flag" | "unknown";
  level: Level;
  equipment: Equipment;
}

export const profilePlanGate = Object.freeze({ enabled: false, reason: "Personal plans await qualified review." });

type BlockReason = "age" | "supportive" | "medication" | "conditions" | "allergies" | "readiness" | "availability";
type Blocked = { status: "blocked"; reason: BlockReason };
type Available<T> = { status: "preview"; value: T; review: "awaiting_review" };
type Result<T> = Blocked | Available<T>;
const block = (reason: BlockReason): Blocked => ({ status: "blocked", reason });
const preview = <T>(value: T): Available<T> => ({ status: "preview", value, review: "awaiting_review" });

export function recipeMatches(recipe: Recipe, input: PlannerInput): boolean {
  const { allergies, diet } = input;
  if (allergies.status !== "known" || allergies.other) return false;
  if (diet === "vegan" && recipe.diet !== "vegan" || diet === "vegetarian" && recipe.diet === "omnivore") return false;
  return recipe.ingredients.every(item =>
    item.allergens !== null && item.allergens.every(tag => !allergies.avoid.includes(tag)));
}

function sharedBlock(input: PlannerInput): Blocked | undefined {
  if (!input.adult) return block("age");
  if (input.supportive) return block("supportive");
  if (input.medication !== "none") return block("medication");
  if (input.conditions !== "none") return block("conditions");
}

export function previewMeals(input: PlannerInput): Result<{ days: Recipe[]; eligible: Recipe[]; source: string }> {
  const blocked = sharedBlock(input);
  if (blocked) return blocked;
  if (input.allergies.status !== "known" || input.allergies.other) return block("allergies");
  const eligible = recipes.filter(recipe => recipeMatches(recipe, input))
    .sort((left, right) => Number(right.diet === input.diet) - Number(left.diet === input.diet));
  if (eligible.length < 7) return block("availability");
  return preview({ days: eligible.slice(0, 7), eligible, source: plannerSources.food });
}

export function swapMeal(day: number, replacementId: string, meals: readonly Recipe[], input: PlannerInput): Recipe[] {
  const available = previewMeals(input);
  if (available.status !== "preview" || !Number.isInteger(day) || day < 0 || day >= meals.length) {
    throw new Error("The swap is unavailable.");
  }
  const replacement = available.value.eligible.find(recipe => recipe.id === replacementId);
  if (!replacement || meals.some(recipe => recipe.id === replacementId) ||
    meals.some(recipe => !available.value.eligible.some(item => item.id === recipe.id))) {
    throw new Error("Choose an eligible recipe that is not already in the week.");
  }
  return meals.map((recipe, index) => index === day ? replacement : recipe);
}

export function shoppingList(meals: readonly Recipe[]): { name: string; cups: number }[] {
  const quantities = new Map<string, number>();
  for (const meal of meals) for (const item of meal.ingredients) {
    quantities.set(item.name, (quantities.get(item.name) ?? 0) + item.cups);
  }
  return [...quantities].sort(([left], [right]) => left.localeCompare(right)).map(([name, cups]) => ({ name, cups }));
}

const sessions = {
  walk: { title: "Comfortable walk", action: "Example session · walk on a level route.",
    easier: "Shorten the route or take breaks.", progression: "The sample week can add another walk when comfortable." },
  chair: { title: "Chair-based movement", action: "Example session · seated arm reaches and gentle marching.",
    easier: "Use a smaller range of movement.", progression: "The sample week can introduce another short round." },
  indoor: { title: "Indoor movement break", action: "Example session · move at a comfortable pace in a clear space.",
    easier: "Use shorter intervals with breaks.", progression: "The sample week can add a separate movement break." },
} as const;

export function previewMovement(input: PlannerInput): Result<{
  session: (typeof sessions)[keyof typeof sessions]; days: number[]; source: string; exampleMinutes: number;
}> {
  const blocked = sharedBlock(input);
  if (blocked) return blocked;
  if (input.readiness !== "no_flags") return block("readiness");
  const key = input.equipment === "chair" ? "chair" : input.equipment === "outdoors" ? "walk" : "indoor";
  return preview({
    session: sessions[key], days: input.level === "active" ? [1, 3, 5] : [2, 5],
    exampleMinutes: input.level === "active" ? 10 : 5, source: plannerSources.movement,
  });
}
