# Clinical review register

All clinical reviews below are **pending**. No qualified reviewer has been assigned. Clinical features remain disabled for local profiles.

Source checks are recorded in [the evidence review](evidence-review.md), including eight primary references. Source research and qualified review are distinct tasks: research has progressed, while clinical sign-off remains pending. Ordinary profiles must not receive an estimate or pending clinical rules/recommendations. Closed synthetic scenarios may demonstrate those code paths, explicitly labelled as simulations.

| ID | Content to verify | Source lead from blueprint | Review requirement |
| --- | --- | --- | --- |
| C01 | Adolescent cycle/duration norms and time since menarche | ACOG menstrual cycle vital-sign guidance | Qualified reviewer, exact population and wording |
| C02 | Reproductive cycle length, variability and duration | FIGO terminology | Verify current source and thresholds |
| C03 | Persistent cycle differences and confirmed long intervals | STRAW+10 | Exact definitions and applicability |
| C04 | Age-prior probabilities and calibration | SWAN or appropriate cohort | Population limits; no invented probabilities |
| C05 | Hormonal medication and confounder adjustments | Appropriate clinical guidelines | Gating, unknown-status handling, confidence cap |
| C06 | Bleeding, fainting, dizziness, chest symptoms, severe pain, pregnancy-related candidates | Appendix A is not a source | Review each trigger, urgency and plain-language message |
| C07 | Bleeding after 12+ months without periods | Blueprint sections 7.2 and Appendix A conflict | Resolve prompt-review vs urgent-interrupt wording |
| C08 | Mental-health crisis input handling | Locally appropriate reviewed resources | Routing, jurisdiction and safe wording |
| C09 | PCOS/endometriosis-type pattern language and escalation | Current relevant guidelines | No diagnosis, contraindications and differentials |
| C10 | Each food, movement and watch item | Guideline/evidence source per entry | Evidence tag, rationale, cautions and age safety |
| C11 | Clinician brief questions and tests-to-discuss wording | Appropriate reviewed guidance | No test orders or medication instructions |
| C12 | Out-of-scope messages and under-18 safeguards | Appropriate age-specific guidance | Supportive language and safeguarding review |
| C13 | Synthetic distribution parameters | Published cohort/distribution sources | Provenance and demographic limitations |

## Sign-off record for each activated item

Record exact content/version, source URL/DOI, cited passage or section, population, reviewer identity/qualification, decision, reviewed date and limitations. Unverified entries stay disabled. A citation alone is not qualified review. A software test passing is not clinical review.

The [content audit](content-audit.md) covers the educational library, seven myth checks, 16 archived drafts and candidate rules. All 66 educational entries still need qualified review. C01–C13 remain open. The [synthetic evaluation](evaluation.md) provides no clinical validation.

## Reviewer package

Generate the spreadsheet-ready CSV with the next-steps plan available locally.

```powershell
.\.venv\Scripts\python.exe -m scripts.export_review_package --plan ../Bearing_Next_Steps_Plan.md
```

The export contains catalog entries, myth checks, sample rule fixtures, illustrative bands, and proposed guidance and thresholds. It contains no local profile records. The decision columns are blank. Ask a gynaecologist or adolescent-medicine clinician, a menopause-trained clinician and a registered dietitian to check the material in their scope.

For each assigned row, review source accuracy, suitability by age and condition, cautions, and potential for harm. Choose Approved, Approved with changes, or Remove. Record the reviewer name, role, date and any changes. Recheck changed wording before release.
