import assert from "node:assert/strict";
import { test } from "node:test";

import { anyFind, findParams, findQuery, NOTHING, readFind } from "./finding.ts";
import { keyReader } from "./keys.ts";
import { listKey, viewOf, viewPath } from "./lists.ts";

test("what to find is kept in the address", () => {
  for (const query of [
    "",
    "?q=tax+return&in=sent&from=kim%40example.com&files=true",
    "?date=custom&start=2026-03-01&unread=true",
  ]) {
    assert.equal(findQuery(readFind(query, true)), query);
  }
  // Dates that aren't used, and words on a list, are left out.
  assert.equal(findQuery(readFind("?date=week&start=2026-03-01", true)), "?date=week");
  assert.equal(findQuery(readFind("?q=tax&starred=true", false)), "?starred=true");
  assert.ok(!anyFind(readFind("?in=sent", true)));
  assert.ok(anyFind(readFind("?from=kim", true)));
});

test("a search's conversations open and go back to it", () => {
  const search = viewOf("/mail/search/c1", "?q=tax&in=l1")!;
  assert.equal(search.search, true);
  assert.equal(search.list, "l1");
  assert.equal(search.open, "c1");
  assert.equal(viewPath(search), "/mail/search?q=tax&in=l1");
  assert.equal(viewPath(search, "c2"), "/mail/search/c2?q=tax&in=l1");
  assert.equal(viewOf("/mail/search", "")!.list, "all");
  const inbox = viewOf("/mail/", "?unread=true")!;
  assert.equal(viewPath(inbox, "c1"), "/mail/inbox/c1?unread=true");
  assert.equal(viewPath(inbox), "/mail/?unread=true");
  // The same list narrowed another way is another list.
  const keys = ["", "?unread=true", "?starred=true"].map((query) => listKey(viewOf("/mail/", query)!));
  assert.equal(new Set([...keys, listKey(viewOf("/mail/search", "?in=inbox")!)]).size, 4);
});

test("dates are sent as times, with the last day whole", () => {
  const find = { ...NOTHING, q: "tax", date: "custom", start: "2026-03-01", end: "2026-03-31", files: true };
  assert.deepEqual(findParams(find), [
    ["q", "tax"],
    ["files", "true"],
    ["since", new Date(2026, 2, 1).toISOString()],
    ["until", new Date(2026, 3, 1).toISOString()],
  ]);
});

test("keys do what they do in Gmail", () => {
  const read = keyReader();
  const press = (key: string, more: Partial<KeyboardEvent> = {}, on = true, now = 0) =>
    read({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more }, on, now);
  assert.equal(press("e"), "archive");
  // Caps Lock is on.
  assert.equal(press("E"), "archive");
  assert.equal(press("I", { shiftKey: true }), "read");
  assert.equal(press("i"), null);
  assert.equal(press("#", { shiftKey: true }), "trash");
  assert.equal(press("c", { ctrlKey: true }), null);
  // Two keys, with Shift between them, and too slowly.
  assert.equal(press("g"), null);
  assert.equal(press("s"), "go:starred");
  assert.equal(press("*", { shiftKey: true }), null);
  assert.equal(press("Shift"), null);
  assert.equal(press("a"), "all");
  assert.equal(press("g"), null);
  assert.equal(press("s", {}, true, 5000), "star");
  // Turned off, only the list of them opens.
  assert.equal(press("e", {}, false), null);
  assert.equal(press("?", { shiftKey: true }, false), "help");
});
