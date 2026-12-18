// Gmail's keyboard shortcuts. Most are a single key, so they can be turned
// off, for anyone whose keys get pressed by speech or by accident.

import { t, type MessageKey } from "../i18n.ts";

/** What a key asks for. */
export type MailKey =
  | "compose"
  | "search"
  | "help"
  | "undo"
  | "older"
  | "newer"
  | "next"
  | "previous"
  | "open"
  | "back"
  | "select"
  | "all"
  | "none"
  | "star"
  | "archive"
  | "trash"
  | "spam"
  | "snooze"
  | "read"
  | "unread"
  | "label"
  | "move"
  | "reply"
  | "replyAll"
  | "forward"
  | `go:${string}`;

/** Keys on their own. A letter is for the key without Shift, whatever Caps
 * Lock says. */
const KEYS: Readonly<Record<string, MailKey>> = {
  c: "compose",
  "/": "search",
  z: "undo",
  j: "older",
  k: "newer",
  n: "next",
  p: "previous",
  o: "open",
  u: "back",
  x: "select",
  s: "star",
  e: "archive",
  "#": "trash",
  "!": "spam",
  b: "snooze",
  l: "label",
  v: "move",
  r: "reply",
  a: "replyAll",
  f: "forward",
};

const WITH_SHIFT: Readonly<Record<string, MailKey>> = { i: "read", u: "unread" };

/** Keys that come after another. */
const AFTER: Readonly<Record<string, Readonly<Record<string, MailKey>>>> = {
  g: { i: "go:inbox", s: "go:starred", t: "go:sent", d: "go:drafts", a: "go:all" },
  "*": { a: "all", n: "none" },
};

/** How long the second key of two may take. */
const CHORD_MS = 2000;

const SAVED = "accordion.mail.keys";

/** Whether the keys are on, as this browser remembers. */
export function keysOn(): boolean {
  try {
    return localStorage.getItem(SAVED) !== "off";
  } catch {
    return true;
  }
}

export function setKeysOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SAVED);
    else localStorage.setItem(SAVED, "off");
  } catch {
    // They're on again after a reload.
  }
}

type Pressed = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

/** Follows key presses, and says what each asks for, if anything. `on` is
 * whether single keys count. The list of shortcuts always opens, which is
 * where they're turned on again. */
export function keyReader(): (event: Pressed, on: boolean, now?: number) => MailKey | null {
  let started: { key: string; at: number } | null = null;
  return (event, on, now = Date.now()) => {
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)) return null;
    const before = started;
    started = null;
    const command = event.ctrlKey || event.metaKey;
    if (event.key === "?" && !command && !event.altKey) return "help";
    if (event.key === "/" && command && !event.altKey) return "help";
    if (!on || command || event.altKey) return null;
    const letter = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const second = before && now - before.at < CHORD_MS ? AFTER[before.key]?.[letter] : undefined;
    if (second) return second;
    const isLetter = /^\p{L}$/u.test(event.key);
    if (letter in AFTER && !(isLetter && event.shiftKey)) {
      started = { key: letter, at: now };
      return null;
    }
    return (isLetter && event.shiftKey ? WITH_SHIFT[letter] : KEYS[letter]) ?? null;
  };
}

const GROUPS: readonly [MessageKey, readonly [string | readonly [string, string], MessageKey][]][] = [
  [
    "mail.keysAnywhere",
    [
      ["C", "mail.newMessage"],
      ["/", "mail.searchLabel"],
      ["Z", "shortcuts.undo"],
      ["?", "shortcuts.help"],
    ],
  ],
  [
    "mail.keysGoing",
    [
      [["G", "I"], "mail.keysGoInbox"],
      [["G", "S"], "mail.keysGoStarred"],
      [["G", "T"], "mail.keysGoSent"],
      [["G", "D"], "mail.keysGoDrafts"],
      [["G", "A"], "mail.keysGoAll"],
      ["J", "mail.keysOlder"],
      ["K", "mail.keysNewer"],
      ["O", "mail.keysOpen"],
      ["U", "mail.keysBack"],
      ["N", "mail.keysNext"],
      ["P", "mail.keysPrevious"],
    ],
  ],
  [
    "mail.keysDoing",
    [
      ["X", "mail.keysSelect"],
      [["*", "A"], "mail.selectAll"],
      [["*", "N"], "mail.clearSelection"],
      ["E", "mail.doArchive"],
      ["#", "mail.doTrash"],
      ["!", "mail.doSpam"],
      ["B", "mail.doSnooze"],
      ["S", "mail.keysStar"],
      ["Shift+I", "mail.doRead"],
      ["Shift+U", "mail.doUnread"],
      ["L", "mail.doLabel"],
      ["V", "mail.doMove"],
    ],
  ],
  [
    "mail.keysWriting",
    [
      ["R", "mail.reply"],
      ["A", "mail.replyAll"],
      ["F", "mail.forward"],
      ["Ctrl+Enter", "mail.send"],
      ["Esc", "mail.saveAndClose"],
    ],
  ],
];

/** A group of shortcuts, as the dialog that lists them takes it. */
interface KeyGroup {
  title: string;
  shortcuts: (readonly [string | { then: readonly [string, string] }, string])[];
}

/** The list of shortcuts, for its dialog. */
export function keyGroups(): KeyGroup[] {
  return GROUPS.map(([title, keys]) => ({
    title: t(title),
    shortcuts: keys.map(([key, does]) => [typeof key === "string" ? key : { then: key }, t(does)] as const),
  }));
}
