/** A file or folder, as `/api/drive` describes it. */
export interface Item {
  id: string;
  parent: string | null;
  name: string;
  kind: "file" | "folder";
  size: number | null;
  /** For files: the SHA-256 hash of the current version's contents. */
  sha256: string | null;
  /** For files the browser can show itself, or "document" for an Office
   * document the server has made a PDF of. "convert" is a video the server
   * is making a version of that browsers play, which `/convert` asks for. */
  preview: "image" | "pdf" | "video" | "audio" | "document" | "convert" | "book" | "font" | null;
  /** For a document: whether its preview stops at its first pages, so the
   * document may go on past them. */
  preview_partial: boolean;
  /** What thumbnail the server has of the file yet: a small picture, a
   * text file's first lines, or an HTML page's first lines with their
   * headings and styles. */
  thumbnail: "picture" | "text" | "page" | null;
  /** Changes each time the server makes the thumbnail again, such as a
   * better one after an update. */
  thumbnail_version?: string | null;
  created_at: string;
  modified_at: string;
  /** Whether the reader starred it. */
  starred: boolean;
  /** What the reader may do with it. An editor can add, rename, move, and
   * delete inside a folder someone shared with them, and a viewer can only
   * open, download, and copy. A commenter is a viewer who can also comment
   * where there are comments, such as in Docs. A manager is an editor who
   * can also share it, below manager. */
  access: "owner" | "manager" | "editor" | "commenter" | "viewer";
  /** The owner's name, when it's someone else's. */
  owner: string | null;
  /** The owner's ID, when it's someone else's. */
  owner_id?: string | null;
  /** For the owner: whether they shared it with anyone. */
  shared: boolean;
  /** For a folder: the color the reader picked for it, if any. */
  color: FolderColor | null;
  /** For files: which type it is, such as "photos", by its name and, where
   * a name is shared, its contents. Null for none. */
  type?: string | null;
  /** When it was deleted, if it's in the trash itself. */
  trashed_at?: string | null;
  /** For a top folder: which place it is, "drive" for My Drive, or an
   * app's, such as "notes". */
  place?: string | null;
  /** Set when a folder's list shows the item through one of the reader's
   * shortcuts (see `shortcuts.ts`): the shortcut's ID, and whether the
   * reader can't open the item anymore. */
  shortcut?: { id: string; lost: boolean };
}

/** Where a file's thumbnail is. Browsers keep it for a year, so the
 * address names the contents and the thumbnail's version, and changes when
 * either does. */
export function thumbnailAddress(item: Pick<Item, "id" | "sha256" | "thumbnail_version">): string {
  const version = item.thumbnail_version ? `-${item.thumbnail_version}` : "";
  return `/api/drive/items/${item.id}/thumbnail?v=${item.sha256}${version}`;
}

/** The colors a folder can have, as Drive's API names them. */
export const FOLDER_COLORS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "brown"] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];

/** Whether the reader can change an item: rename it, move it, delete it, or
 * add to it. Nothing in the trash can change until it's restored. */
export function canEdit(item: Pick<Item, "access" | "trashed_at">): boolean {
  return canChange(item.access) && !item.trashed_at;
}

/** Whether `access` lets someone change an item. */
export function canChange(access: Item["access"]): boolean {
  return access === "owner" || access === "manager" || access === "editor";
}

/** Whether `access` lets someone share an item with people and groups. */
export function canShare(access: Item["access"]): boolean {
  return access === "owner" || access === "manager";
}

/** A document Docs may open, by its name. Docs says for sure. */
export const DOC_NAME = /^[^.].*\.html$/i;

/** The levels someone can share an item at, least first. Commenter is
 * only for a Docs document, the only kind of file with comments, unless
 * someone is a commenter already. A page that's only named `.html` isn't
 * one until Docs makes a document from it. Only the `owner` makes
 * managers. */
export function shareLevels(document: boolean, current?: ShareEntry["level"], owner = true): ShareEntry["level"][] {
  const levels: ShareEntry["level"][] =
    document || current === "commenter" ? ["viewer", "commenter", "editor"] : ["viewer", "editor"];
  return owner ? [...levels, "manager"] : levels;
}

/** How much each level lets someone do, to compare them. */
export const LEVEL_RANK: Record<ShareEntry["level"], number> = { viewer: 0, commenter: 1, editor: 2, manager: 3 };

/** The name of a level, such as "Viewer". */
export function levelKey(level: ShareEntry["level"]): "share.viewer" | "share.commenter" | "share.editor" | "share.manager" {
  return level === "manager"
    ? "share.manager"
    : level === "editor"
      ? "share.editor"
      : level === "commenter"
        ? "share.commenter"
        : "share.viewer";
}

/** An item in a list that reaches across folders, such as search results,
 * with the names of the folders it's in, outermost first, not counting My
 * Drive or the app's place it's in. */
export interface Found extends Item {
  /** For someone else's item, these start at the folder they shared, and
   * are empty for the shared item itself. */
  folders: string[];
  /** For the reader's own: the place `folders` starts in, such as "drive"
   * for My Drive or "notes". Null for what's shared with them. */
  place?: string | null;
}

/** Part of a line of text from inside a file. */
export interface SnippetPiece {
  text: string;
  /** Whether it's a word the search matched. */
  matched: boolean;
}

/** A search result, with how it matched. */
export interface Hit extends Found {
  /** Whether the words were in its name or inside it. Null without words. */
  matched: "name" | "text" | null;
  /** A line of text around where the words matched inside the file. */
  snippet: SnippetPiece[] | null;
}

/** Someone an item is shared with, as `/api/drive/items/{id}/shares` lists
 * them. */
export interface ShareEntry {
  user: string;
  username: string;
  display_name: string;
  level: "viewer" | "commenter" | "editor" | "manager";
}

/** A group an item is shared with, as
 * `/api/drive/items/{id}/group-shares` lists them. */
export interface GroupShareEntry {
  group: string;
  name: string;
  /** Whether it's Everyone, every account but guests. */
  everyone: boolean;
  /** Who's in it now, by ID. */
  members: string[];
  level: ShareEntry["level"];
}

/** Something the reader shared, with who has it, for Shared by me. */
export interface SharedOut extends Found {
  shared_with: ShareEntry[];
  shared_with_groups: GroupShareEntry[];
  /** How many of its links still work. */
  links: number;
  /** When it was last shared with someone new, or got a new link. */
  shared_at: string;
}

/** Something someone else shared with the reader. */
export interface Shared extends Found {
  shared_at: string;
  /** The group it reached them through, or null when it's shared with them
   * directly. */
  group: string | null;
}
