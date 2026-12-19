import assert from "node:assert/strict";
import { test } from "node:test";

import { findShortcuts, isApple, keyCaps, keysText, type ShortcutGroup } from "./keycaps.ts";

test("keys pressed together get a keycap each", () => {
  assert.deepEqual(keyCaps("Ctrl+Shift+C", false), ["Ctrl", "Shift", "C"]);
  assert.deepEqual(keyCaps("Ctrl+\\", false), ["Ctrl", "\\"]);
  assert.deepEqual(keyCaps("Shift+↑ ↓ ← →", false), ["Shift", "↑ ↓ ← →"]);
  // A lone plus sign is a key of its own.
  assert.deepEqual(keyCaps("+", false), ["+"]);
  assert.deepEqual(keyCaps("A–Z", false), ["A–Z"]);
});

test("a Mac shows its own symbols, in Apple's order", () => {
  assert.deepEqual(keyCaps("Ctrl+B", true), ["⌘", "B"]);
  assert.deepEqual(keyCaps("Ctrl+Shift+C", true), ["⇧", "⌘", "C"]);
  assert.deepEqual(keyCaps("Ctrl+Alt+Shift+H", true), ["⌥", "⇧", "⌘", "H"]);
  assert.deepEqual(keyCaps("Alt+↑", true), ["⌥", "↑"]);
  assert.deepEqual(keyCaps("Ctrl+Enter", true), ["⌘", "Return"]);
  // A Mac's Delete key is Backspace, which trashes with Command.
  assert.deepEqual(keyCaps("Delete", true), ["⌘", "⌫"]);
  assert.deepEqual(keyCaps("Esc", true), ["Esc"]);
});

test("Apple devices are told apart by their user agent", () => {
  assert.equal(isApple("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), true);
  assert.equal(isApple("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), true);
  assert.equal(isApple("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"), false);
  assert.equal(isApple("Mozilla/5.0 (X11; Linux x86_64)"), false);
});

test("a search for keys finds them as written or as keycaps", () => {
  const text = keysText({ or: ["Ctrl+Y", { then: ["Alt+C", "F"] }] });
  for (const part of ["Ctrl+Y", "CtrlY", "⌘Y", "Alt+C", "⌥C", "F"]) assert.ok(text.includes(part), part);
});

const GROUPS: ShortcutGroup[] = [
  {
    title: "Text",
    shortcuts: [
      ["Ctrl+B", "Bold"],
      ["Ctrl+I", "Italic"],
    ],
  },
  {
    title: "Moving",
    shortcuts: [
      [{ then: ["G", "S"] }, "Go to Starred"],
      ["S", "Star, or remove the star"],
    ],
  },
];

test("searching keeps every group, with only what matches", () => {
  const found = findShortcuts(GROUPS, "  STAR ");
  assert.deepEqual(
    found.map((group) => [group.title, group.shortcuts.map(([, does]) => does)]),
    [
      ["Text", []],
      ["Moving", ["Go to Starred", "Star, or remove the star"]],
    ],
  );
  assert.deepEqual(
    findShortcuts(GROUPS, "ctrl+b").flatMap((group) => group.shortcuts.map(([, does]) => does)),
    ["Bold"],
  );
  assert.deepEqual(
    findShortcuts(GROUPS, "⌘i").flatMap((group) => group.shortcuts.map(([, does]) => does)),
    ["Italic"],
  );
  assert.equal(findShortcuts(GROUPS, " ").length, 2);
  assert.equal(findShortcuts(GROUPS, "")[0]?.shortcuts.length, 2);
});
