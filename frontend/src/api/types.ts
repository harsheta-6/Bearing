export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type Scenario =
  | "hero"
  | "hero_hormonal"
  | "hero_copper"
  | "reproductive_pcos"
  | "sparse"
  | "adolescent"
  | "urgent_out_of_scope"
  | "postmenopausal_bleeding"
  | "unknown_context"
  | "hero_vegan";

export type Stage = "adolescent" | "reproductive" | "perimenopause";
export type Source = "logged_same_day" | "logged_late" | "imported" | "extracted_text" | "recalled";
export type DateOrder = "auto" | "day_first" | "month_first";
export type CsvShape = "auto" | "starts" | "daily" | "wide";

export interface User {
  id: string;
  nickname: string;
  dob: string;
  adolescent_mode: boolean;
  consent_version: string;
  consent_at: string;
}

export interface UserContext {
  id: string;
  user_id: string;
  kind: string;
  value_json: JsonValue;
  valid_from: string;
  valid_to: string | null;
  source: "onboarding" | "profile_update" | "checkin" | "imported";
}

export interface Profile {
  user: User | null;
  age: number;
  scope_status: "eligible" | "out_of_scope";
  scope_reasons: string[];
  reliability_hints: string[];
  contexts: UserContext[];
}

export interface CandidateEvent {
  type: "period_start" | "period_end" | "flow" | "symptom" | "checkin" | "note";
  event_date: string;
  date_uncertainty_days?: number;
  payload_json?: Record<string, JsonValue>;
}

export interface Event extends CandidateEvent {
  id: string;
  user_id: string;
  date_uncertainty_days: number;
  payload_json: Record<string, JsonValue>;
  source: Source;
  quality_weight: number;
  batch_id: string | null;
  supersedes_id: string | null;
  recorded_at: string;
}

export interface QualityIssue {
  [key: string]: JsonValue;
}

export interface QualityReport {
  rows_read: number;
  rows_ok: number;
  dupes_removed: number;
  flagged: number;
  rejected: number;
  issues: QualityIssue[];
}

export interface Proposal {
  hint: string;
  alternatives: CandidateEvent[];
  id: number;
  row: number;
  event: CandidateEvent;
}

export interface Preview {
  id: string;
  source: Source;
  as_of_date: string;
  report: QualityReport;
  proposed_events: Proposal[];
  csv_shape: "starts" | "daily" | "wide" | null;
  encoding: string | null;
  delimiter: string | null;
  headers: string[];
  mapping: Record<string, string>;
  derived_start_dates: string[];
}

export type Confirmation = {
  preview_id: string;
  events: Event[];
  report: QualityReport;
  batch: ImportBatch | null;
};

export interface ImportBatch {
  id: string;
  user_id: string;
  filename: string;
  mapping_json: Record<string, string>;
  quality_report_json: QualityReport;
  imported_at: string;
}

export interface Timeline {
  events: Event[];
  starts: StartBoundary[];
}

export interface StartBoundary {
  date: string;
  anchor_event_id: string;
  event_ids: string[];
  from_flow: boolean;
  sources: Source[];
  quality_weight: number;
  date_uncertainty_days: number;
}

export interface CycleView {
  answered_unknown: boolean;
  id: string;
  user_id: string;
  start_event_id: string;
  next_start_event_id: string;
  start_date: string;
  next_start_date: string;
  length_days: number;
  period_days: number | null;
  quality_weight: number;
  gap_status: "confirmed" | "unconfirmed" | "skipped_confirmed";
  eligible: boolean;
  flags: string[];
}

export interface Contribution {
  feature: string;
  value: number;
  effect: number;
  text: string;
}

export interface InferenceOutput {
  contract_version: "1.0.0";
  status: "estimated" | "insufficient_data" | "out_of_scope" | "urgent_interrupt";
  stage_probs: Partial<Record<Stage, number>>;
  top_stage: Stage | null;
  confidence: "low" | "medium" | "high" | null;
  maturity: "L0" | "L1" | "L2" | "L3";
  contributions: Contribution[];
  confounders_applied: string[];
  what_would_help: string[];
  model_version: string;
  limitations: string[];
  gate_reason: string | null;
}

export interface FeatureSnapshot {
  id: string;
  user_id: string;
  computed_at: string;
  as_of_date: string;
  window_cycles: number;
  features_json: Record<string, JsonValue>;
  input_event_ids: string[];
  config_version: string;
}

export interface InferenceResult {
  id: string;
  user_id: string;
  snapshot_id: string;
  created_at: string;
  result_json: InferenceOutput;
}

