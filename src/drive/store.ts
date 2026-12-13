// What Drive's pages share: whether items show as a list or a grid, how
// they're sorted, whether the details panel is open, news that something
// changed, here or on the server, so the page and the sidebar load again,
// and the folders the app has seen, so a folder's path shows without asking
// the server for every folder above it each time.

import { useEffect, useRef, useState } from "preact/hooks";

import { ApiError, api } from "../api.ts";
import { onLive } from "../shell/live.ts";
import type { ViewMode } from "../shell/view-toggle.tsx";
import { type GroupShareEntry, type Item, LEVEL_RANK, type ShareEntry } from "./item.ts";
import { readSort, type Sort } from "./sort.ts";

const VIEW_KEY = "accordion.drive.view";
const VIEW_CHANGED = "accordion:drive-view";
const DETAILS_KEY = "accordion.drive.details";
const DETAILS_CHANGED = "accordion:drive-details";
const SORT_CHANGED = "accordion:drive-sort";
const CHANGED = "accordion:drive-changed";
/** The server's news that folders' lists changed. Its detail is the
 * folders' IDs, none for lists across folders such as Shared with me, or
 * null to load everything again. */
const LIVE = "accordion:drive-live";

const folders = new Map<string, Item>();

function announceLive(ids: string[] | null): void {
  // A folder named in a hint may have been renamed or moved.
  if (ids === null) folders.clear();
  else for (const id of ids) folders.delete(id);
  window.dispatchEvent(new CustomEvent(LIVE, { detail: ids }));
}

onLive("drive.items", announceLive);
onLive("drive.shared", (ids) => announceLive(ids === null ? null : []));

/** The reader's choice of list or grid. It's kept in this browser only, and
 * the list is used when the browser keeps nothing, such as in a private
 * window. */
export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const read = (): ViewMode => {
    try {
      return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  };
  const [mode, setMode] = useState(read);
  useEffect(() => {
    const update = () => setMode(read());
    window.addEventListener(VIEW_CHANGED, update);
    return () => window.removeEventListener(VIEW_CHANGED, update);
  }, []);
  return [
    mode,
    (next) => {
      try {
        localStorage.setItem(VIEW_KEY, next);
      } catch {
        // The choice lasts until the page reloads.
      }
      setMode(next);
      window.dispatchEvent(new Event(VIEW_CHANGED));
    },
  ];
}

/** Whether the details panel is open. Like the view, it's kept in this
 * browser only, and starts closed when the browser keeps nothing. */
export function useDetailsOpen(): [boolean, (open: boolean) => void] {
  const read = (): boolean => {
    try {
      return localStorage.getItem(DETAILS_KEY) === "open";
    } catch {
      return false;
    }
  };
  const [open, setOpen] = useState(read);
  useEffect(() => {
    const update = () => setOpen(read());
    window.addEventListener(DETAILS_CHANGED, update);
    return () => window.removeEventListener(DETAILS_CHANGED, update);
  }, []);
  return [
    open,
    (next) => {
      try {
        if (next) localStorage.setItem(DETAILS_KEY, "open");
        else localStorage.removeItem(DETAILS_KEY);
      } catch {
        // The panel stays as it is until the page reloads.
      }
      setOpen(next);
      window.dispatchEvent(new Event(DETAILS_CHANGED));
    },
  ];
}

/** The reader's sort for folders, or for lists across folders, such as Home
 * and search, which start in their own order. Each is kept in this browser
 * only, and lasts until the page reloads when the browser keeps nothing. */
/** Where a sort is remembered: folders, lists across folders, search
 * results, which start best match first, and the storage, Shared by me, and
 * trash pages, which have their own columns or order. */
export type SortScope = "folder" | "found" | "search" | "storage" | "shared-by-me" | "trash";

export function useSort(scope: SortScope): [Sort | null, (sort: Sort) => void] {
  const key = `accordion.drive.sort.${scope}`;
  const read = (): Sort | null => {
    try {
      return readSort(localStorage.getItem(key));
    } catch {
      return null;
    }
  };
  const [sort, setSort] = useState(read);
  useEffect(() => {
    const update = () => setSort(read());
    window.addEventListener(SORT_CHANGED, update);
    return () => window.removeEventListener(SORT_CHANGED, update);
  }, [key]);
  return [
    sort,
    (next) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // The sort lasts until the page reloads.
      }
      setSort(next);
      window.dispatchEvent(new Event(SORT_CHANGED));
    },
  ];
}

const LIST_FOCUS = "accordion:list-focus";
/** When a list was last asked to take the focus. */
let listFocusAsked = 0;
/** How long the ask lasts, for a page that's slow to load. */
const LIST_FOCUS_MS = 5000;

/** Asks the next list that shows to focus and select its first item, after
 * a folder opens from the keyboard, so the arrow keys carry on there.
 * `here` asks the list already shown, for the page that's open. */
export function focusNextList(here = false): void {
  listFocusAsked = Date.now();
  if (here) window.dispatchEvent(new Event(LIST_FOCUS));
}

