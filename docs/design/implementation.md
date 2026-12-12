# Bearing interface design

The supplied [HTML guideline](bearing-design-guideline.html) is the visual source for all app screens moving forward. Keep tokens and reusable components in the frontend rather than styling each page independently.

## Tokens and components

- Page `#FFE8D6`, ink `#2E1A2F`, fog `#F8D9C4`, muted text `#66485E`.
- Perimenopause: Berry `#C2306B`, white text, triangle. Reproductive: Lagoon `#0E9AA7`, ink text, square. Adolescent: Sun `#F2B134`, ink text, circle.
- Petal `#F7B6C8` carries qualitative uncertainty. Palm `#3C9A5F` can mark a saved action; it must not imply medical clearance.
- Fraunces headings with soft/wonk axes, Figtree body; Georgia and Trebuchet MS fallbacks. Body text at least 16px, secondary metadata at least 13px. Sentence case, no decorative all-caps or monospace product labels.
- Flat surfaces and 12/8/6/4px corner hierarchy. Four-pixel spacing rhythm, 44px targets, visible 3px ink focus ring. Hard Sun press shadows only on controls. No gradients, soft shadows, stock imagery or sentimental motifs.
- Use inline geometric SVG for the logo, dial and 24px stroke icons. Reuse stage shapes as semantic exceptions to the circular-logo/dial rule.

Use one dominant stage field per view. Sun control shadows and the Petal uncertainty wedge are semantic accents required by the guideline; they are exceptions to its shorthand two-color limit, not permission for additional decorative color fields. Keep the page peach under dark device settings.

Fraunces and Figtree are bundled locally through Fontsource Variable rather than fetched from Google during use. The full Fraunces variable font preserves the SOFT and WONK axes. Font licenses ship in the frontend's public font-license directory. The supplied reference is preserved unchanged, including its original font links, but the product itself makes no external font request.

## Honest confidence and content

The current backend supplies confidence labels, not probability intervals. A Petal wedge may illustrate Low/Medium/High qualitatively; it must not be labelled a numerical uncertainty interval. A local abstention uses a neutral dial and plain explanation. Do not display a fake needle direction or Low label as if an estimate had been computed.

The guideline's sample dose, urgency and all-clear copy is not reviewed clinical content. Render the actual API result and pending-review state. A synthetic example remains visibly separate from local records. Imported data must never be presented as evidence for an unchanged built-in scenario.

Needle motion settles once on initial display and never loops. All motion respects `prefers-reduced-motion`. Dialogs or expanding details must support the keyboard; native disclosure and form controls are appropriate where they improve reliability.

Unavailable later-phase features are omitted or clearly described as future scope, rather than shown as working controls. Preserve this design system when adding the remaining personas and outputs.

Phase 4 reuses the same tokens for check-ins, prompt settings, PDF actions and persona context. Weekly topic selection chooses questions, not a stage. All example checkpoint controls are explicitly labelled invented. The synthetic urgent screen interrupts the stage/plan flow without impersonating a clinical detector. A visible footer carries the not-a-medical-device and disabled-screening statements throughout the app.

PDF summaries use the same peach, ink and embedded Fraunces/Figtree typography, with smaller print-appropriate text. Clinical review status remains visible on the PDF. They describe observed symptom-days rather than implied population frequency, and uncertainty/gap labels remain part of the chart and quality line.

Phase 5 places privacy controls above the profile details in a Fog panel. Download is the primary action. Deletion expands in place, names the record and moves focus to a required acknowledgement. A separate button confirms permanent removal. The empty timeline uses the neutral dial and one add-date action. The design reference's illustrative confidence wedge is omitted when no estimate exists.
