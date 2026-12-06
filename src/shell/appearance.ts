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
  matchBrowserBar();
}

/** Colors the browser's own bar, on phones and installed apps, like the
 * page behind it. Only the tag that applies now changes; the device
 * switching to light or dark calls this again (main.tsx). */
export function matchBrowserBar(): void {
  const page = getComputedStyle(document.documentElement).getPropertyValue("--page").trim();
  if (!page) return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (matchMedia(meta.media || "all").matches) meta.content = page;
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

export const STYLES = ["bubble", "slate"] as const;

export function isStyle(value: unknown): value is Style {
  return STYLES.includes(value as Style);
}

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
  matchBrowserBar();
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
  matchBrowserBar();
}

/** Each color's accent, light and dark, for its swatch on Appearance.
 * colors.test.ts checks them against app.css. */
export const SWATCHES: Record<Color, readonly [light: string, dark: string]> = {
  blue: ["#1a5fb4", "#8ab4f0"],
  purple: ["#6a3fb5", "#c2a6f2"],
  teal: ["#006c74", "#6dcfd8"],
  green: ["#2a7034", "#86d290"],
  orange: ["#a94a05", "#f3a868"],
  red: ["#b5223f", "#f4a0ae"],
  pink: ["#a62f72", "#f1a3cc"],
  graphite: ["#3d444e", "#c5cad2"],
};

// Color vision (decision 38), kept like the style. Standard needs no
// attribute, so an unknown value from another version draws the usual
// palettes.

export const VISIONS = ["standard", "friendly"] as const;

export type Vision = (typeof VISIONS)[number];

const VISION_KEY = "accordion.vision";

export function isVision(value: unknown): value is Vision {
  return VISIONS.includes(value as Vision);
}

export function savedVision(): Vision {
  try {
    if (localStorage.getItem(VISION_KEY) === "friendly") return "friendly";
  } catch {
    // Storage can be blocked, such as in a private window.
  }
  return "standard";
}

/** Sets the palettes Accordion draws its own colors from, and patterns
 * with them. app.css reads data-vision. */
export function applyVision(vision: Vision): void {
  const root = document.documentElement;
  if (vision === "standard") delete root.dataset["vision"];
  else root.dataset["vision"] = vision;
  for (const listener of visionListeners) listener(vision);
}

const visionListeners = new Set<(vision: Vision) => void>();

/** The color vision drawn now. */
export function currentVision(): Vision {
  return document.documentElement.dataset["vision"] === "friendly" ? "friendly" : "standard";
}

/** Calls `listener` whenever the color vision changes, for colors drawn
 * from script rather than app.css. Returns a function that stops. */
export function onVision(listener: (vision: Vision) => void): () => void {
  visionListeners.add(listener);
  return () => visionListeners.delete(listener);
}

/** The account's style, color, and color vision, as the server names them. */
export interface AccountAppearance {
  style: Style;
  color: Color;
  vision: Vision;
}

const accountListeners = new Set<(appearance: AccountAppearance) => void>();

/** The style, color, and color vision this browser last drew. */
export function savedAccountAppearance(): AccountAppearance {
  return { style: savedStyle(), color: savedColor(), vision: savedVision() };
}

/** Draws the account's style, color, and color vision, and keeps them for
 * the next page load, so it starts in them. Names a newer server added draw
 * the defaults. An older server sends nothing, and the page stays as it is. */
export function followAccount(appearance: { style?: unknown; color?: unknown; vision?: unknown } | undefined): void {
  if (!appearance) return;
  const next: AccountAppearance = {
    style: isStyle(appearance.style) ? appearance.style : "bubble",
    color: isColor(appearance.color) ? appearance.color : "blue",
    vision: isVision(appearance.vision) ? appearance.vision : "standard",
  };
  try {
    if (next.style === "bubble") localStorage.removeItem(STYLE_KEY);
    else localStorage.setItem(STYLE_KEY, next.style);
    if (next.color === "blue") localStorage.removeItem(COLOR_KEY);
    else localStorage.setItem(COLOR_KEY, next.color);
    if (next.vision === "standard") localStorage.removeItem(VISION_KEY);
    else localStorage.setItem(VISION_KEY, next.vision);
  } catch {
    // Still applies until the page reloads.
  }
  applyStyle(next.style);
  applyColor(next.color);
  applyVision(next.vision);
  for (const listener of accountListeners) listener(next);
}

/** Calls `listener` whenever the account's appearance is drawn, such
 * as after a change on another device. Returns a function that stops. */
export function onAccountAppearance(listener: (appearance: AccountAppearance) => void): () => void {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
}
