// Shows a file from a folder over the folder's page, with the folder's other
// files a step away. The browser shows photos, PDFs, videos, and audio
// itself, from Drive's preview address: Office documents as the PDF the
// server made of them, and songs and videos it can't play as the version the
// server converted. A video the server hasn't converted yet plays as it is if
// the browser can, and otherwise asks the server to convert it now. E-books
// show their cover and the details the server read of them, as text. Fonts
// show sample text, which the browser draws in the font itself. The
// viewer shows text files as a page of text, which people who can change them
// can edit. Other files show their thumbnail or icon and offer the download.
// A note offers to open in Notes, where its pictures, checklist, and color
// show as they do there. A scan or a picture whose words the server read
// offers to copy them (decision 42).

import { useEffect, useRef, useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatList, t } from "../i18n.ts";
import { useTabTitle } from "../shell/page.tsx";
import { followLink } from "../shell/router.ts";
import { ConfirmDialog, Dialog } from "../shell/dialog.tsx";
import { ItemIcon } from "./icons.tsx";
import { useDrive } from "./layout.tsx";
import { opensWithDocs, useOpenWithDocs } from "./open-with-docs.tsx";
import { DOC_NAME, type Item, thumbnailAddress } from "./item.ts";
import { TextFile, canEditText, isText } from "./text-file.tsx";

/** Small screens open PDFs in their own tab, because phones show a PDF in a
 * page badly or not at all. Matches the phone layout in app.css. */
const NARROW = "(max-width: 600px)";

/** The most pages a document's preview has, as the server makes them. */
const PREVIEW_PAGES = 50;

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** Whether Notes reads a file as a note, by its name, as Notes does. */
const NOTE_NAME = /^[^.].*\.(?:md|markdown)$/i;

/** Documents are HTML files that Docs recognizes by how they start. */

/** The app that opens `file`, if one does: Notes for one of the reader's
 * notes or a note shared with them, Docs for a document. Only the app
 * knows, and says so by opening it, since a Markdown file outside the
 * Notes place isn't a note and an HTML file can be a plain web page. A
 * server with the app off says no, the same way. */
