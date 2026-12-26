export const fixtureSchemaVersion = 1;
export { dateReadings, inferDateOrder } from "./dates.ts";
export { activeEvents, createCorrection, deriveStarts, deriveCycles, observationIdentity } from "./cycles.ts";
export { parseNotes } from "./notes.ts";
export { matchReading } from "./reading.ts";
export { evidenceFor, nextContextQuestion } from "./week.ts";
export type { ContextQuestion, ReadingCard, WeekContext } from "./week.ts";
export { allergens, plannerSources, profilePlanGate, previewMeals, previewMovement, recipeMatches, shoppingList, swapMeal } from "./planner.ts";
export type { Allergen, PlannerInput, Recipe } from "./planner.ts";
export { validateObservation } from "./validation.ts";
export type { Event, Observation, GapPair } from "./cycles.ts";
export type { NoteProposal } from "./notes.ts";
export type { ReadingOptions } from "./reading.ts";

export type DateOrder = "auto" | "day_first" | "month_first";

export interface DateReading {
  day: string;
  score: number;
  kind: string;
  uncertainty_days: number;
}

export interface DateFixture {
  input: string;
  order: DateOrder;
  expected: DateReading[];
}
