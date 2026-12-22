import assert from "node:assert/strict";
import { test } from "node:test";

import type { DocumentInfo } from "./docs-api.ts";
import { firstWay, NEWEST_FIRST, nextDocumentSort, readDocumentSort, sortDocuments } from "./document-sort.ts";

const document = (name: string, modified_at: string, owner: string | null = null) =>
  ({ id: name, name, modified_at, owner }) as DocumentInfo;

const DOCUMENTS = [
  document("Plan 10.html", "2026-12-03T09:00:00Z"),
  document("budget.html", "2026-12-01T09:00:00Z", "Sam"),
  document("Plan 2.html", "2026-12-02T09:00:00Z", "Alex"),
  document("Agenda.html", "2026-12-04T09:00:00Z", "Sam"),
];

const order = (sort: Parameters<typeof sortDocuments>[1]) =>
  sortDocuments(DOCUMENTS, sort).map((one) => one.name.replace(".html", ""));

test("documents sort by when they changed, newest first at first", () => {
  assert.deepEqual(order(NEWEST_FIRST), ["Agenda", "Plan 10", "Plan 2", "budget"]);
  assert.deepEqual(order({ key: "modified", descending: false }), ["budget", "Plan 2", "Plan 10", "Agenda"]);
});

test("names sort as people read them", () => {
  assert.deepEqual(order(firstWay("name")), ["Agenda", "budget", "Plan 2", "Plan 10"]);
  assert.deepEqual(order({ key: "name", descending: true }), ["Plan 10", "Plan 2", "budget", "Agenda"]);
});

test("sorting by owner puts the reader's own first, and each owner's newest first", () => {
  assert.deepEqual(order(firstWay("owner")), ["Plan 10", "Plan 2", "Agenda", "budget"]);
});

test("a column header sorts its first way, then the other way", () => {
  assert.deepEqual(nextDocumentSort(NEWEST_FIRST, "name"), { key: "name", descending: false });
  assert.deepEqual(nextDocumentSort({ key: "name", descending: false }, "name"), { key: "name", descending: true });
  assert.deepEqual(nextDocumentSort({ key: "name", descending: true }, "modified"), NEWEST_FIRST);
});

test("a kept sort is read back, and anything else is newest first", () => {
  assert.deepEqual(readDocumentSort('{"key":"owner","descending":true}'), { key: "owner", descending: true });
  for (const text of [null, "not json", '{"key":"size","descending":true}', '{"key":"name"}']) {
    assert.deepEqual(readDocumentSort(text), NEWEST_FIRST);
  }
});
