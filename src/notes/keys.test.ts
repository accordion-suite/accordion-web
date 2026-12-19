import assert from "node:assert/strict";
import { test } from "node:test";

import "./messages.ts";
import { notesKey, notesShortcuts } from "./keys.ts";

const press = (key: string, more: Partial<KeyboardEvent> = {}) => ({
  key,
  code: more.code ?? (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : ""),
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...more,
});

test("Keep's letters take notes and act on the card", () => {
  assert.equal(notesKey(press("c")), "newNote");
  assert.equal(notesKey(press("C")), "newNote");
  assert.equal(notesKey(press("l")), "newList");
  assert.equal(notesKey(press("j")), "next");
  assert.equal(notesKey(press("k")), "previous");
  assert.equal(notesKey(press("f")), "pin");
  assert.equal(notesKey(press("e")), "archive");
  assert.equal(notesKey(press("#", { shiftKey: true })), "trash");
  assert.equal(notesKey(press("/")), "search");
  assert.equal(notesKey(press("?", { shiftKey: true })), "help");
});

test("modifiers change what a key asks for", () => {
  assert.equal(notesKey(press("c", { ctrlKey: true })), null);
  assert.equal(notesKey(press("C", { shiftKey: true })), null);
  assert.equal(notesKey(press("/", { ctrlKey: true })), "help");
  assert.equal(notesKey(press("/", { metaKey: true })), "help");
  assert.equal(notesKey(press("z", { ctrlKey: true })), "undo");
  assert.equal(notesKey(press("Z", { ctrlKey: true, shiftKey: true })), null);
  assert.equal(notesKey(press("F10", { shiftKey: true })), "menu");
  // Option and A types å on a Mac.
  assert.equal(notesKey(press("å", { altKey: true, code: "KeyA" })), "menu");
  assert.deepEqual(notesKey(press("ArrowDown")), { arrow: "ArrowDown" });
  assert.equal(notesKey(press("ArrowDown", { shiftKey: true })), null);
});

test("the list names every key the page follows", () => {
  const listed = notesShortcuts().flatMap((group) => group.shortcuts.map(([, does]) => does));
  assert.ok(listed.length > 15);
  assert.equal(new Set(listed).size, listed.length);
});
