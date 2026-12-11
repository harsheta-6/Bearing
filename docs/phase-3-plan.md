# Phase 3: interface and hero flow

The owner requested Phase 3, Sol and Luna delegation, use of the supplied design guideline throughout the app moving forward, and an evaluation stop. No staging, commits, pushes or publication. Start from the owner's clean `be5c420` checkpoint.

## Design source

The canonical supplied reference is [the Bearing design guideline](design/bearing-design-guideline.html). Treat its visual system as the product design basis. Illustrative clinical messages are examples, not reviewed rules or permission to enable clinical content. See [implementation guidance](design/implementation.md) for the decisions that preserve honest output.

## Work and ownership

1. Sol high reviews the blueprint, API and design reference (completed before implementation).
2. Luna creates the Vite/React/TypeScript scaffold, API client/types and shared design-token boilerplate. The primary agent handles dependency installation.
3. Sol builds the finished interface: welcome, consent/onboarding, home, stage explanations, evidence-backed demo plan, import mapping and confirmation, text proposals, recall and timeline.
4. The primary agent integrates the built interface with FastAPI, supplies structured mapping recovery, reviews the code and runs desktop/mobile browser QA. Fix observed problems before handoff.

## Interaction boundaries

- Welcome offers a labelled invented example and local profile setup. Do not imply an uploaded file changes a fixed demo scenario.
- Demo scenario switching uses only the existing closed enum. Every demo stage/plan stays visibly labelled invented and pending clinical review. Hormonal-medication switching must show low confidence from the actual response.
- Local onboarding uses supported API fields with consent, progress and why-we-ask copy. Capture declared status, never infer pregnancy or ask for unsupported sensitive data. Unknown/skip options must send valid values rather than invented defaults.
- Home prioritizes an actionable next step, then data maturity and the available result. Local abstention has a neutral dial and no invented estimate, clinical clearance or plan.
- CSV upload supports file bytes, detected mapping, corrected date mapping/order, quality report and editable/omittable proposals before confirmation. Stale/expired previews offer a new preview retaining the input. Saved counts come from the confirmation response, not proposal counts.
- Text and recall share explicit review/confirmation. Recall retains bounds. Timeline and gap review use actual stored events and derived intervals.
- Persist at most the active local profile UUID for resume, not notes, previews or health history in browser storage. Handle a missing profile gracefully. Demo actions do not write local health records.
- Do not add inert check-in, clinician-brief, profile-edit or privacy-delete controls that promise later-phase functionality.

## Acceptance

- A new visitor can reach the perimenopause demo stage and plan, expand why/other explanations, inspect evidence, and switch to the hormonal variant without assistance.
- A local visitor can consent, onboard, preview/confirm CSV, text and recalled dates, then inspect the actual timeline and maturity. No pre-confirm writes. Unknown CSV date headers are recoverable through explicit mapping.
- Responsive layouts work at 360/390px and desktop, with keyboard navigation, visible focus, accessible labels, reduced motion, no horizontal overflow, useful loading/error/empty states and at least 44px touch targets.
- Use qualitative dial widths only: no invented credible intervals or percentage scales. Use shape plus text for stage colors. No all-clear medical language while rules are inactive.
- TypeScript/build checks, meaningful backend integration checks and the existing suite pass. Built assets are served from the local FastAPI app without swallowing API/docs/health routes. Record actual browser findings and remaining limitations in the evaluation guide.
- Pause for owner evaluation after Phase 3. Phase 4 has not been authorized.
