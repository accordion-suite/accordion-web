// The keyboard shortcuts on Docs' home, as Google Drive's are, since the
// home lists documents as Drive lists files. home.tsx follows them; the
// editor has its own.

import { t, type MessageKey } from "../i18n.ts";
import type { Keys, ShortcutGroup } from "../shell/keycaps.ts";

const GROUPS: readonly [MessageKey, readonly [Keys, MessageKey][]][] = [
  [
    "docs.homeKeysAnywhere",
    [
      ["/", "docs.homeKeysSearch"],
      ["Ctrl+Z", "docs.homeKeysUndo"],
      [{ or: ["?", "Ctrl+/"] }, "docs.keysShortcuts"],
    ],
  ],
  [
    "docs.homeKeysAdding",
    [
      [{ then: ["Alt+C", "D"] }, "docs.newDocument"],
      [{ then: ["Alt+C", "F"] }, "folders.newFolder"],
    ],
  ],
  [
    "docs.homeKeysGoing",
    [
      [{ or: [{ then: ["Alt+G", "N"] }, { then: ["Alt+G", "F"] }] }, "docs.homeKeysSidebar"],
      [{ then: ["Alt+G", "I"] }, "docs.homeKeysDocuments"],
      [{ then: ["Alt+V", "L"] }, "docs.homeKeysLayout"],
      ["↑ ↓ ← →", "docs.homeKeysBeside"],
      [{ or: ["Home", "End"] }, "docs.homeKeysEnds"],
    ],
  ],
  [
    "docs.homeKeysActing",
    [
      ["Enter", "docs.homeKeysOpen"],
      ["Ctrl+Enter", "shortcuts.newTab"],
      [{ or: ["Shift+F10", "Alt+A"] }, "docs.homeKeysMenu"],
      ["F2", "docs.homeKeysRename"],
      ["Ctrl+Alt+M", "docs.moveToFolder"],
      [{ or: ["Delete", "#"] }, "docs.homeKeysTrash"],
    ],
  ],
];

/** The list of shortcuts, for its dialog. */
export function homeShortcuts(): ShortcutGroup[] {
  return GROUPS.map(([title, keys]) => ({ title: t(title), shortcuts: keys.map(([key, does]) => [key, t(does)] as const) }));
}

/** What a key pressed on Docs' home asks for. */
export type HomeKey =
  | "search"
  | "help"
  | "undo"
  | "newDocument"
  | "newFolder"
  | "sidebar"
  | "documents"
  | "layout"
  | "menu"
  | "rename"
  | "move"
  | "trash"
  | { arrow: string };

type Pressed = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

/** How long the second key of two may take. */
const CHORD_MS = 2000;

/** Follows key presses, and says what each asks for, if anything. Alt+C,
 * Alt+G, and Alt+V start two-key shortcuts, as in Drive. Alt is Option on
 * a Mac, which changes the letter a key types, so letters go by the key's
 * place. */
export function homeKeyReader(): (event: Pressed, now?: number) => HomeKey | null {
  let started: { prefix: string; at: number } | null = null;
  return (event, now = Date.now()) => {
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)) return null;
    const before = started;
    started = null;
    const letter = event.code.startsWith("Key") ? event.code.slice(3).toLowerCase() : "";
    const command = event.ctrlKey || event.metaKey;
    if (before && now - before.at < CHORD_MS && letter && !command && !event.shiftKey) {
      const second: Record<string, HomeKey> = {
        "c d": "newDocument",
        "c f": "newFolder",
        "g n": "sidebar",
        "g f": "sidebar",
        "g i": "documents",
        "v l": "layout",
      };
      return second[`${before.prefix} ${letter}`] ?? null;
    }
    if (event.altKey && !command && !event.shiftKey) {
      if (["c", "g", "v"].includes(letter)) {
        started = { prefix: letter, at: now };
        return null;
      }
      return letter === "a" ? "menu" : null;
    }
    if (command && event.altKey && !event.shiftKey && letter === "m") return "move";
    if (command && !event.altKey && event.key === "/") return "help";
    if (command && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "z") return "undo";
    if (command || event.altKey) return null;
    if (event.shiftKey && event.key === "F10") return "menu";
    if (event.key === "?") return "help";
    if (event.key === "/") return "search";
    if (event.key === "#" || (event.key === "Delete" && !event.shiftKey)) return "trash";
    if (event.key === "F2" && !event.shiftKey) return "rename";
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) && !event.shiftKey) {
      return { arrow: event.key };
    }
    return null;
  };
}
