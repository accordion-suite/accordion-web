// Shortcuts in My Drive (decision 35): an item the reader can open, often
// someone else's, shown in one of their own folders as well. A shortcut has
// a name of its own, and only its maker sees it. In a list, a shortcut is
// the item it leads to, under the shortcut's name and folder, so opening,
// downloading, and sharing act on the item, while renaming, moving, and
// removing act on the shortcut. Once the reader can't open the item, the
// shortcut stays, grayed out, and opening it asks for access.

import { api } from "../api.ts";
import { type Item, canEdit } from "./item.ts";

/** A shortcut, as `/api/drive` describes it. */
export interface ShortcutView {
  id: string;
  /** The folder it's in. */
  parent: string;
  name: string;
  /** The item it leads to. */
  target: string;
  /** Whether it leads to a folder. */
  folder: boolean;
  created_at: string;
  /** The item, or null once the reader can't open it. */
  item: Item | null;
}

/** A shortcut in a list, as the item it leads to. */
export function shortcutRow(view: ShortcutView): Item {
  const shortcut = { id: view.id, lost: view.item === null };
  if (view.item) return { ...view.item, name: view.name, parent: view.parent, shortcut };
  return {
    id: view.target,
    parent: view.parent,
    name: view.name,
    kind: view.folder ? "folder" : "file",
    size: null,
    sha256: null,
    preview: null,
    preview_partial: false,
    thumbnail: null,
    created_at: view.created_at,
    modified_at: view.created_at,
    starred: false,
    access: "viewer",
    owner: null,
    shared: false,
    color: null,
    shortcut,
  };
}

/** The reader's shortcuts in `folder`, as items, leaving out any whose
 * item is in the folder too, since a list shows each item once. */
export async function loadShortcuts(folder: string, children: readonly Item[]): Promise<Item[]> {
  const views = await api<ShortcutView[]>("GET", `/api/drive/items/${folder}/shortcuts`);
  const here = new Set(children.map((child) => child.id));
  return views.map(shortcutRow).filter((row) => !here.has(row.id));
}

/** Whether a list's item is a shortcut. */
export function isShortcut(item: Item): item is Item & { shortcut: NonNullable<Item["shortcut"]> } {
  return !!item.shortcut;
}

/** Whether a list's item is a shortcut to something the reader can't open
 * anymore. */
export function isLost(item: Item): boolean {
  return !!item.shortcut?.lost;
}

/** Whether the reader can rename, move, or remove an item in a list: their
 * own shortcuts always, and other items when they can change them. */
export function changeable(item: Item): boolean {
  return isShortcut(item) || canEdit(item);
}

/** Where a shortcut is changed or removed. */
export function shortcutAddress(item: Item & { shortcut: { id: string } }): string {
  return `/api/drive/shortcuts/${item.shortcut.id}`;
}

/** Adds a shortcut to `target` in `folder`. */
export function addShortcut(target: Item, folder: string): Promise<ShortcutView> {
  return api<ShortcutView>("POST", "/api/drive/shortcuts", { target: target.id, folder });
}

/** Whether the menu offers to add a shortcut to `item`: something the
 * reader can open that isn't theirs, outside the trash. */
export function offersShortcut(item: Item): boolean {
  return !isShortcut(item) && item.access !== "owner" && !item.trashed_at;
}