function useOpensIn(file: Item): { href: string; label: "viewer.openInNotes" | "viewer.openInDocs" } | null {
  const [opens, setOpens] = useState<{ href: string; label: "viewer.openInNotes" | "viewer.openInDocs" } | null>(null);
  useEffect(() => {
    setOpens(null);
    if (file.trashed_at) return;
    const ask = NOTE_NAME.test(file.name)
      ? { check: `/api/notes/notes/${file.id}`, href: `/notes/?note=${file.id}`, label: "viewer.openInNotes" as const }
      : DOC_NAME.test(file.name)
        ? { check: `/api/docs/documents/${file.id}`, href: `/docs/d/${file.id}`, label: "viewer.openInDocs" as const }
        : null;
    if (!ask) return;
    let current = true;
    api("GET", ask.check).then(
      () => current && setOpens({ href: ask.href, label: ask.label }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [file.id, file.name, file.trashed_at]);
  return opens;
}

/** Whether the server read words in `file`, a scan or a picture, which
 * Copy text copies. Text files and documents have their own text. */
function useHasWords(file: Item): boolean {
  const [words, setWords] = useState(false);
  useEffect(() => {
    setWords(false);
    if (file.kind !== "file" || isText(file)) return;
    let current = true;
    api<{ words?: boolean }>("GET", `/api/drive/items/${file.id}/facts`).then(
      (facts) => current && setWords(facts.words === true),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [file.id, file.kind, file.name, file.modified_at]);
  return words;
}

/** Copies the words the server read in a scan or a picture. They're
 * fetched as the button appears, so a click copies plain text at once,
 * which every browser allows (Firefox on Windows refused the words as a
 * promise of a blob). Until they're here, they go as a promise, since
 * Safari copies only while the click is still handling, then as text if
 * that's refused. The button says how it went. */
function CopyText({ file }: { file: Item }) {
  const [said, setSaid] = useState<"" | "copied" | "failed">("");
  const words = useRef<{ id: string; text: Promise<string>; ready?: string } | null>(null);
  useEffect(() => {
    setSaid("");
    const entry: { id: string; text: Promise<string>; ready?: string } = {
      id: file.id,
      text: fetch(`/api/drive/items/${file.id}/words`, { credentials: "same-origin" }).then((reply) => {
        if (!reply.ok) throw new Error(`the words answered ${reply.status}`);
        return reply.text();
      }),
    };
    entry.text.then(
      (text) => (entry.ready = text),
      () => undefined,
    );
    words.current = entry;
  }, [file.id]);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 2500);
    return () => clearTimeout(timer);
  }, [said]);

  async function copy() {
    const entry = words.current;
    if (!entry || entry.id !== file.id) return;
    try {
      if (entry.ready !== undefined) {
        await navigator.clipboard.writeText(entry.ready);
      } else if (typeof ClipboardItem === "function") {
        const blob = entry.text.then((text) => new Blob([text], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).catch(async (why) => {
          console.warn("Accordion copies the words as plain text instead:", why);
          await navigator.clipboard.writeText(await entry.text);
        });
      } else {
        await navigator.clipboard.writeText(await entry.text);
      }
      setSaid("copied");
    } catch (why) {
      console.warn("Accordion couldn't copy the words:", why);
      setSaid("failed");
    }
  }

  return (
    <>
      <button type="button" class="secondary" onClick={() => void copy()}>
        {said === "copied" ? t("viewer.textCopied") : said === "failed" ? t("viewer.copyTextFailed") : t("viewer.copyText")}
      </button>
      <span class="visually-hidden" role="status">
        {said === "copied" ? t("viewer.textCopied") : said === "failed" ? t("viewer.copyTextFailed") : ""}
      </span>
    </>
  );
}

/** `files` are the folder's files, in the folder's order, and `file` is one
 * of them. `onShow` moves to another. */
export function Viewer({
  files,
  file,
  onShow,
  onClose,
}: {
  files: readonly Item[];
  file: Item;
  onShow: (file: Item) => void;
  onClose: () => void;
}) {
  useTabTitle(t("shell.tabTitle", { page: file.name }));
  const position = files.indexOf(file);
  // Steps wrap around, so the buttons never turn off under keyboard focus.
  const step = (by: number) => onShow(files[(position + by + files.length) % files.length]!);
  // A new text file opens ready to edit.
  const [editAsked, setEditing] = useState(() => (history.state as { edit?: boolean } | null)?.edit === true);
  const editing = editAsked && canEditText(file);
  const opensIn = useOpensIn(file);
  const hasWords = useHasWords(file);
  const drive = useDrive();
  const openWith = useOpenWithDocs(drive.notify);
  // A document opens in Docs as it is; other files Docs reads become one.
  const convertible =
    drive.modules.includes("docs") && opensWithDocs(file) && !file.trashed_at && opensIn?.label !== "viewer.openInDocs";
  const dirty = useRef(false);
  /** What to do once the reader agrees to lose their changes. */
  const [discarding, setDiscarding] = useState<(() => void) | null>(null);

  function leave(then: () => void) {
    if (dirty.current) setDiscarding(() => then);
    else then();
  }

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (editing || event.altKey || event.ctrlKey || event.metaKey) return;
      // A video's controls skip back and ahead with the same keys, and
      // play or pause with Space.
      if (event.target instanceof HTMLMediaElement) return;
      // Space plays or pauses a video or song, as in Google Drive, unless
      // it's pressing a button or link.
      if (event.key === " " && !(event.target instanceof Element && event.target.closest("a, button, input, textarea"))) {
        const media = document.querySelector<HTMLMediaElement>("dialog.viewer video, dialog.viewer audio");
        if (!media) return;
        event.preventDefault();
        if (media.paused) void media.play().catch(() => undefined);
        else media.pause();
        return;
      }
      if (files.length < 2) return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });

  return (
    <Dialog title={file.name} class="viewer" onClose={() => leave(onClose)}>
      <div class="viewer-actions">
        {files.length > 1 && !editing && (
          <>
            <span class="viewer-position">
              {t("viewer.position", { position: position + 1, count: files.length })}
            </span>
            <button type="button" class="secondary" onClick={() => step(-1)}>
              {t("viewer.previous")}
            </button>
            <button type="button" class="secondary" onClick={() => step(1)}>
              {t("viewer.next")}
            </button>
          </>
        )}
        {!editing && opensIn && (
          <a class="button secondary" href={opensIn.href} onClick={followLink}>
            {t(opensIn.label)}
          </a>
        )}
        {!editing && convertible && (
          <button type="button" class="secondary" onClick={() => void openWith.open(file)}>
            {t("openWith.action")}
          </button>
        )}
        {!editing && canEditText(file) && (
          <button type="button" class="secondary" onClick={() => setEditing(true)}>
            {t("viewer.edit")}
          </button>
        )}
        {!editing && hasWords && <CopyText file={file} />}
        <a class="button secondary" href={`/api/drive/items/${file.id}/content`} download={file.name}>
          {t("viewer.download")}
        </a>
        <button type="button" onClick={() => leave(onClose)}>
          {t("viewer.close")}
        </button>
      </div>
      {/* Keyed, so each file starts out loading. */}
      <Shown
        key={file.id}
        file={file}
        editing={editing}
        onStop={() => leave(() => setEditing(false))}
        onDirty={(changed) => (dirty.current = changed)}
      />
      {discarding && (
        <ConfirmDialog
          title={t("editor.discardTitle")}
          body={t("editor.discardBody", { name: file.name })}
          confirm={t("editor.discard")}
          onConfirm={async () => {
            dirty.current = false;
            setDiscarding(null);
            discarding();
          }}
          onClose={() => setDiscarding(null)}
        />
      )}
      {openWith.dialog}
    </Dialog>
  );
}

function Shown({
  file,
  editing,
  onStop,
  onDirty,
}: {
  file: Item;
  editing: boolean;
  onStop: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const narrow = useMedia(NARROW);
  const address = `/api/drive/items/${file.id}/preview`;
  // Browsers' PDF viewers take their title from the end of the address.
  const named = `${address}/${encodeURIComponent(file.name)}`;

  if (isText(file)) {
    return <TextFile file={file} editing={editing} onStop={onStop} onDirty={onDirty} />;
  }
  if (file.preview === null) {
    return (
      <div class="viewer-body">
        <div class="viewer-note">
          {file.thumbnail === "picture" && file.sha256 ? (
            <img
              class="viewer-thumbnail"
              src={thumbnailAddress(file)}
              alt=""
            />
          ) : (
            <ItemIcon item={file} />
          )}
          <p>{t("viewer.noPreview", { name: file.name })}</p>
          <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
            {t("viewer.download")}
          </a>
        </div>
      </div>
    );
  }
  if (file.preview === "audio") {
    return (
      <div class="viewer-body">
        <div class="viewer-note viewer-audio">
          {/* A song's cover art, if it has some. */}
          {file.thumbnail === "picture" && file.sha256 ? (
            <img class="viewer-thumbnail" src={thumbnailAddress(file)} alt="" />
          ) : (
            <ItemIcon item={file} />
          )}
          {state === "failed" ? (
            <>
              <p role="alert">{t("viewer.audioFailed", { name: file.name })}</p>
              <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
                {t("viewer.download")}
              </a>
            </>
          ) : (
            // Opening the viewer is a click, so browsers let it play right
            // away.
            <audio src={address} controls autoplay autofocus onError={() => setState("failed")} />
          )}
        </div>
      </div>
    );
  }
  if (file.preview === "convert") {
    return <Converting file={file} address={address} />;
  }
  if (file.preview === "book") {
    return <Book file={file} address={address} />;
  }
  if (file.preview === "font") {
    return <FontSample file={file} address={address} />;
  }
  if (file.preview === "video") {
    return (
      <div class="viewer-body">
        {state === "failed" ? (
          <div class="viewer-note" role="alert">
            <p>{t("viewer.videoFailed", { name: file.name })}</p>
            <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
              {t("viewer.download")}
            </a>
          </div>
        ) : (
          // Opening the viewer is a click, so browsers let it play with
          // sound right away.
          <video
            src={address}
            poster={
              file.thumbnail === "picture" && file.sha256
                ? thumbnailAddress(file)
                : undefined
            }
            controls
            autoplay
            // Focused, so Space plays and pauses it, and the arrows skip.
            autofocus
            playsinline
            onError={() => setState("failed")}
            // A browser that can't decode the picture may play just the
            // sound, with no width or height.
            onLoadedMetadata={(event) => {
              if (event.currentTarget.videoWidth === 0) setState("failed");
            }}
          />
        )}
      </div>
    );
  }
  if (file.preview === "document") {
    return (
      <div class="viewer-body">
        {narrow ? (
          <div class="viewer-note">
            <p>{t("viewer.documentNarrow")}</p>
            <a class="button" href={named} target="_blank" rel="noopener">
              {t("viewer.openPreview")}
            </a>
          </div>
        ) : (
          <div class="viewer-document">
            <p class="viewer-document-note">
              {file.preview_partial ? t("viewer.documentCut", { pages: PREVIEW_PAGES }) : t("viewer.document")}
            </p>
            <iframe src={named} title={file.name} />
          </div>
        )}
      </div>
    );
  }
  if (file.preview === "pdf") {
    return (
      <div class="viewer-body">
        {narrow ? (
          <div class="viewer-note">
            <p>{t("viewer.pdfNarrow")}</p>
            <a class="button" href={named} target="_blank" rel="noopener">
              {t("viewer.openPdf")}
            </a>
          </div>
        ) : (
          <iframe src={named} title={file.name} />
        )}
      </div>
    );
  }
  return (
    <div class="viewer-body">
      {state === "failed" ? (
        <p class="viewer-note error" role="alert">
          {t("viewer.failed", { name: file.name })}
        </p>
      ) : (
        <>
          {state === "loading" && <p class="loading">{t("shell.loading")}</p>}
          <img
            src={address}
            alt={file.name}
            hidden={state === "loading"}
            onLoad={() => setState("shown")}
            onError={() => setState("failed")}
          />
        </>
      )}
    </div>
  );
}

/** A video the server is making a version of that browsers play. It plays
 * as it is if this browser can. If not, the viewer asks the server to make
 * it now, and the folder's list brings the new version once it's ready. */
function Converting({ file, address }: { file: Item; address: string }) {
  const [state, setState] = useState<"trying" | "waiting" | "off">("trying");

  async function ask() {
    try {
      const reply = await api<{ converting: boolean }>("POST", `/api/drive/items/${file.id}/convert`);
      setState(reply.converting ? "waiting" : "off");
    } catch {
      setState("off");
    }
  }

  const download = (
    <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
      {t("viewer.download")}
    </a>
  );
  if (state === "trying") {
    return (
      <div class="viewer-body">
        <video
          src={address}
          poster={file.thumbnail === "picture" && file.sha256 ? thumbnailAddress(file) : undefined}
          controls
          autoplay
          autofocus
          playsinline
          onError={() => void ask()}
          // A browser that can't decode the picture may play only the sound.
          onLoadedMetadata={(event) => {
            if (event.currentTarget.videoWidth === 0) void ask();
          }}
        />
      </div>
    );
  }
  return (
    <div class="viewer-body">
      <div class="viewer-note" role={state === "off" ? "alert" : "status"}>
        {file.thumbnail === "picture" && file.sha256 ? (
          <img class="viewer-thumbnail" src={thumbnailAddress(file)} alt="" />
        ) : (
          <ItemIcon item={file} />
        )}
        <p>{t(state === "waiting" ? "viewer.converting" : "viewer.videoFailed", { name: file.name })}</p>
        {download}
      </div>
    </div>
  );
}

/** What the server read of an e-book, as text. */
interface BookDetails {
  title: string | null;
  authors: string[];
  /** Paragraphs, with a new line between each. */
  description: string | null;
  contents: { title: string; depth: number }[];
}

/** An e-book's cover beside its title, authors, description, and table of
 * contents. */
function Book({ file, address }: { file: Item; address: string }) {
  const [details, setDetails] = useState<BookDetails | "loading" | "failed">("loading");
  useEffect(() => {
    let current = true;
    api<BookDetails>("GET", address).then(
      (found) => current && setDetails(found),
      () => current && setDetails("failed"),
    );
    return () => {
      current = false;
    };
  }, [address]);

  if (details === "loading") {
    return (
      <div class="viewer-body">
        <p class="loading">{t("shell.loading")}</p>
      </div>
    );
  }
  const download = (
    <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
      {t("viewer.download")}
    </a>
  );
  if (details === "failed") {
    return (
      <div class="viewer-body">
        <div class="viewer-note" role="alert">
          <p>{t("viewer.bookFailed", { name: file.name })}</p>
          {download}
        </div>
      </div>
    );
  }
  return (
    <div class="viewer-body">
      <div class="viewer-book">
        <div class="viewer-book-page">
          <div class="viewer-book-cover">
            {file.thumbnail === "picture" && file.sha256 ? (
              <img src={thumbnailAddress(file)} alt="" />
            ) : (
              <ItemIcon item={file} />
            )}
          </div>
          <div class="viewer-book-details">
            <h2>{details.title ?? file.name}</h2>
            {details.authors.length > 0 && (
              <p class="viewer-book-authors">{t("viewer.bookBy", { authors: formatList(details.authors) })}</p>
            )}
            {details.description?.split("\n").map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            <p class="viewer-book-read">{t("viewer.bookRead")}</p>
            {download}
            {details.contents.length > 0 && (
              <>
                <h3>{t("viewer.bookContents")}</h3>
                <ul class="viewer-book-contents">
                  {details.contents.map((entry, index) => (
                    <li key={index} style={{ paddingLeft: `${Math.min(entry.depth, 5) * 20}px` }}>
                      {entry.title}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The sizes a font's sample text shows at, in pixels. */
const FONT_SIZES = [16, 24, 36, 48, 72];

/** Sample text in a font, which the browser loads from the file itself
 * under a name of its own, so it never replaces the page's fonts. Typing
 * changes the sample. */
function FontSample({ file, address }: { file: Item; address: string }) {
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const [sample, setSample] = useState("");
  const family = `accordion-sample-${file.id}`;
  useEffect(() => {
    const face = new FontFace(family, `url("${address}")`);
    let current = true;
    face.load().then(
      () => {
        if (!current) return;
        document.fonts.add(face);
        setState("shown");
      },
      () => current && setState("failed"),
    );
    return () => {
      current = false;
      document.fonts.delete(face);
    };
  }, [address, family]);

  if (state === "loading") {
    return (
      <div class="viewer-body">
        <p class="loading">{t("shell.loading")}</p>
      </div>
    );
  }
  if (state === "failed") {
    return (
      <div class="viewer-body">
        <div class="viewer-note" role="alert">
          <ItemIcon item={file} />
          <p>{t("viewer.fontFailed", { name: file.name })}</p>
          <a class="button" href={`/api/drive/items/${file.id}/content`} download={file.name}>
            {t("viewer.download")}
          </a>
        </div>
      </div>
    );
  }
  const text = sample.trim() === "" ? t("viewer.fontSample") : sample;
  const font = { fontFamily: `"${family}"` };
  return (
    <div class="viewer-body">
      <div class="viewer-font">
        <div class="viewer-font-page">
          <input
            type="text"
            class="viewer-font-try"
            value={sample}
            placeholder={t("viewer.fontTry")}
            aria-label={t("viewer.fontTry")}
            onInput={(event) => setSample(event.currentTarget.value)}
          />
          <p class="viewer-font-letters" style={font}>
            Aa
          </p>
          <p class="viewer-font-alphabet" style={font}>
            ABCDEFGHIJKLMNOPQRSTUVWXYZ
            <br />
            abcdefghijklmnopqrstuvwxyz
            <br />
            0123456789 .,;:!?&@()
          </p>
          {FONT_SIZES.map((size) => (
            <div class="viewer-font-size" key={size}>
              <span class="viewer-font-label">{t("viewer.fontSize", { size })}</span>
              <p style={{ ...font, fontSize: `${size}px` }}>{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
