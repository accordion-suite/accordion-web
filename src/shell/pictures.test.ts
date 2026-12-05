import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { PRESETS, initialOf, isPreset, pictureSource } from "./pictures.ts";

const url = (preset: string) => `/app/${preset}.svg`;

test("a person's picture is a preset, an upload, or their initial", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(pictureSource(id, { preset: "fox" }, url), "/app/fox.svg");
  assert.equal(pictureSource(id, { version: "a1b2" }, url), `/api/pictures/${id}?v=a1b2`);
  assert.equal(pictureSource(id, undefined, url), null);
  // A preset from a newer server shows the initial.
  assert.equal(pictureSource(id, { preset: "dragon" }, url), null);
  assert.equal(isPreset("Fox"), false);
});

test("initials", () => {
  assert.equal(initialOf("  alex Kim"), "A");
  assert.equal(initialOf("élodie"), "É");
  assert.equal(initialOf(""), "?");
});

test("every preset has its picture", () => {
  for (const preset of PRESETS) assert.ok(existsSync(join(process.cwd(), "src", "pictures", `${preset}.svg`)), preset);
});
