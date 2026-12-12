import type { CheckinCadence, Scenario } from "./api/types";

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
export const checkpointLabels = {
  starting: "First recorded start",
  growing: "First few intervals",
  full: "Full invented record",
};

export function supportsCheckpoints(scenario: Scenario) {
  return scenario === "hero" || scenario === "adolescent" || scenario === "reproductive_pcos";
}

export type LocalRoute = { kind: "local"; page: "home" | "timeline" | "profile" | "add" | "checkin"; method: CaptureMethod; cadence: CheckinCadence };
export type Route =
  | { kind: "welcome" | "setup" }
  | { kind: "example"; scenario: Scenario; page: "home" | "plan"; checkpoint: "starting" | "growing" | "full" }
  | LocalRoute;

export function readRoute(): Route {
  const [path, query] = window.location.hash.replace(/^#\/?/, "").split("?");
  const [kind, section, subsection] = path.split("/");
  if (kind === "setup") return { kind: "setup" };
  if (kind === "example") {
    const scenario = scenarios.find(([value]) => value === section)?.[0] ?? "hero";
    const checkpoint = new URLSearchParams(query).get("checkpoint");
    return { kind: "example", scenario, page: subsection === "plan" ? "plan" : "home",
      checkpoint: supportsCheckpoints(scenario) && (checkpoint === "starting" || checkpoint === "growing") ? checkpoint : "full" };
  }
  if (kind === "local") {
    const page = section === "timeline" || section === "profile" || section === "add" || section === "checkin" ? section : "home";
    const method = captureMethods.find(({ id }) => id === subsection)?.id ?? "date";
    const cadence = subsection === "daily" || subsection === "monthly" ? subsection : "weekly";
    return { kind: "local", page, method, cadence };
  }
  return { kind: "welcome" };
}
