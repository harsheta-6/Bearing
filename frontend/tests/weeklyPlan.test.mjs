import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("weekly plans render older cards alongside cards with myth checks", async () => {
  const server = await createServer({ server: { middlewareMode: true, ws: false } });
  try {
    const { ReadingLibrary, WeeklyPlan } = await server.ssrLoadModule("/src/views/Plan.tsx");
    const library = renderToStaticMarkup(createElement(ReadingLibrary, { id: "fictional" }));
    assert.deepEqual([...library.matchAll(/role="tab"[^>]*>([^<]+)</g)].map(match => match[1]),
      ["Food", "Movement", "What to watch", "Myths"]);
    assert.equal((library.match(/aria-selected="true"/g) ?? []).length, 1);
    const legacy = {
      id: "legacy", category: "food", title: "Try lentils", body: "Add lentils to lunch.",
      rationale: "Lentils supply fibre.", evidence_level: "general_wellness",
      source_citation: "https://www.nhs.uk/", cautions: [],
    };
    const current = {
      ...legacy, id: "current", category: "watch", title: "Read about sleep",
      checked_at: "2026-12-13",
      myths: [{
        question: "Does seed cycling help?", answer: "Evidence is limited.",
        url: "https://pubmed.ncbi.nlm.nih.gov/41018334/",
        strength: "Some evidence", checked_at: "2026-12-13",
      }],
    };
    const render = plan => renderToStaticMarkup(createElement(WeeklyPlan, {
      run: { scenario: "hero", result: { result_json: { top_stage: null } }, plan },
    }));

    const oldPage = render([legacy]);
    assert.match(oldPage, /Try lentils/);
    assert.match(oldPage, /Awaiting clinical review/);
    assert.doesNotMatch(oldPage, /Myth checks|Source checked/);

    const mixedPage = render([legacy, current]);
    assert.match(mixedPage, /Try lentils/);
    assert.match(mixedPage, /Read about sleep/);
    assert.match(mixedPage, /Myth checks/);
    assert.match(mixedPage, /Does seed cycling help/);
    assert.match(mixedPage, /Source checked/);
  } finally {
    await server.close();
  }
});
