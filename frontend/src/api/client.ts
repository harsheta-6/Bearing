import type {
  CandidateEvent,
  CheckinRequest,
  CheckinResponse,
  Confirmation,
  ConfirmationRequest,
  CsvDateMappingRequired,
  CsvPreviewRequest,
  CycleView,
  Event,
  GapResolutionRequest,
  InferenceRun,
  KnowledgeBaseEntry,
  LoggingPrompt,
  OnboardingRequest,
  Preview,
  Profile,
  PromptPreferences,
  ReadingContext,
  RecallBounds,
  Scenario,
  Timeline,
} from "./types";

export type ApiErrorDetail = string | string[] | Record<string, unknown> | null;

export class ApiError extends Error {
  readonly status: number;
  readonly detail: ApiErrorDetail;
  readonly csvDateMappingRequired: CsvDateMappingRequired | null;

  constructor(status: number, detail: ApiErrorDetail, fallbackMessage: string) {
    const message = detailMessage(detail) ?? fallbackMessage;
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.csvDateMappingRequired = isCsvDateMappingRequired(detail) ? detail : null;
  }
}

async function request<T>(path: string, init: RequestInit = {}, allowNull = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, null, "Bearing could not reach the local service. Check that it is running and try again.");
  }

  const contentType = response.headers.get("content-type") ?? "";
  let payload: unknown = null;
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      throw new ApiError(response.status, null, "Bearing couldn’t read the response. Try again.");
    }
  }

  if (!response.ok) {
    const detail = isRecord(payload) && "detail" in payload ? payload.detail : null;
    throw new ApiError(response.status, asApiErrorDetail(detail), `The local service returned ${response.status}.`);
  }

  if (payload === null && allowNull && contentType.includes("application/json")) return payload as T;
  if (payload === null) {
    throw new ApiError(response.status, null, "The local service returned an empty response.");
  }
  return payload as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asApiErrorDetail(value: unknown): ApiErrorDetail {
  if (typeof value === "string" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 4).map((item) => {
    if (typeof item === "string") return item;
    if (!isRecord(item) || typeof item.msg !== "string") return "Check the supplied fields.";
    const field = Array.isArray(item.loc) ? item.loc.at(-1) : undefined;
    const message = item.msg.replace(/^Value error, /, "");
    return typeof field === "string" && field !== "body" ? `${field.replaceAll("_", " ")}: ${message}` : message;
  });
  return isRecord(value) ? value : null;
}

function detailMessage(detail: ApiErrorDetail): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.join(" ");
  if (isRecord(detail) && typeof detail.message === "string") return detail.message;
  return null;
}

function isCsvDateMappingRequired(detail: ApiErrorDetail): detail is CsvDateMappingRequired {
  return isRecord(detail)
    && detail.code === "csv_date_mapping_required"
    && Array.isArray(detail.headers)
    && detail.headers.every((header) => typeof header === "string")
    && typeof detail.message === "string";
}

function json(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return { method, body: JSON.stringify(body), signal };
}

export function profilePath(id: string) {
  return `/api/users/${encodeURIComponent(id)}`;
}

