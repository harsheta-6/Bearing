# Bearing · Debugging a CSV preview

[Watch the screen recording](Bearing-CSV.mp4) · 45 seconds, with captions

One changed date decides whether Bearing offers two entries to save or blocks the whole preview. I used a fictional adult profile in local Chrome. The screenshots use a 390 × 844 touch viewport. No observations were saved.

| 1 · Valid row | 2 · Invalid date | 3 · Corrected preview |
| --- | --- | --- |
| ![One selected flow entry labelled Medium](valid.png) | ![CSV row 3 date error below Review entries](failing.png) | ![Two selected entries for February 27 and 28](corrected.png) |
| [Input](valid.csv) · Look under February 27. The CSV says **moderate**. The card says **Medium**. | [Failing input](failing.csv) · February 29 did not exist in 2025. The error references row 3 because the header counts. There is no partial save button. | [Correction](corrected.csv) · Only **29 → 28** changed. Both cards are ready for review. Saving still requires confirmation. |

## Follow one field

1. In **Today → Paste CSV**, [Review entries](../../mobile/src/Logging.tsx#L188) passes the text to the CSV parser. React only sets the proposed entries after the function returns.
2. [previewCsv](../../mobile/src/imports.ts#L46) copies the date into `event_date` and the raw flow into `payload_json.level`.
3. [validateObservation](../../packages/bearing-core/src/validation.ts#L39) checks the calendar date and profile bounds before checking flow. The [flow mapping](../../packages/bearing-core/src/validation.ts#L6) converts `moderate` to `medium`. [React formats the label](../../mobile/src/Logging.tsx#L22) as **Medium**. My first browser check looked for the lowercase data value. I changed the UI assertion and kept the lowercase check in the regression test.
4. The invalid date passes the YYYY-MM-DD shape check but fails the [exact calendar check](../../packages/bearing-core/src/validation.ts#L19). The CSV parser adds the row number and throws. The generic range message alone cannot distinguish an impossible date from a future one. Changing only the day isolates the cause.

## Reproduce

Run `npm run web` from the repository root. Use birth month `1997-05`, skip the remaining questions and create a fictional profile. Paste the linked inputs in order. Choose **Review entries** each time and **Back to text** after the first preview.

**Prediction and result** · One entry, then a row 3 error, then two entries. All three matched. [Regression test](../../mobile/test/workspace.test.mjs#L112) · [Recorded test result](result.txt)
