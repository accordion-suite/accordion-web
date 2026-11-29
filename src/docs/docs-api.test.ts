import assert from "node:assert/strict";
import { test } from "node:test";

import { NEW_DOCUMENT_PATH, templateDraftPath } from "./docs-api.ts";

test("a new document from a template opens as a draft", () => {
  assert.equal(templateDraftPath({ builtIn: "trip-plan" }), `${NEW_DOCUMENT_PATH}?template=trip-plan`);
  // A document's name rides along, so the draft has it before anything loads.
  const path = templateDraftPath({ document: "0193-ab", name: "Soup & bread" });
  const query = new URL(path, "http://localhost").searchParams;
  assert.equal(new URL(path, "http://localhost").pathname, NEW_DOCUMENT_PATH);
  assert.equal(query.get("from"), "0193-ab");
  assert.equal(query.get("name"), "Soup & bread");
});
