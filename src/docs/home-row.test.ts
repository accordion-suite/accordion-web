import assert from "node:assert/strict";
import { test } from "node:test";

import type { DocumentInfo, RecentTemplate, TemplatesView } from "./docs-api.ts";
import { homeRow } from "./home-row.ts";

const BUILT_IN = ["resume", "cover-letter", "letter", "meeting-notes", "project-proposal", "report", "recipe", "trip-plan"].map(
  (id) => ({ id, group: "personal" as const }),
);

function gallery(recent: RecentTemplate[]): TemplatesView {
  return { built_in: BUILT_IN, folder: null, yours: [], shared: [], recent };
}

const names = (templates: TemplatesView) =>
  homeRow(templates).map((template) => ("built_in" in template ? template.built_in.id : template.document.name));

test("the home row shows Docs' usual templates before any are used", () => {
  assert.deepEqual(names(gallery([])), ["resume", "letter", "meeting-notes", "project-proposal", "recipe"]);
});

test("templates used last come first, each once, and the row stays five long", () => {
  const plan = { id: "d1", name: "Weekly plan.html" } as DocumentInfo;
  const row = names(gallery([{ built_in: "trip-plan" }, { document: plan }, { built_in: "letter" }, { built_in: "gone" }]));
  assert.deepEqual(row, ["trip-plan", "Weekly plan.html", "letter", "resume", "meeting-notes"]);
});
