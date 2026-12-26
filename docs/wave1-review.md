# Wave 1 clinical review

Open the [review worksheet](wave1-review.csv) to review 57 education items and four disabled red-flag candidates. It contains public evidence references, applicability, claim fingerprints, and blank fields for a reviewer’s decision. Use a separate copy for completed reviews.

## Scope

Wave 1 covers heavy bleeding and iron, period pain, irregular or missed periods, declared PCOS, premenstrual symptom diaries, sleep, fatigue, mood, midlife symptoms, and contraceptive bleeding. The cards are source-checked education awaiting qualified clinical review. Personal plans remain gated.

| Topic | What to review |
| --- | --- |
| Heavy bleeding and pain | Verify the questions about timing and daily impact. Confirm when overlapping observations should change educational wording. |
| Missed periods and PCOS | Check that the record distinguishes a declared diagnosis from an irregular cycle or an unrecorded date. |
| Premenstrual diary | The match uses rated observations logged on the same day in the seven days before at least two exact starts from comparable completed cycles. It excludes intervals with unresolved or explicitly skipped gaps and suppresses the timing match when hormonal contraception is declared. Check this descriptive query, sparse-record handling, and the distinction between a diary prompt and a clinical assessment. |
| Sleep, fatigue, mood and midlife | Check how timing, age eligibility, and overlapping observations affect relevance. Review language for unintended claims about causation or life stage. |
| Contraception | Compare the hormonal and copper IUD cards. Verify that both require declared context plus a recent bleeding observation and that the text makes no recommendation to change a method. |
| Red-flag candidates | Confirm the population, data requirements, missing-data response, local routing, escalation wording, and verification needed before approval. Candidate entries have no executable predicate. |

## Review and sign-off

For each row, verify the claim against the linked source and record the decision, required changes, reviewer role, and review date. Record evidence about applicability and exclusions in the review copy. A decision in a spreadsheet does not change runtime behavior. Clinical changes require separate implementation and verification after sign-off.

```powershell
.\.venv\Scripts\python.exe -m scripts.check_claim_ledger
.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check
.\.venv\Scripts\python.exe -m scripts.export_wave1_review --check
npm.cmd test --workspace bearing-core
```

The fictional matrix checks content selection across ages, diets, logs, and declared context. Source and artifact checks establish provenance and reproducibility. Qualified review and real-world validation remain pending.
