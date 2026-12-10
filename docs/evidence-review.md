# Phase 2 source checks

Checked on 2026-12-10. This is a research record, not qualified clinical sign-off. The machine-readable registry is `config/evidence_sources.yaml`; all records remain pending with no assigned qualified reviewer. No source establishes Bearing's model coefficients, age probabilities or clinical calibration.

| Source | Use and boundary |
| --- | --- |
| [STRAW+10 executive summary, Harlow et al., 2012](https://integration.sart.org/globalassets/_asrm/practice-guidance/practice-guidelines/pdf/executive-summary-of-the-straw.pdf) | Feature-definition reference; DOI 10.1016/j.fertnstert.2012.01.128. Consecutive differences of at least seven days require recurrence within ten cycles; the later-transition interval criterion is at least sixty days. Missing logs do not establish either pattern. |
| [NHS menopause symptoms](https://www.nhs.uk/conditions/menopause-and-perimenopause/symptoms/) | Medication-related limitations on interpreting cycle observations. Does not supply calibrated stage probabilities. |
| [NHS menopause lifestyle](https://www.nhs.uk/conditions/menopause-and-perimenopause/things-you-can-do/) | General educational candidates for the demo knowledge base; no personalized treatment claims. |
| [NHS heavy periods](https://www.nhs.uk/conditions/heavy-periods/) | Candidate review content; a product rule and its timing require separate sign-off. |
| [NHS period pain](https://www.nhs.uk/symptoms/period-pain/) | Education and escalation wording reference; urgent clinical assessment is not automatically equivalent to an emergency-services instruction. |
| [NHS postmenopausal bleeding](https://www.nhs.uk/symptoms/post-menopausal-bleeding/) | Resolves the blueprint's urgency conflict as a candidate for clinical review: bleeding needs assessment, but this page does not classify every instance as an emergency. |
| [WHO anaemia](https://www.who.int/news-room/fact-sheets/detail/anaemia) | General food-related education; does not justify diagnosing iron deficiency from symptoms. |
| [WHO physical activity](https://www.who.int/initiatives/behealthy/physical-activity/) | General movement education, with age-specific applicability. No calorie or body-weight targets are adopted. |

The original STRAW+10 publication was checked through the ASRM-hosted PDF. A search snippet from a different rendering showed an inconsistent inequality; the original publication controls the feature definition. ACOG and one NIH ODS page were inaccessible during this check and are not represented as verified content in the registry.

The STRAW+10 PCOS section limits the applicability of menstrual-cycle staging in that population. The blueprint's suggested numerical confounder discount is an engineering experiment, not a validated correction supplied by this publication. Any such demo adjustment must be described that way; ordinary profiles still abstain.

## Remaining dependencies

- A suitable reviewed population source and calibration method for age priors. Blueprint example probabilities are not imported as clinical parameters.
- Qualified review of each enabled clinical rule, all final recommendation wording and cautions, age-specific applicability, and out-of-scope messages.
- Independent clinical validation. Fitting and testing on generated trajectories demonstrates software behavior only.
- Appropriate local crisis-support routing before activating that pathway. No helpline or emergency number is guessed in this phase.

The ordinary-profile path must abstain until those dependencies are satisfied. A separate built-in synthetic demo can exercise the engine, with a visible simulation label and pending-review status. Demo outputs do not constitute review sign-off.
