// Sorting notes into folders inside Notes (decision 32). The folder picker,
// the sidebar's tree, and moves are shared with Docs in
// `shell/place-folders.tsx`; what's here is what's Notes' own.

import { t } from "../i18n.ts";
import type { Movable } from "../shell/place-folders.tsx";
import type { Note } from "./notes-api.ts";

/** What a note is called in messages. */
export function noteName(note: Pick<Note, "title" | "titled">): string {
  return note.title || t("notes.untitled");
}

/** A note as something to move, with its pictures beside it, so they stay
 * side by side (decision 31). A note at the top is in `top`. */
export function movableNote(note: Note, top: string): Movable {
  const parent = note.folder ?? top;
  const along = note.images.filter((image) => image.beside).map((image) => ({ id: image.id, name: image.name, parent }));
  return { id: note.id, name: noteName(note), parent, along };
}
