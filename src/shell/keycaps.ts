// How a shortcut's keys show: one keycap per key, with a Mac's own symbols
// on Apple devices, and the text a search for a shortcut looks through.

/** Keys pressed together, such as "Ctrl+A"; one after the other, such as
 * Alt+C then F; or either of two. Written as on Windows, with Ctrl and Alt. */
export type Keys = string | { then: readonly [string, string] } | { or: readonly [Keys, Keys] };

/** Whether this is a Mac, iPad, or iPhone, whose keyboards have Command and
 * Option. Accordion takes Command wherever it says Ctrl. */
export function isApple(agent = navigator.userAgent): boolean {
  return /Macintosh|iPhone|iPad|iPod/.test(agent);
}

// Apple's symbols, and the order Apple lists modifiers in.
const APPLE: Record<string, string> = { Ctrl: "⌘", Alt: "⌥", Shift: "⇧", Enter: "Return" };
const APPLE_ORDER = ["⌃", "⌥", "⇧", "⌘"];

/** The keycaps for keys pressed together, such as ["Ctrl", "B"], or
 * ["⌘", "B"] on a Mac. */
export function keyCaps(keys: string, apple: boolean): string[] {
  // A lone "+" or a key like "1–6" stays whole.
  const caps = keys.length > 1 && keys.includes("+") ? keys.split("+") : [keys];
  if (!apple) return caps;
  // A Mac's Delete key is Backspace, so trashing is Command and Backspace there.
  if (caps.length === 1 && caps[0] === "Delete") return ["⌘", "⌫"];
  const named = caps.map((cap) => APPLE[cap] ?? cap);
  const modifiers = named.filter((cap) => APPLE_ORDER.includes(cap));
  modifiers.sort((a, b) => APPLE_ORDER.indexOf(a) - APPLE_ORDER.indexOf(b));
  return [...modifiers, ...named.filter((cap) => !APPLE_ORDER.includes(cap))];
}

/** Everything a search for these keys may match: as written ("Ctrl+B"),
 * and as keycaps on either kind of keyboard ("CtrlB", "⌘B"). */
export function keysText(keys: Keys): string {
  if (typeof keys === "string") return `${keys} ${keyCaps(keys, false).join("")} ${keyCaps(keys, true).join("")}`;
  if ("then" in keys) return `${keysText(keys.then[0])} ${keysText(keys.then[1])}`;
  return `${keysText(keys.or[0])} ${keysText(keys.or[1])}`;
}

/** A group of shortcuts with its heading, such as Docs' text formatting. */
export interface ShortcutGroup {
  title: string;
  shortcuts: readonly (readonly [Keys, string])[];
}

/** The groups with only the shortcuts that match `words`, by what they do
 * or by their keys, ignoring case. Every group stays, so each can say how
 * many it has. */
export function findShortcuts(groups: readonly ShortcutGroup[], words: string): ShortcutGroup[] {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [...groups];
  return groups.map(({ title, shortcuts }) => ({
    title,
    shortcuts: shortcuts.filter(
      ([keys, does]) => does.toLowerCase().includes(wanted) || keysText(keys).toLowerCase().includes(wanted),
    ),
  }));
}
