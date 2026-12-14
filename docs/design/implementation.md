# Bearing interface design

The supplied [HTML guideline](bearing-design-guideline.html) is the visual source for all app screens moving forward. Keep tokens and reusable components in the frontend rather than styling each page independently.

## Tokens and components

- Page `#FFE8D6`, ink `#2E1A2F`, fog `#F8D9C4`, muted text `#66485E`.
- Perimenopause: Berry `#C2306B`, white text, triangle. Reproductive: Lagoon `#0E9AA7`, ink text, square. Adolescent: Sun `#F2B134`, ink text, circle.
- Petal `#F7B6C8` carries qualitative uncertainty. Palm `#3C9A5F` can mark a saved action; it must not imply medical clearance.
- Fraunces headings with soft/wonk axes, Figtree body; Georgia and Trebuchet MS fallbacks. Body text at least 16px, secondary metadata at least 13px. Sentence case, no decorative all-caps or monospace product labels.
- Flat surfaces and 12/8/6/4px corner hierarchy. Four-pixel spacing rhythm, 44px targets, visible 3px ink focus ring. Hard Sun press shadows only on controls. No gradients, soft shadows, stock imagery or sentimental motifs.
- Use inline geometric SVG for the logo, cycle strip and 24px stroke icons. Preserve the semantic stage shapes.

## Cycle history and uncertainty

The cycle strip replaces the dial and data meter in the interface. Use Lagoon and Berry for recorded lengths, arrows for comparisons and dashed grey outlines for uncertain intervals. Give each bar a day count and a start label. Use a hollow open marker when the next date is unknown. Provide a chronological text list for screen readers and allow keyboard scrolling on narrow screens. Mark the age band as illustrative and awaiting clinical review.

The guideline's sample dose, urgency and all-clear copy is not reviewed clinical content. Render the actual API result and pending-review state. A synthetic example remains visibly separate from local records. Imported data must never be presented as evidence for an unchanged built-in scenario.

All motion respects `prefers-reduced-motion`. Dialogs or expanding details must support the keyboard; native disclosure and form controls are appropriate where they improve reliability.

Omit unavailable controls. Use the same design system for new screens.

Check-ins, prompt settings, PDF actions and persona context share the same tokens. Weekly topic selection chooses questions, not a stage. All example checkpoint controls are explicitly labelled invented. Sample screens omit simulated clinical alerts. A legacy interrupted sample links back to the sample picker. A visible footer carries the not-a-medical-device and disabled-screening statements throughout the app.

PDF summaries use the same peach, ink and embedded Fraunces/Figtree typography, with smaller print-appropriate text. Clinical review status remains visible on the PDF. They describe observed symptom-days rather than implied population frequency, and uncertainty/gap labels remain part of the chart and quality line.

The profile screen places privacy controls above the profile details in a Fog panel. Download is the primary action. Deletion expands in place, names the record and moves focus to a required acknowledgement. A separate button confirms permanent removal. The empty timeline offers one add-date action.
