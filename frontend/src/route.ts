import type { Scenario } from "./api/types";

export const scenarios: [Scenario, string][] = [
  ["hero", "Changing cycles"],
  ["hero_hormonal", "Changing cycles · Hormonal medication"],
  ["hero_copper", "Changing cycles · Copper IUD"],
  ["hero_vegan", "Changing cycles · Vegan"],
  ["reproductive_pcos", "Irregular cycles · Declared PCOS"],
  ["sparse", "A short, partly recalled record"],
  ["adolescent", "Adolescent record"],
  ["unknown_context", "Unknown context"],
  ["postmenopausal_bleeding", "Bleeding after periods stopped"],
  ["urgent_out_of_scope", "Simulated urgent cue"],
];

export const captureMethods = [
  { id: "date", label: "Single date", icon: "calendar" },
  { id: "csv", label: "Import CSV", icon: "file" },
  { id: "text", label: "Text note", icon: "text" },
  { id: "recall", label: "Remembered date", icon: "calendar" },
] as const;

export type CaptureMethod = typeof captureMethods[number]["id"];
export type LocalRoute = { kind: "local"; page: "home" | "timeline" | "profile" | "add"; method: CaptureMethod };
export type Route =
  | { kind: "welcome" | "setup" }
  | { kind: "example"; scenario: Scenario; page: "home" | "plan" }
  | LocalRoute;

export function readRoute(): Route {
  const [kind, section, subsection] = window.location.hash.replace(/^#\/?/, "").split("/");
  if (kind === "setup") return { kind: "setup" };
  if (kind === "example") {
    const match = scenarios.find(([value]) => value === section);
    return { kind: "example", scenario: match?.[0] ?? "hero", page: subsection === "plan" ? "plan" : "home" };
  }
  if (kind === "local") {
    const page = section === "timeline" || section === "profile" || section === "add" ? section : "home";
    const method = captureMethods.find(({ id }) => id === subsection)?.id ?? "date";
    return { kind: "local", page, method };
  }
  return { kind: "welcome" };
}
