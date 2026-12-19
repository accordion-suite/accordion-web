import assert from "node:assert/strict";
import { test } from "node:test";

import "./messages.ts";
import { homeKeyReader, homeShortcuts } from "./home-keys.ts";

const press = (key: string, more: Partial<KeyboardEvent> = {}) => ({
  key,
  code: more.code ?? (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : ""),
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...more,
});

test("Drive's two-key shortcuts", () => {
  const read = homeKeyReader();
  assert.equal(read(press("Alt")), null);
  assert.equal(read(press("c", { altKey: true }), 0), null);
  assert.equal(read(press("d"), 100), "newDocument");
  assert.equal(read(press("ç", { altKey: true, code: "KeyC" }), 200), null);
  assert.equal(read(press("f"), 300), "newFolder");
  assert.equal(read(press("g", { altKey: true }), 400), null);
  assert.equal(read(press("i"), 500), "documents");
  assert.equal(read(press("v", { altKey: true }), 600), null);
  assert.equal(read(press("l"), 700), "layout");
  // Too late for the second key.
  assert.equal(read(press("g", { altKey: true }), 1000), null);
  assert.equal(read(press("n"), 4000), null);
  // A second key that isn't one does nothing, and the next key is its own.
  assert.equal(read(press("c", { altKey: true }), 5000), null);
  assert.equal(read(press("x"), 5100), null);
  assert.equal(read(press("/"), 5200), "search");
});

test("keys for the document with the focus", () => {
  const read = homeKeyReader();
  assert.equal(read(press("F2")), "rename");
  assert.equal(read(press("Delete")), "trash");
  assert.equal(read(press("#", { shiftKey: true })), "trash");
  assert.equal(read(press("F10", { shiftKey: true })), "menu");
  assert.equal(read(press("a", { altKey: true })), "menu");
  assert.equal(read(press("m", { ctrlKey: true, altKey: true })), "move");
  assert.equal(read(press("z", { ctrlKey: true })), "undo");
  assert.equal(read(press("/", { ctrlKey: true })), "help");
  assert.equal(read(press("?", { shiftKey: true })), "help");
  assert.deepEqual(read(press("ArrowLeft")), { arrow: "ArrowLeft" });
  assert.equal(read(press("c")), null);
});

test("the list has no repeats", () => {
  const listed = homeShortcuts().flatMap((group) => group.shortcuts.map(([, does]) => does));
  assert.equal(new Set(listed).size, listed.length);
});
