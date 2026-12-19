// Notes' keyboard shortcuts, as Google Keep's: single letters for taking a
// note and acting on the card with the focus, which notes.tsx follows, and
// the editor's own keys in a note.

import { t, type MessageKey } from "../i18n.ts";
import type { Keys, ShortcutGroup } from "../shell/keycaps.ts";

const GROUPS: readonly [MessageKey, readonly [Keys, MessageKey][]][] = [
  [
    "notes.keysAnywhere",
    [
      ["C", "notes.newNote"],
      ["L", "notes.takeChecklist"],
      ["/", "notes.keysSearch"],
      ["Ctrl+Z", "notes.keysUndo"],
      [{ or: ["?", "Ctrl+/"] }, "notes.keysHelp"],
    ],
  ],
  [
    "notes.keysGoing",
    [
      [{ or: ["J", "K"] }, "notes.keysNextPrevious"],
      ["↑ ↓ ← →", "notes.keysBeside"],
      [{ or: ["Home", "End"] }, "notes.keysEnds"],
    ],
  ],
  [
    "notes.keysActing",
    [
      ["Enter", "notes.keysOpen"],
      ["F", "notes.keysPin"],
      ["E", "notes.keysArchive"],
      ["#", "notes.toTrash"],
      [{ or: ["Shift+F10", "Alt+A"] }, "notes.keysMenu"],
    ],
  ],
  [
    "notes.keysInNote",
    [
      [{ or: ["Esc", "Ctrl+Enter"] }, "notes.keysClose"],
      [{ or: ["Ctrl+B", { or: ["Ctrl+I", "Ctrl+U"] }] }, "notes.keysBold"],
      ["Ctrl+Alt+0–2", "notes.keysStyle"],
      ["Ctrl+\\", "notes.keysClear"],
      [{ or: [{ or: ["Tab", "Shift+Tab"] }, { or: ["Ctrl+]", "Ctrl+["] }] }, "notes.keysIndent"],
      ["Ctrl+Z", "notes.undo"],
      [{ or: ["Ctrl+Y", "Ctrl+Shift+Z"] }, "notes.keysRedo"],
    ],
  ],
];

/** The list of shortcuts, for its dialog. */
export function notesShortcuts(): ShortcutGroup[] {
  return GROUPS.map(([title, keys]) => ({ title: t(title), shortcuts: keys.map(([key, does]) => [key, t(does)] as const) }));
}

/** What a key pressed on Notes' pages asks for. */
export type NotesKey =
  | "newNote"
  | "newList"
  | "search"
  | "help"
  | "undo"
  | "next"
  | "previous"
  | "pin"
  | "archive"
  | "trash"
  | "menu"
  | { arrow: string };

type Pressed = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

/** Says what a key asks for, if anything. A letter is for the key without
 * Shift, whatever Caps Lock says. */
export function notesKey(event: Pressed): NotesKey | null {
  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey && event.key === "/") return "help";
  if (command && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "z") return "undo";
  if (event.shiftKey && !command && !event.altKey && event.key === "F10") return "menu";
  // Option changes the letter a key types on a Mac, so this goes by the
  // key's place.
  if (event.altKey && !command && !event.shiftKey && event.code === "KeyA") return "menu";
  if (command || event.altKey) return null;
  if (event.key === "?") return "help";
  if (event.key === "/") return "search";
  if (event.key === "#") return "trash";
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
    return event.shiftKey ? null : { arrow: event.key };
  }
  if (event.shiftKey) return null;
  const letters: Record<string, NotesKey> = {
    c: "newNote",
    l: "newList",
    j: "next",
    k: "previous",
    f: "pin",
    e: "archive",
  };
  return letters[event.key.toLowerCase()] ?? null;
}
