import type { CheckinCadence, Scenario } from "./api/types";

export const scenarios: [Scenario, string][] = [
  ["adolescent", "Sam, 15 · Heavy periods and tiredness"],
  ["reproductive_pcos", "Mira · Irregular cycles with declared PCOS"],
  ["hero", "Leena · Changing cycles and interrupted sleep"],
];

export const captureMethods = [
  { id: "date", label: "Period start", icon: "calendar" },
  { id: "csv", label: "Import CSV", icon: "file" },
  { id: "text", label: "Write a note", icon: "text" },
  { id: "recall", label: "Remembered date", icon: "calendar" },
] as const;

export type CaptureMethod = typeof captureMethods[number]["id"];
export type LocalRoute = { kind: "local"; page: "home" | "timeline" | "suggestions" | "profile" | "add" | "checkin"; method: CaptureMethod; cadence: CheckinCadence };
export type Route =
  | { kind: "welcome" | "setup" }
  | { kind: "example"; scenario: Scenario; page: "home" | "plan" }
  | LocalRoute;

export function readRoute(): Route {
  const [path] = window.location.hash.replace(/^#\/?/, "").split("?");
  const [kind, section, subsection] = path.split("/");
  if (kind === "setup") return { kind: "setup" };
  if (kind === "example") {
    const scenario = scenarios.find(([value]) => value === section)?.[0] ?? "hero";
    return { kind: "example", scenario, page: subsection === "plan" ? "plan" : "home" };
  }
  if (kind === "local") {
    const page = section === "timeline" || section === "suggestions" || section === "profile" || section === "add" || section === "checkin" ? section : "home";
    const method = captureMethods.find(({ id }) => id === subsection)?.id ?? "date";
    const cadence = subsection === "daily" || subsection === "monthly" ? subsection : "weekly";
    return { kind: "local", page, method, cadence };
  }
  return { kind: "welcome" };
}
