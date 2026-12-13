# Content and source audit

Checked 12 December 2026. All clinical items remain pending. No qualified reviewer has signed off. The [review register](clinical-review.md) tracks C01–C13. The source registry retains its original check dates. This page records the subsequent source checks and remaining decisions.

## Educational library

The [active catalog](../config/library.yaml) contains 66 entries and seven myth checks. Source checks on 13 December 2026 used public guidance, research abstracts and fact sheets, including indexed excerpts where full pages were unavailable. These checks establish traceability only. A clinician or dietitian still needs to review the claims, age and diet filters, cautions and topic matching.

| Topic | References and limits |
| --- | --- |
| Iron and bleeding | [NIH iron fact sheet](https://ods.od.nih.gov/factsheets/iron-consumer/) and [NHS heavy periods](https://www.nhs.uk/conditions/heavy-periods/). Matching records never establishes a deficiency. |
| Bones and activity | [NIH calcium](https://ods.od.nih.gov/factsheets/Calcium-Consumer/), [NIH vitamin D](https://ods.od.nih.gov/factsheets/VitaminD-Consumer/) and [WHO activity guidance](https://www.who.int/europe/publications/i/item/9789240014886). Practical examples still require review for individual suitability. |
| Pain and PCOS | [Cochrane exercise review](https://www.cochrane.org/evidence/CD004142_exercise-dysmenorrhoea) and [international PCOS guideline](https://pmc.ncbi.nlm.nih.gov/articles/PMC10505534/). PCOS is declared only. |
| Sleep and temperature | [CDC sleep habits](https://www.cdc.gov/sleep/about/index.html) and [NHS menopause self-care](https://www.nhs.uk/conditions/menopause-and-perimenopause/things-you-can-do/). These sources do not validate any individual trigger. |
| Training and missed periods | [NHS missed periods](https://www.nhs.uk/symptoms/missed-or-late-periods/) and [AAP sports education](https://www.healthychildren.org/english/health-issues/injuries-emergencies/sports-injuries/pages/female-athlete-triad.aspx). The filter uses explicit information only. |

The catalog groups 14 adolescent, 17 reproductive, 18 midlife and 17 shared entries. Each card carries its own source and check date. Strong indicates guideline support, Some evidence indicates limited research, and Common advice covers practical suggestions without a direct trial of the particular action. Myth labels describe the basis for the explanation, not an endorsement of the claim. The catalog includes direct links for all seven questions.

## Archived draft knowledge base

All 16 entries in `config/demo_kb.yaml` are retained as hidden drafts and excluded from both local and example selection. The evidence tag describes the basis of the general idea. It does not validate the trigger, ordering, quantity, age filter, wording or personal suitability.

| Source and section checked | Demo entry IDs | Findings and review needs |
| --- | --- | --- |
| [WHO anaemia](https://www.who.int/news-room/fact-sheets/detail/anaemia), prevention and treatment | `beans_for_iron`, `vitamin_c_produce`, `iron_food_variety_omnivore`, `dark_leafy_greens_iron` | Food examples and absorption rationale have general support. Tiredness alone cannot provide an individual assessment. Check age, allergies and dietary applicability. |
| [NHS menopause self-care](https://www.nhs.uk/conditions/menopause-and-perimenopause/things-you-can-do/), lifestyle, bone health and night sweats | `yogurt_calcium`, `calcium_leafy_greens`, `relaxation_routine`, `keep_sleep_routine`, `cool_room_for_night_sweats` | General calcium, relaxation, sleep and cooling ideas are traceable. Personal response and any dose or schedule require separate evidence. |
| [WHO physical activity](https://www.who.int/initiatives/behealthy/physical-activity/), age groups | `gentle_walk`, `regular_strength`, `move_in_a_way_you_like` | General movement and strength context only. Activity choices are illustrative. Check ability, cautions and age-specific language. |
| [NHS period pain](https://www.nhs.uk/symptoms/period-pain/), self-care and contact guidance | `gentle_period_movement`, `note_period_pain_impact` | Supports gentle activity and attention to disruption. Keeping a diary is a product suggestion. No diagnostic conclusion follows. |
| [NHS heavy periods](https://www.nhs.uk/conditions/heavy-periods/), effect on daily life | `notice_heavy_period_impact` | A prompt to record disruption is distinct from inferring heavy bleeding from fatigue. Review the broad tiredness trigger before any activation. |
| [NHS menopause symptoms](https://www.nhs.uk/conditions/menopause-and-perimenopause/symptoms/), sleep and temperature changes | `observe_symptom_patterns` | Background for the symptoms. The diary suggestion and observation window are design choices. |

## Rules and norms

| Candidate | Source check and disposition |
| --- | --- |
| `synthetic_precedence_interrupt` | Invented control-flow test only. There is no symptom detector, real emergency instruction or source for an artificial cue. Keep it separate from clinical alerts. |
| `bleeding_after_declared_stop` | [NHS postmenopausal bleeding](https://www.nhs.uk/symptoms/post-menopausal-bleeding/) supports a GP assessment. The app's declared stop cannot establish the cause. The timing label and eligibility need review under C07. |
| `heavy_flow_affects_daily_life` | [NHS heavy periods](https://www.nhs.uk/conditions/heavy-periods/) describes disruption as a reason for a GP discussion. The example uses a fixed impact cue. Review adolescent applicability and timing. |
| `unusually_severe_pain_unrelieved` | [NHS period pain](https://www.nhs.uk/symptoms/period-pain/) gives urgent contact guidance in a specific pain and relief context. The generic demo category “soon” loses that distinction. No closed persona sets this cue. Keep it disabled until a reviewer resolves the predicate, severity, jurisdiction and wording. |
| C01 and C02 | [ACOG Committee Opinion 651](https://pubmed.ncbi.nlm.nih.gov/26595586/) and [FIGO 2018 revisions](https://pubmed.ncbi.nlm.nih.gov/30198563/) identified as bibliographic leads only. Verify current guidance, age, time since first period and applicable definitions with a qualified reviewer. No normality flags are enabled. |
| C03–C05 and C09 | [STRAW+10](https://integration.sart.org/globalassets/_asrm/practice-guidance/practice-guidelines/pdf/executive-summary-of-the-straw.pdf), transition stages and PCOS sections, informs the recurring seven-day difference and 60-day interval features. The paper limits cycle staging in PCOS. The invented PCOS profile now links to this limitation. The [NHS contraception section](https://www.nhs.uk/conditions/menopause-and-perimenopause/symptoms/) supports caution. Neither source validates the fitted offsets, multipliers or confidence levels. |

## Product copy and tests

- Welcome, consent, profile, imports and timeline distinguish local records, unsaved previews, confirmed events and the separately invented examples. Setup explains local retention. The timeline treats a gap as a question about missing data.
- Check-ins and logging prompts describe recording only. The weekly prompt can appear after the chosen day, so its copy no longer claims today must be that day. No app-authored teen plan uses restriction, calorie or body-size goals. The optional trusted-adult prompt remains visible.
- Overview, explanations, plans, example alerts and summaries distinguish invented scores from personal records. Local explanations no longer describe changes to a nonexistent score. Plan review status is visible before opening individual items. The PDF asks general questions and reports observations. C11 and C12 still require qualified wording and safeguarding review.
- `tests/test_privacy_and_evaluation.py` screens selected unsafe phrases in TSX, knowledge entries, rule messages and all closed scenario responses. This check cannot establish clinical safety, cover arbitrary user-entered text or assess every wording variant. No local emergency or crisis screening is available. No sign-off, clinical validation or publication is implied.
