// Previews of documents' first pages on Docs' home and in the template
// gallery (decision 30). Drive's page thumbnails are only the text's
// lines, since Drive can't tell a document from any web page. Docs can, so
// its cards show the page as the editor shows it: fonts, colors, sizes,
// tables, pictures, headers, and footers. Each page is laid out by the
// editor's own code, at its paper's size, where the reader can't see it,
// then copied and shrunk to the card. The server sends only the first
// page's worth of the document.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { yXmlFragmentToProseMirrorRootNode } from "y-prosemirror";
import * as Y from "yjs";

import { type DocumentInfo, loadSettings, newDocumentPage, pictureAddress, previewState, templateState } from "./docs-api.ts";
import { createPrintView, FRAGMENT } from "./editor.ts";
import { addFonts } from "./font-faces.ts";
import { PAGE, type PageSetup, readPage } from "./page-setup.ts";
import { geometryOf, layOutNow, setPageGeometry, setPageParts, showPaper } from "./pages.ts";
import { readParts } from "./parts.ts";
import { schema } from "./schema.ts";

/** A page to preview. */
export interface PreviewSource {
  /** Names this version of the page, such as a document's ID and its
   * file's hash, so a page drawn once isn't drawn again. */
  key: string;
  state: () => Promise<Uint8Array>;
  pictureAddress: (hash: string) => string;
  /** The page setup to draw it on, from the one it has, or `null` when it
   * has none. */
  paper: (setup: PageSetup | null) => PageSetup;
}

/** A document's first page, as it was when its file last changed. */
export function documentPreview(document: DocumentInfo): PreviewSource {
  return {
    key: `${document.id}/${document.sha256 ?? document.modified_at}`,
    state: () => previewState(document.id),
    pictureAddress: (hash) => pictureAddress(document.id, hash),
    // As the editor shows a document with no page setup.
    paper: (setup) => setup ?? newDocumentPage(),
  };
}

/** One of Docs' templates on the reader's paper, as a new document from it
 * starts. */
export function builtInPreview(id: string): PreviewSource {
  return {
    key: `template/${id}`,
    state: async () => {
      await loadSettings().catch(() => undefined);
      return templateState({ builtIn: id });
    },
    pictureAddress: () => "",
    paper: (setup) => ({ ...(setup ?? newDocumentPage()), size: newDocumentPage().size }),
  };
}

/** A page laid out, to be copied onto each card that shows it. */
interface Drawn {
  page: HTMLElement;
  /** The paper's width in CSS pixels. */
  width: number;
}

/** Pages drawn this visit, newest last. A few dozen cover a home page. */
const drawn = new Map<string, Promise<Drawn>>();
const KEEP = 64;

/** Pages are laid out one at a time, so a page of cards doesn't hold up
 * the browser all at once. */
let queue: Promise<unknown> = Promise.resolve();

function draw(source: PreviewSource): Promise<Drawn> {
  let found = drawn.get(source.key);
  if (!found) {
    found = queue.catch(() => undefined).then(() => layOut(source));
    queue = found;
    found.catch(() => drawn.delete(source.key));
    drawn.set(source.key, found);
    if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
  }
  return found;
}

async function layOut(source: PreviewSource): Promise<Drawn> {
  const state = await source.state();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  const setup = source.paper(readPage(doc.getMap<unknown>(PAGE)));
  const geometry = geometryOf(setup);
  addFonts();
  const host = document.createElement("div");
  host.className = "docs-preview-host";
  host.setAttribute("aria-hidden", "true");
  host.style.width = `${geometry.width}px`;
  const mount = document.createElement("div");
  mount.className = "docs-page docs-preview";
  host.append(mount);
  document.body.append(host);
  const view = createPrintView(
    mount,
    yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment(FRAGMENT), schema),
    source.pictureAddress,
  );
  try {
    showPaper(mount, setup);
    setPageGeometry(view, geometry);
    setPageParts(view, readParts(doc));
    // Text moves as fonts and pictures arrive, so pages break once they're
    // in, as printing does.
    void mount.offsetHeight;
    await document.fonts.ready;
    await Promise.all(
      [...mount.querySelectorAll("img")].map((image) => (image.complete ? undefined : image.decode().catch(() => undefined))),
    );
    for (let pass = 0; pass < 8 && layOutNow(view); pass++);
    return { page: still(mount), width: geometry.width };
  } finally {
    view.destroy();
    host.remove();
    doc.destroy();
  }
}

/** A copy of a laid-out page that nothing can focus or reach, since the
 * card it goes on is the link. */
function still(mount: HTMLElement): HTMLElement {
  const copy = mount.cloneNode(true) as HTMLElement;
  // A checkbox's state is a property, which copies don't keep.
  const boxes = mount.querySelectorAll("input");
  copy.querySelectorAll("input").forEach((box, index) => {
    box.toggleAttribute("checked", boxes[index]?.checked ?? false);
    box.disabled = true;
    box.tabIndex = -1;
  });
  for (const element of copy.querySelectorAll("[id], [contenteditable], [tabindex], a[href]")) {
    element.removeAttribute("id");
    element.removeAttribute("contenteditable");
    if (element instanceof HTMLAnchorElement) element.removeAttribute("href");
    else element.removeAttribute("tabindex");
  }
  copy.removeAttribute("id");
  return copy;
}

/** A page's preview, filling its card from the top. It's drawn once the
 * card comes near the screen, and `onError` says it couldn't be. */
export function PagePreview({ source, onError }: { source: PreviewSource; onError: () => void }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [page, setPage] = useState<Drawn | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let current = true;
    setPage(null);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        draw(source).then(
          (found) => current && setPage(found),
          () => current && onError(),
        );
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [source.key]);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !page) return;
    const copy = page.page.cloneNode(true) as HTMLElement;
    element.replaceChildren(copy);
    const fit = () => copy.style.setProperty("--preview-scale", String(element.clientWidth / page.width));
    fit();
    const watching = new ResizeObserver(fit);
    watching.observe(element);
    return () => {
      watching.disconnect();
      element.replaceChildren();
    };
  }, [page]);

  return <span class={page ? "docs-preview-frame drawn" : "docs-preview-frame"} ref={frame} />;
}
