// The orders documents can be listed in on Docs' home, and how the choice
// is kept. Names sort the way people read them, so "Plan 2" comes before
// "Plan 10".

import type { DocumentInfo } from "./docs-api.ts";

export type DocumentSortKey = "modified" | "name" | "owner";

export interface DocumentSort {
  key: DocumentSortKey;
  descending: boolean;
}

/** Newest first, as Recent documents says. */
export const NEWEST_FIRST: DocumentSort = { key: "modified", descending: true };

/** The way each order goes first: names A to Z, and newest first. */
export function firstWay(key: DocumentSortKey): DocumentSort {
  return { key, descending: key === "modified" };
}

/** The sort after selecting `key`'s column header: the other way round if
 * it's the sort already, or its first way if not. */
export function nextDocumentSort(current: DocumentSort, key: DocumentSortKey): DocumentSort {
  return current.key === key ? { key, descending: !current.descending } : firstWay(key);
}

/** A sort kept as text, or newest first if it isn't one. */
export function readDocumentSort(text: string | null): DocumentSort {
  try {
    const sort = JSON.parse(text ?? "null") as Partial<DocumentSort> | null;
    if (
      sort &&
      typeof sort.descending === "boolean" &&
      (sort.key === "modified" || sort.key === "name" || sort.key === "owner")
    ) {
      return { key: sort.key, descending: sort.descending };
    }
  } catch {
    // Not a sort, so the usual one.
  }
  return NEWEST_FIRST;
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** `documents` in `sort`'s order. The reader's own come before everyone
 * else's when sorted by owner. Ones that tie are newest first, or in name
 * order if they changed at the same moment. */
export function sortDocuments(documents: readonly DocumentInfo[], sort: DocumentSort): DocumentInfo[] {
  const direction = sort.descending ? -1 : 1;
  const changed = (document: DocumentInfo) => Date.parse(document.modified_at);
  const compare = (a: DocumentInfo, b: DocumentInfo): number => {
    switch (sort.key) {
      case "modified":
        return changed(a) - changed(b);
      case "name":
        return names.compare(a.name, b.name);
      case "owner":
        return names.compare(a.owner ?? "", b.owner ?? "");
    }
  };
  return [...documents].sort((a, b) => direction * compare(a, b) || changed(b) - changed(a) || names.compare(a.name, b.name));
}
