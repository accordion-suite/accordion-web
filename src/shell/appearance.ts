// Light, dark, or the device's own setting. It's kept in this browser, not
// on the server, so a phone can be dark and a laptop light, and it applies
// before the app first draws, with no flash of the other one.

export type Appearance = "light" | "dark" | "auto";

const KEY = "accordion.appearance";

export function savedAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be blocked, such as in a private window.
  }
  return "auto";
}

/** Sets the page's colors. app.css reads data-theme, and without it follows
 * the device. */
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  if (appearance === "auto") delete root.dataset["theme"];
  else root.dataset["theme"] = appearance;
  // The browser's own bar matches too. Each meta tag names its color
  // scheme, so a chosen one takes over both.
  const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  for (const meta of metas) {
    meta.dataset["media"] ??= meta.media;
    meta.media = appearance === "auto" ? meta.dataset["media"] : meta.dataset["media"].includes(appearance) ? "all" : "not all";
  }
}

export function setAppearance(appearance: Appearance): void {
  try {
    if (appearance === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, appearance);
  } catch {
    // Still applies until the page reloads.
  }
  applyAppearance(appearance);
}

// The style, Bubble or Slate (decision 36). The account keeps it; this
// browser keeps the last one it saw, so the page draws in it from the start.

export type Style = "bubble" | "slate";

const STYLE_KEY = "accordion.style";

export function savedStyle(): Style {
  try {
    if (localStorage.getItem(STYLE_KEY) === "slate") return "slate";
  } catch {
    // Storage can be blocked, such as in a private window.
  }
  return "bubble";
}

/** Sets the page's shapes. app.css reads data-style, and without it draws
 * Bubble. */
export function applyStyle(style: Style): void {
  const root = document.documentElement;
  if (style === "bubble") delete root.dataset["style"];
  else root.dataset["style"] = style;
}

// The color (decision 36), kept like the style. Blue is the default and
// needs no attribute, so an unknown color from another version draws Blue.

export const COLORS = ["blue", "purple", "teal", "green", "orange", "red", "pink", "graphite"] as const;

export type Color = (typeof COLORS)[number];

const COLOR_KEY = "accordion.color";

export function isColor(value: unknown): value is Color {
  return COLORS.includes(value as Color);
}

export function savedColor(): Color {
  try {
    const saved = localStorage.getItem(COLOR_KEY);
    if (isColor(saved)) return saved;
  } catch {
    // Storage can be blocked, such as in a private window.
  }
  return "blue";
}

/** Sets the page's accent, and Bubble's grays with it. app.css reads
 * data-color, and without it draws Blue. */
export function applyColor(color: Color): void {
  const root = document.documentElement;
  if (color === "blue") delete root.dataset["color"];
  else root.dataset["color"] = color;
}