/** Whether a list was asked to take the focus, which only one list does. */
export function takeListFocus(): boolean {
  const asked = Date.now() - listFocusAsked < LIST_FOCUS_MS;
  listFocusAsked = 0;
  return asked;
}

/** Calls `listener` when the list shown is asked to take the focus. */
export function onListFocus(listener: () => void): () => void {
  window.addEventListener(LIST_FOCUS, listener);
  return () => window.removeEventListener(LIST_FOCUS, listener);
}

/** Says that files or folders changed, such as after an upload. A folder
 * may have been renamed or moved, so the folders seen so far are
 * forgotten. */
export function announceChange(): void {
  folders.clear();
  window.dispatchEvent(new Event(CHANGED));
}

/** Calls the latest `listener` after each change in this tab, and when the
 * server says something changed: in `folder`, if there is one, or in any
 * folder for a list across folders. */
export function useChanges(listener: () => void, { folder }: { folder?: string } = {}): void {
  const latest = useRef(listener);
  latest.current = listener;
  const watched = useRef(folder);
  watched.current = folder;
  useEffect(() => {
    const run = () => latest.current();
    const live = (event: Event) => {
      const ids = (event as CustomEvent<string[] | null>).detail;
      if (ids === null || watched.current === undefined || ids.includes(watched.current)) run();
    };
    window.addEventListener(CHANGED, run);
    window.addEventListener(LIVE, live);
    return () => {
      window.removeEventListener(CHANGED, run);
      window.removeEventListener(LIVE, live);
    };
  }, []);
}

/** Forgets the folders seen so far, which belong to whoever was signed in
 * before. */
export function forgetFolders(): void {
  folders.clear();
}

/** Remembers folders from a response, for `pathTo`. */
export function remember(items: readonly Item[]): void {
  for (const item of items) {
    if (item.kind === "folder") folders.set(item.id, item);
  }
}

async function folder(id: string): Promise<Item> {
  const known = folders.get(id);
  if (known) return known;
  const item = await api<Item>("GET", `/api/drive/items/${id}`);
  folders.set(id, item);
  return item;
}

/** The folders from My Drive down to `item`, outermost first, including
 * both. For someone else's item, the path starts at the outermost folder
 * the reader can open, which they reach from Shared with me. */
export async function pathTo(item: Item): Promise<Item[]> {
  folders.set(item.id, item);
  const path = [item];
  for (let at = item; at.parent !== null; ) {
    try {
      at = await folder(at.parent);
    } catch (problem) {
      if (item.owner !== null && problem instanceof ApiError && problem.status === 404) break;
      throw problem;
    }
    path.unshift(at);
  }
  return path;
}

/** Someone who can open an item, and the folder that gives them access if
 * it's one above the item. */
export interface Access {
  share: ShareEntry;
  from: Item | null;
}

/** A group that can open an item, and the folder that gives it access if
 * it's one above the item. */
export interface GroupAccess {
  share: GroupShareEntry;
  from: Item | null;
}

/** Everyone and every group the owner shared `path`'s last item with,
 * directly or through a folder above it, with the most access each has. */
export async function whoHasAccess(path: readonly Item[]): Promise<{ people: Access[]; groups: GroupAccess[] }> {
  const item = path[path.length - 1]!;
  // The owner knows which are shared. A manager asks about each folder they
  // manage, and can't ask about the rest.
  const shared = path.filter((folder) => folder.shared || folder.access === "manager");
  const [lists, groupLists] = await Promise.all([
    Promise.all(shared.map((folder) => api<ShareEntry[]>("GET", `/api/drive/items/${folder.id}/shares`))),
    Promise.all(shared.map((folder) => api<GroupShareEntry[]>("GET", `/api/drive/items/${folder.id}/group-shares`))),
  ]);
  const people = new Map<string, Access>();
  lists.forEach((shares, at) => {
    const folder = shared[at]!;
    for (const share of shares) {
      const before = people.get(share.user);
      // Closer folders come later, so a tie goes to the closest.
      if (!before || LEVEL_RANK[share.level] >= LEVEL_RANK[before.share.level]) {
        people.set(share.user, { share, from: folder.id === item.id ? null : folder });
      }
    }
  });
  const groups = new Map<string, GroupAccess>();
  groupLists.forEach((shares, at) => {
    const folder = shared[at]!;
    for (const share of shares) {
      const before = groups.get(share.group);
      if (!before || LEVEL_RANK[share.level] >= LEVEL_RANK[before.share.level]) {
        groups.set(share.group, { share, from: folder.id === item.id ? null : folder });
      }
    }
  });
  return {
    people: [...people.values()].sort((a, b) => a.share.display_name.localeCompare(b.share.display_name)),
    // Everyone first, as Settings lists groups.
    groups: [...groups.values()].sort(
      (a, b) => Number(b.share.everyone) - Number(a.share.everyone) || a.share.name.localeCompare(b.share.name),
    ),
  };
}

/** The names of the groups in `groups` that have `user` in them, for "Also
 * has access through Kids". */
export function groupsWith(user: string, groups: readonly GroupShareEntry[]): string[] {
  return groups.filter((group) => group.members.includes(user)).map((group) => group.name);
}
