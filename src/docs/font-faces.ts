// Docs' fonts, added to a page through the browser's FontFace API, since
// the app's security policy allows only its own style sheets. Adding one
// downloads nothing: the browser fetches a file the first time the page
// shows text in that font, style, and language.

import { FACES } from "docs-fonts";

const added = new WeakSet<Document>();

/** The app page's own faces, with the file each comes from. */
const files = new Map<FontFace, string>();

/** Adds every Docs font to `page`, such as the app's own page or the print
 * page in its frame, once. */
export function addFonts(page: Document = document): void {
  const window = page.defaultView;
  if (added.has(page) || !window) return;
  added.add(page);
  for (const [family, weights, italic, range, url] of FACES) {
    // The page's own FontFace, since a font set takes only its own.
    const face = new window.FontFace(family, `url(${url})`, {
      weight: weights,
      style: italic ? "italic" : "normal",
      unicodeRange: range,
      display: "swap",
    });
    page.fonts.add(face);
    if (page === document) files.set(face, url);
  }
}

/** The app page's faces of `families` that the browser has loaded, with
 * their files, so a page's picture (page-preview.tsx) can carry the fonts
 * it was laid out in. */
export function loadedFaces(families: Set<string>): [FontFace, string][] {
  return [...files].filter(([face]) => face.status === "loaded" && families.has(face.family));
}