export interface Myth {
  question: string;
  answer: string;
  url: string;
  additional: string | null;
  strength: string;
  checked_at: string;
}

export type ReadingContext = {
  diet: "vegan" | "vegetarian" | "omnivore" | null;
  answered: boolean;
};

export interface KnowledgeBaseEntry {
  matched_because?: string | null;
  observation_days?: string[];
  observation_groups?: { label: string; dates: string[] }[];
  timing_note?: string | null;
  history_note?: string | null;
  observation_note?: string | null;
  evidence?: {
    title: string;
    kind: string;
    section: string;
    finding: string;
    limitation: string;
  } | null;
  myths?: Myth[];
  additional_source?: string | null;
  source_status?: "source_checked" | "clinician_approved";
  checked_at?: string;
  reviewer?: string | null;
  reviewed_at?: string | null;
  id: string;
  category: "food" | "movement" | "watch";
  title: string;
  body: string;
  rationale: string;
  stage_tags: Stage[];
  symptom_triggers: string[];
  evidence_level: "guideline_backed" | "emerging_evidence" | "general_wellness";
  source_citation: string;
  cautions: string[];
  dietary_tags: string[];
  min_age: number;
  max_age: number | null;
  adolescent_safe: boolean;
  review_status: "pending" | "reviewed";
  enabled: boolean;
}

export interface Alert {
  id: string;
  user_id: string;
  rule_id: string;
  level: "seek_care_now" | "see_doctor_soon" | "mention_at_checkup" | "none";
  evidence_json: Record<string, JsonValue>;
  shown_at: string;
  acknowledged_at: string | null;
}

export interface InferenceRun {
  synthetic: boolean;
  scenario: Scenario | null;
  decision_context: {
    title: string; observation: string; boundary: string; trusted_adult: boolean;
    source_citations: string[]; review_status: "pending";
  } | null;
  snapshot: FeatureSnapshot;
  result: InferenceResult;
  model: {
    age_log_odds_offset: number;
    evidence_log_odds: number;
    total_log_odds: number;
    artifact_digest: string;
    evidence_gate: "prior_only" | "adjusted_features";
    probability_margin: number;
    confidence_basis: Record<string, "low" | "medium" | "high">;
  } | null;
  plan: KnowledgeBaseEntry[];
  alerts: Alert[];
  config_digest: string;
}

export interface OnboardingRequest {
  consent: boolean;
  consent_version: string;
  nickname: string;
  dob: string;
  period_status?: "menstruating" | "not_started" | "stopped_12_months" | "unknown";
  last_period_start?: string | null;
  pregnancy_status?: "not_pregnant" | "pregnant" | "breastfeeding" | "postpartum" | "unknown";
  medication_context?: Array<"none" | "unknown" | "hormonal_contraception" | "hormone_therapy" | "copper_iud" | "recent_hormonal_stop">;
  surgery_context?: Array<"hysterectomy" | "oophorectomy">;
  condition_context?: Array<"pcos" | "thyroid_condition">;
}

export type CheckinCadence = "daily" | "weekly" | "monthly";
export type CheckinModule = "general" | "changes" | "teen" | "cycles";
export interface CheckinRequest {
  request_id: string; event_date: string; cadence: CheckinCadence; module: CheckinModule;
  answers: Record<string, number>; symptoms: Array<{ name: string; severity: number }>;
  flow: string | null; reviewed_dates: boolean;
}
export interface CheckinResponse {
  request_id: string; events: Event[]; clinical_assessment: "disabled_pending_review";
}
export interface PromptPreferences { enabled: boolean; weekday: number; weekly_cap: number }
export interface LoggingPrompt {
  kind: "period" | "weekly" | "monthly"; title: string; reason: string; href: string;
  period_key: string; window_start: string | null; window_end: string | null;
}

export interface CsvPreviewRequest {
  filename: string;
  text?: string;
  base64_data?: string;
  date_order?: DateOrder;
  regional_order?: DateOrder;
  shape?: CsvShape;
  mapping?: Record<string, string> | null;
  flow_scale?: "0-4" | "0-3";
  as_of_date?: string | null;
}

export interface RecallBounds {
  earliest_date: string;
  latest_date: string;
  notes?: string | null;
}

export interface ConfirmationRequest {
  preview_id: string;
  confirmed: true;
  edits?: Record<number, CandidateEvent | null>;
}

export type GapResolutionRequest =
  | { resolution: "skipped_confirmed" | "unknown" }
  | { missing_start_date: string };

export type CsvDateMappingRequired = {
  code: "csv_date_mapping_required";
  guesses?: Record<string, string>;
  headers: string[];
  message: string;
};
