# Bearing scope

Bearing is a local prototype for reviewing invented period and symptom records. It supports three example histories covering adolescence, reproductive years and perimenopause. Users can also build a separate local timeline from individual dates, recalled ranges, CSV files, dated notes and check-ins.

## What the app can show

- **Local profiles** show saved observations, gaps, source quality, the cycle strip, optional logging prompts and a one-page PDF. They can be exported as JSON or deleted.
- **Invented examples** use fixed histories to demonstrate stage estimates, uncertainty, explanations and weekly plans. Simulated alerts are confined to these examples.
- **Clinical limits** apply throughout. Qualified review is pending. The app provides no diagnosis, medication advice or real-time emergency screening. It does not collect height, weight or sexual history or set calorie or weight targets.

## Eligibility

Age is calculated from the declared date of birth. The app does not save a profile for anyone under 13. Ages 13–17 use adolescent safeguards.

Pregnancy status comes from the user. Declared pregnancy, postpartum, breastfeeding, periods that have not started or have stopped for at least 12 months, hysterectomy and oophorectomy lead to an out-of-scope screen. Saved profiles retain access to export and deletion.

## How dates are counted

A completed cycle is the interval between two starts. A single start contributes no completed interval. The app flags gaps longer than 45 days for review. This is an engineering setting. The app does not classify a gap as medically abnormal.

The cycle strip compares the latest completed cycle with up to six prior confirmed lengths. Personal comparisons start at three confirmed cycles. Unknown gaps and intervals with approximate dates are excluded. The newest local start gets an open marker until another start supplies its length. Illustrative age bands are display references only and await clinical review.

An eligible interval contributes one effective cycle, or half a cycle if either endpoint includes recall. Unconfirmed gaps contribute zero. The internal model uses the latest 12 completed interval positions.

| Level | Effective cycles |
| --- | --- |
| L0 | Below 2 |
| L1 | 2 to below 3 |
| L2 | 3 to below 6 |
| L3 | 6 or more |

These levels stay internal. A high count cannot enable a personal stage estimate. See [model details](model.md) for how the invented examples use these levels.

## Data boundaries

Previewing an import does not save observations. Confirmation validates the selected proposals again. Corrections preserve earlier events through `supersedes_id`. Whole-profile deletion overrides this history.

The demo has no accounts, shared records, external model service, wearable integration or native mobile app. Use invented records only. See [data lifecycle](architecture.md#data-lifecycle) and the [clinical review register](clinical-review.md).
