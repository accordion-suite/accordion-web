// Docs' fonts, added to a page through the browser's FontFace API, since
// the app's security policy allows only its own style sheets. Adding one
// downloads nothing: the browser fetches a file the first time the page
// shows text in that font, style, and language.
//
// The font pack's fonts (decision 43) come from the server, not the app.
// Its list arrives once a page (`loadPackFonts`), and a pack font's files
// are listed the first time text shows in it (`fontStack` in fonts.ts),
// then added like the app's own.

import { FACES } from "docs-fonts";
import { api } from "../api.ts";
import { type FontChoice, onShowingPackFont, type PackList, setPackFonts } from "./fonts.ts";

const added = new WeakSet<Document>();

/** The app page's own faces, with the file each comes from. */
const files = new Map<FontFace, string>();

/** A pack font's file, as `GET /api/docs/fonts/{id}/faces` lists it. */
interface PackFace {
  url: string;
  style: "normal" | "italic";
  weights: [number, number];
  range: string | null;
}

/** The pack's faces the page has, by font, for pages added later, such as
 * the print page. */
const packFaces: [string, PackFace][] = [];
/** The pages faces go to: the app's page, and others while they're open. */
const pages = new Set<Document>([document]);
/** The pack fonts whose files are listed or being listed. */
const asked = new Set<string>();

let loading: Promise<void> | null = null;

/** Fetches the font pack's list once a page, before an editor starts, so a
 * document's pack fonts keep their names. If it can't be had, fonts the
 * page doesn't know stay as they are. */
export function loadPackFonts(): Promise<void> {
  loading ??= api<PackList>("GET", "/api/docs/fonts").then(
    (list) => setPackFonts(list),
    () => {
      setPackFonts(null);
      // The next page to ask tries again.
      loading = null;
    },
  );
  return loading;
}

/** Lists a pack font's files and adds them to every page, the first time
 * text shows in it. */
function showPackFont(font: FontChoice): void {
  if (!font.pack || asked.has(font.name)) return;
  asked.add(font.name);
  api<PackFace[]>("GET", `/api/docs/fonts/${encodeURIComponent(font.pack.id)}/faces`).then(
    (faces) => {
      for (const face of faces) {
        packFaces.push([font.name, face]);
        for (const page of pages) addPackFace(page, font.name, face);
      }
    },
    // Text stays in the generic family after it. Showing the font again,
    // such as on the next page, asks again.
    () => asked.delete(font.name),
  );
}

onShowingPackFont(showPackFont);

function addPackFace(page: Document, family: string, face: PackFace): void {
  const window = page.defaultView;
  if (!window) return;
  const [low, high] = face.weights;
  const loaded = new window.FontFace(family, `url(${face.url})`, {
    weight: low === high ? String(low) : `${low} ${high}`,
    style: face.style,
    ...(face.range ? { unicodeRange: face.range } : {}),
    display: "swap",
  });
  page.fonts.add(loaded);
  if (page === document) files.set(loaded, face.url);
}

/** Adds every Docs font to `page`, such as the app's own page or the print
 * page in its frame, once: the app's own, and the pack's that the page
 * has shown so far. */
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
  if (page !== document) {
    for (const [family, face] of packFaces) addPackFace(page, family, face);
    pages.add(page);
    // A frame's page goes with its frame.
    window.addEventListener("pagehide", () => pages.delete(page), { once: true });
  }
}

/** The app page's faces of `families` that the browser has loaded, with
 * their files, so a page's picture (page-preview.tsx) can carry the fonts
 * it was laid out in. */
export function loadedFaces(families: Set<string>): [FontFace, string][] {
  return [...files].filter(([face]) => face.status === "loaded" && families.has(face.family));
}