export const api = {
  async exportProfile(id: string) {
    const document = await request<{ format: string; profile: { id: string } }>(`${profilePath(id)}/export`);
    if (document.format !== "bearing-local-v1" || document.profile?.id !== id) {
      throw new Error("Bearing couldn’t verify this export. Try again.");
    }
    return new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
  },
  async deleteProfile(id: string) {
    const response = await fetch(profilePath(id), {
      ...json("DELETE", { confirmation: "delete-local-profile" }),
      headers: { "Content-Type": "application/json" },
    });
    if (response.status === 404 && (await response.json()).detail === "unknown profile") return false;
    if (response.status !== 204) {
      throw new ApiError(response.status, null, "Bearing couldn’t confirm deletion.");
    }
    return true;
  },
  demo(scenario: Scenario, signal?: AbortSignal): Promise<InferenceRun> {
    return request("/api/demo/inference", json("POST", { scenario }, signal));
  },
  checkin(id: string, body: CheckinRequest): Promise<CheckinResponse> {
    return request(`${profilePath(id)}/checkins`, json("POST", body));
  },
  promptPreferences(id: string, signal?: AbortSignal): Promise<PromptPreferences> {
    return request(`${profilePath(id)}/prompt-preferences`, { signal });
  },
  savePromptPreferences(id: string, body: PromptPreferences): Promise<PromptPreferences> {
    return request(`${profilePath(id)}/prompt-preferences`, json("PUT", body));
  },
  nextPrompt(id: string, signal?: AbortSignal): Promise<LoggingPrompt | null> {
    return request(`${profilePath(id)}/prompts/next`, { method: "POST", signal }, true);
  },
  async dismissPrompt(id: string, prompt: LoggingPrompt): Promise<void> {
    const response = await fetch(`${profilePath(id)}/prompts/dismiss`, {
      ...json("POST", { kind: prompt.kind, period_key: prompt.period_key }),
      headers: { "Content-Type": "application/json" },
    });
    if (!response.ok) throw new ApiError(response.status, null, "The prompt could not be dismissed. Try again.");
  },
  onboard(body: OnboardingRequest): Promise<Profile> {
    return request("/api/users", json("POST", body));
  },
  completeProfile(id: string, body: OnboardingRequest): Promise<Profile> {
    return request(`${profilePath(id)}/profile`, json("PATCH", body));
  },
  profile(id: string, signal?: AbortSignal): Promise<Profile> {
    return request(profilePath(id), { signal });
  },
  timeline(id: string, signal?: AbortSignal): Promise<Timeline> {
    return request(`${profilePath(id)}/timeline`, { signal });
  },
  cycles(id: string, signal?: AbortSignal): Promise<CycleView[]> {
    return request(`${profilePath(id)}/cycles`, { signal });
  },
  reading(id: string, diet: string, pause: boolean, signal: AbortSignal): Promise<KnowledgeBaseEntry[]> {
    return request(`${profilePath(id)}/reading`, json("POST", {
      diet: diet || null, missed_with_training_or_restriction: pause,
    }, signal));
  },
  overview(id: string, signal?: AbortSignal): Promise<InferenceRun> {
    return request(`${profilePath(id)}/overview`, { signal });
  },
  readingContext(id: string, signal: AbortSignal): Promise<ReadingContext> {
    return request(`${profilePath(id)}/reading-context`, { signal });
  },
  saveReadingContext(id: string, diet: ReadingContext["diet"]): Promise<ReadingContext> {
    return request(`${profilePath(id)}/reading-context`, json("PUT", { diet }));
  },
  previewCsv(id: string, body: CsvPreviewRequest): Promise<Preview> {
    return request(`${profilePath(id)}/imports/csv/preview`, json("POST", body));
  },
  dateReadings(id: string, text: string): Promise<{ day: string; uncertainty_days: number }[]> {
    return request(`${profilePath(id)}/date-readings`, json("POST", { text }));
  },
  previewText(id: string, body: { text: string; date_order?: CsvPreviewRequest["date_order"]; regional_order?: CsvPreviewRequest["regional_order"] }): Promise<Preview> {
    return request(`${profilePath(id)}/imports/text/preview`, json("POST", body));
  },
  previewRecall(id: string, bounds: RecallBounds): Promise<Preview> {
    return request(`${profilePath(id)}/imports/recall/preview`, json("POST", bounds));
  },
  undoImport(id: string, preview: string): Promise<{ removed: number }> {
    return request(`${profilePath(id)}/imports/${preview}/undo`, json("POST", {}));
  },
  confirm(id: string, body: ConfirmationRequest): Promise<Confirmation> {
    return request(`${profilePath(id)}/imports/confirm`, json("POST", body));
  },
  logEvent(id: string, event: CandidateEvent): Promise<Event> {
    return request(`${profilePath(id)}/events`, json("POST", event));
  },
  correctEvent(id: string, eventId: string, event: CandidateEvent): Promise<Event> {
    return request(`${profilePath(id)}/events/${encodeURIComponent(eventId)}/corrections`, json("POST", event));
  },
  resolveGap(id: string, cycleId: string, body: GapResolutionRequest): Promise<CycleView[]> {
    return request(
      `${profilePath(id)}/cycles/${encodeURIComponent(cycleId)}/resolve`,
      json("POST", body),
    );
  },
};
