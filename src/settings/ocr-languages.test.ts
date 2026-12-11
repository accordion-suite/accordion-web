import assert from "node:assert/strict";
import { test } from "node:test";

import { LANGUAGE_NAMES, languageName } from "./ocr-languages.ts";

test("names every language the server offers once", () => {
  // Core's list in accordion-core's texts/ocr.rs has 123.
  assert.equal(Object.keys(LANGUAGE_NAMES).length, 123);
  const names = Object.values(LANGUAGE_NAMES);
  assert.equal(new Set(names).size, names.length);
  assert.equal(languageName("eng"), "English");
  // A language a newer server knows shows by its code.
  assert.equal(languageName("xyz"), "xyz");
});
