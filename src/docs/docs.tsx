// Docs (decision 30): the list of documents, and the editor. This module
// and everything it imports load the first time Docs opens.

import "./messages.ts";

import type { ComponentChildren, RefObject } from "preact";
import { deleteSelection, selectAll } from "prosemirror-commands";
import { type Command, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { useLive } from "../shell/live.ts";
import * as Y from "yjs";

import { api, type Session } from "../api.ts";
import { NameDialog, ShareDialog } from "../drive/dialogs.tsx";
import { hiddenItem, RequestAccess } from "../drive/transfers.tsx";
import { ChevronIcon, CloseIcon, MoreIcon } from "../drive/icons.tsx";
import { type Item, canChange } from "../drive/item.ts";
import { formatDate, formatList, type MessageKey, t } from "../i18n.ts";
import { LiveDocument, type LiveStatus, type Visitor, caretPaint } from "../shell/coedit.ts";
import { Face } from "../shell/avatar.tsx";
import { Dialog, problemText } from "../shell/dialog.tsx";
import { rememberAppPage } from "../shell/last-app.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { MenuBar, type MenuBarMenu } from "../shell/menu-bar.tsx";
import { PageTitle, useTabTitle } from "../shell/page.tsx";
import { followLink, navigate, usePath, useQuery } from "../shell/router.ts";
import { TopBar } from "../shell/top-bar.tsx";
import {
  addPicture,
  copyDocument,
  createDocument,
  type DocumentInfo,
  documentPath,
  downloadAddress,
  historyPath,
  nameVersion,
  NEW_DOCUMENT_PATH,
  restoreVersion,
  type DownloadFormat,
  listDocuments,
  openDocument,
  pictureAddress,
  renameDocument,
  changeSettings,
  knownSettings,
  loadSettings,
  newDocumentPage,
  TEMPLATES_PATH,
  type TemplateSource,
  templateState,
} from "./docs-api.ts";
import { builtInName, SaveTemplateDialog, StartRow, TemplateGallery, templatesChanged } from "./templates.tsx";
import {
  type CellFormat,
  changePage,
  createEditor,
  insertField,
  FRAGMENT,
  type Formatting,
  formatting,
  insertPicture,
  insertRule,
  insertTable,
  MAX_ALT,
  redo,
  PICTURE_TYPES,
  removeLink,
  type PictureAt,
  selectedCellElement,
  selectedPicture,
  selectForMenu,
  selectedText,
  selectPicture,
  setLink,
  tableCommands,
  toggle,
  toggleList,
  toggleQuote,
  undo,
  undoPageChanges,
} from "./editor.ts";
import { ColorMenu } from "./color-menu.tsx";
import {
  fitSize,
  type FontChoice,
  fontIsHere,
  fontNamed,
  FONTS,
  fontStack,
  onFontsReplaced,
  packIsOn,
  type Replaced,
  reportReplaced,
  SIZES,
} from "./fonts.ts";
import { MoreFontsDialog } from "./more-fonts.tsx";
import { importedFontsKey } from "../drive/open-with-docs.tsx";
import { loadPackFonts } from "./font-faces.ts";
import {
  AlignIcon,
  BoldIcon,
  BulletsIcon,
  ChecklistIcon,
  ClearFormatIcon,
  CodeIcon,
  DocIcon,
  HighlightIcon,
  IndentLessIcon,
  IndentMoreIcon,
  ItalicIcon,
  LineSpacingIcon,
  LinkIcon,
  MinusIcon,
  NumbersIcon,
  CommentIcon,
  CommentsIcon,
  OutlineIcon,
  PageBreakIcon,
  PictureIcon,
  PlusIcon,
  QuoteIcon,
  RedoIcon,
  RuleIcon,
  StrikeIcon,
  TableIcon,
  TextColorIcon,
  UnderlineIcon,
  UndoIcon,
} from "./icons.tsx";
import {
  fromPoints,
  MARGIN_PRESETS,
  type MarginPreset,
  marginPreset,
  PAGE,
  PAGE_SIZES,
  type PageSetup,
  type PageSize,
  pagePoints,
  readPage,
  toPoints,
  usesInches,
  writePage,
} from "./page-setup.ts";
import {
  type Align,
  ALIGNS,
  BULLET_STYLES,
  type BulletStyle,
  type Layout,
  LINE_PRESETS,
  LIST_SAMPLES,
  NUMBER_STYLES,
  type NumberStyle,
} from "./layout.ts";
import {
  changeIndent,
  currentNumber,
  insertPageBreak,
  type ParagraphSettings,
  restartNumbering,
  setAlign,
  setIndents,
  setLineSpacing,
  setListStyle,
  setParagraph,
  setStyle,
  toggleSpace,
} from "./paragraph.ts";
import { Outline, readShowOutline, saveShowOutline } from "./outline.tsx";
import { readShowRuler, saveShowRuler, SideRuler, TopRuler } from "./ruler.tsx";
import { documentPreview, PagePreview } from "./page-preview.tsx";
import {
  clearDraft,
  COMMENTS_HINT,
  type CommentsView,
  commentRanges,
  deleteComment,
  deleteThread,
  draftOf,
  editComment,
  listComments,
  listPeople,
  replyTo,
  resolveThread,
  setActiveThread,
  showThreads,
  startDraft,
  startThread,
} from "./comments.ts";
import { CommentsMargin, CommentsPanel, MentionPeople, showThreadText, type ThreadActions } from "./comment-cards.tsx";
import {
  geometryOf,
  layOutNow,
  noteAt,
  type PartKind,
  setPageGeometry,
  setPageParts,
  setPartEditing,
  sheetAt,
  showPaper,
} from "./pages.ts";
import { PartEditor } from "./part-editor.ts";
import { contentsPages, contentsStyles, insertContents } from "./contents.ts";
import { footnoteBefore, insertFootnote, NoteEditor } from "./footnotes.ts";
import { addPageNumbers, readParts, watchParts } from "./parts.ts";
import { printDocument } from "./print.ts";
import { HistoryPage, takeRestored } from "./history.tsx";
import { useMedia, useNarrow } from "./media.ts";
import { type ContentsStyle, HEADING_LEVELS, linkFromTyped } from "./schema.ts";
import { clearFormatting, setColor, setFont, setHighlight, setSize, stepFontSize } from "./text-style.ts";
import {
  DocsShortcutsDialog,
  FindBar,
  PreferencesDialog,
  readShowCount,
  saveShowCount,
  WordCountBadge,
  WordCountDialog,
} from "./tools.tsx";

export function Docs({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const path = usePath();
  const opened = /^\/docs\/d\/([^/]+)\/?$/.exec(path)?.[1] ?? null;
  const history = /^\/docs\/d\/([^/]+)\/history\/?$/.exec(path)?.[1] ?? null;
  // A new document gets its file, and its address, as someone starts
  // writing, and stays the same page while the address changes.
  const started = useRef<string | null>(null);
  useEffect(() => rememberAppPage("docs", path), [path]);
  if (history) return <HistoryPage key={history} id={history} session={session} onSignOut={onSignOut} />;
  const editing = path === NEW_DOCUMENT_PATH || opened !== null;
  const inGallery = /^\/docs\/templates\/?$/.test(path);
  return (
    <>
      {!editing && (
        <TopBar session={session} onSignOut={onSignOut} module={t("apps.docs")} home="/docs/" settings="/settings/docs" />
      )}
      {inGallery ? (
        <TemplateGallery />
      ) : editing ? (
        <DocumentPage
          key={opened === null || opened === started.current ? "new" : opened}
          id={opened}
          session={session}
          onSignOut={onSignOut}
          onStarted={(id) => {
            started.current = id;
            navigate(documentPath(id), { replace: true });
          }}
        />
      ) : (
        <DocsHome />
      )}
    </>
  );
}

/** Docs' home: a new document, and the documents the reader has. */
/** Makes a copy and opens it in a new tab, as Google Docs does. The tab
 * opens at once, while the press still lets a page open one, so `id` can
 * still be on its way, such as a draft's file being made. */
async function copyAndOpen(id: string | Promise<string>, name: string, comments: boolean) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const made = await copyDocument(await id, name, comments);
    if (tab) tab.location.href = documentPath(made.id);
    else navigate(documentPath(made.id));
  } catch (problem) {
    tab?.close();
    throw problem;
  }
}

/** **Make a copy**: the copy's name, and whether its comments come too.
 * They're left out unless asked for, as in Google Docs. */
function CopyDialog({
  name,
  onCopy,
  onClose,
}: {
  name: string;
  onCopy: (name: string, comments: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [comments, setComments] = useState(false);
  return (
    <NameDialog
      title={t("docs.copyTitle")}
      submit={t("docs.copySubmit")}
      initial={t("docs.copyName", { name })}
      file
      onSubmit={(copyName) => onCopy(copyName, comments)}
      onClose={onClose}
    >
      <label class="choice">
        <input type="checkbox" checked={comments} onChange={(event) => setComments(event.currentTarget.checked)} />
        {t("docs.copyComments")}
      </label>
    </NameDialog>
  );
}

/** A document just moved to the trash from its own page, which Docs' home
 * then tells of, with **Undo**. */
let trashedFromPage: DocumentInfo | null = null;

function DocsHome() {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<{
    document: DocumentInfo;
    place: MenuPlace;
    byKeyboard: boolean;
  } | null>(null);
  const [renaming, setRenaming] = useState<DocumentInfo | null>(null);
  const [copying, setCopying] = useState<DocumentInfo | null>(null);
  const [notice, setNotice] = useState<HomeNotice | null>(null);

  function load() {
    listDocuments().then(
      (found) => setDocuments(found.documents),
      () => setError(t("docs.loadFailed")),
    );
  }

  useEffect(load, []);
  // A new document starts with the reader's default page, so it's ready
  // before they choose one.
  useEffect(() => void loadSettings().catch(() => undefined), []);

  function changed(document: DocumentInfo) {
    setDocuments((now) => now && now.map((other) => (other.id === document.id ? document : other)));
  }

  // A document moved to the trash from its own page says so here.
  useEffect(() => {
    const document = trashedFromPage;
    trashedFromPage = null;
    if (document) trashed(document);
  }, []);

  async function trash(document: DocumentInfo) {
    try {
      await api("DELETE", `/api/drive/items/${document.id}`);
    } catch (problem) {
      setNotice({ text: problemText(problem), problem: true });
      return;
    }
    setDocuments((now) => now && now.filter((other) => other.id !== document.id));
    trashed(document);
  }

  function trashed(document: DocumentInfo) {
    // Someone else's document goes to its owner's trash, and only the
    // owner can put it back, as in Drive.
    if (document.access !== "owner") {
      setNotice({ text: t("drive.trashedSharedOne", { name: document.name }) });
      return;
    }
    setNotice({
      text: t("drive.trashedOne", { name: document.name }),
      async undo() {
        try {
          await api("POST", `/api/drive/items/${document.id}/restore`);
          setNotice({ text: t("drive.restoredOne", { name: document.name }) });
        } catch (problem) {
          setNotice({ text: problemText(problem), problem: true });
        }
        load();
      },
    });
  }

  function entries(document: DocumentInfo): MenuEntry[] {
    const entries: MenuEntry[] = [
      {
        label: t("shortcuts.newTab"),
        onSelect: () => window.open(documentPath(document.id), "_blank", "noopener"),
      },
      // Viewers can copy too: the copy is theirs, in their own Docs.
      { label: t("docs.copyMenu"), onSelect: () => setCopying(document) },
    ];
    if (canChange(document.access)) {
      entries.push({ label: t("drive.rename"), onSelect: () => setRenaming(document) }, SEPARATOR, {
        label: t("drive.toTrash"),
        onSelect: () => void trash(document),
      });
    }
    return entries;
  }

  return (
    <main class="page docs-home">
      <div class="page-head">
        <PageTitle bare>{t("docs.title")}</PageTitle>
      </div>
      <StartRow />
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <section class="docs-recent" aria-labelledby="docs-recent-title">
        <div class="docs-recent-head">
          <h2 id="docs-recent-title">{t("docs.recent")}</h2>
          <a href="/drive/place/docs" onClick={followLink}>
            {t("docs.showInDrive")}
          </a>
        </div>
        {documents === null ? (
          !error && <p class="loading">{t("shell.loading")}</p>
        ) : documents.length === 0 ? (
          <p class="hint">{t("docs.none")}</p>
        ) : (
          <ul class="docs-grid">
            {documents.map((document) => (
              <li key={document.id}>
                <DocumentCard
                  document={document}
                  menuOpen={menu?.document.id === document.id}
                  onMenu={(place, byKeyboard) => setMenu({ document, place, byKeyboard })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      {menu && (
        <Menu
          label={t("drive.actionsFor", { name: menu.document.name })}
          entries={entries(menu.document)}
          place={menu.place}
          align="end"
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {renaming && (
        <NameDialog
          title={t("drive.renameNamed", { name: renaming.name })}
          submit={t("drive.rename")}
          initial={renaming.name}
          file
          onSubmit={async (name) => {
            const named = await renameDocument(renaming.id, name);
            changed({ ...renaming, name: named });
            setRenaming(null);
            setNotice({ text: t("drive.renamed", { name: named }) });
          }}
          onClose={() => setRenaming(null)}
        />
      )}
      {copying && (
        <CopyDialog
          name={copying.name}
          onCopy={async (name, comments) => {
            await copyAndOpen(copying.id, name, comments);
            setCopying(null);
            load();
          }}
          onClose={() => setCopying(null)}
        />
      )}
      {notice && (
        <div class="notice-area" role="status">
          <HomeNoticeView notice={notice} onClose={() => setNotice(null)} />
        </div>
      )}
    </main>
  );
}

/** A document on Docs' home: the top of its page as the editor shows it,
 * its name, who owns it if someone shared it, and when it last changed. */
function DocumentCard({
  document,
  menuOpen,
  onMenu,
}: {
  document: DocumentInfo;
  menuOpen: boolean;
  /** Opens the document's menu, from its button or a right-click. */
  onMenu: (place: MenuPlace, byKeyboard: boolean) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div class="docs-card-frame">
      <a
        class="docs-card"
        href={documentPath(document.id)}
        onClick={followLink}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY }, false);
        }}
      >
        <span class={failed ? "docs-card-page" : "docs-card-page has-page"} aria-hidden="true">
          {failed ? <DocIcon /> : <PagePreview source={documentPreview(document)} onError={() => setFailed(true)} />}
        </span>
        <span class="docs-card-name">
          <span class="docs-card-icon">
            <DocIcon />
          </span>
          <span class="docs-card-title">{document.name}</span>
        </span>
        {document.owner && <span class="docs-card-meta">{document.owner}</span>}
        <span class="docs-card-meta">{formatDate(document.modified_at)}</span>
      </a>
      <button
        type="button"
        class="icon-button docs-card-more"
        title={t("docs.more")}
        aria-label={t("drive.moreActions", { name: document.name })}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => onMenu({ under: event.currentTarget }, event.detail === 0)}
      >
        <MoreIcon />
      </button>
    </div>
  );
}

/** Something that just happened on Docs' home, such as a document moved to
 * the trash, with a way to undo it. */
interface HomeNotice {
  text: string;
  problem?: boolean;
  undo?: () => Promise<void>;
  /** Stays until closed, or until whoever showed it takes it away. */
  lasting?: boolean;
}

function HomeNoticeView({ notice, onClose }: { notice: HomeNotice; onClose: () => void }) {
  // Notices go after a while, as Drive's do.
  useEffect(() => {
    if (notice.lasting) return;
    const timer = window.setTimeout(onClose, 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div class={notice.problem ? "notice problem" : "notice"}>
      <span>{notice.text}</span>
      {notice.undo && (
        <button
          type="button"
          class="link notice-undo"
          onClick={() => {
            const undo = notice.undo!;
            onClose();
            void undo();
          }}
        >
          {t("drive.undo")}
        </button>
      )}
      <button type="button" class="icon-button" aria-label={t("dialog.close")} onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

/** A document open for editing, with everyone else who has it open. A new
 * document (`id` null) starts in the browser alone, and gets its file once
 * something in it changes. */
function DocumentPage({
  id,
  session,
  onSignOut,
  onStarted,
}: {
  id: string | null;
  session: Session;
  onSignOut: () => void;
  /** A new document has its file, with this ID. */
  onStarted: (id: string) => void;
}) {
  // What the page opened. A new document's address changes once it has a
  // file, but it's the same page.
  const [opening] = useState(id);
  // What a new document starts from, if it's from a template.
  const [source] = useState(draftSource);
  // A new document waits for the template's contents and the reader's
  // default page, if they haven't arrived.
  const [info, setInfo] = useState<DocumentInfo | null>(() => (opening || source || !knownSettings() ? null : draftInfo(null)));
  /** The template's contents, for the editor to start from. */
  const startState = useRef<Uint8Array | null>(null);
  const [failed, setFailed] = useState(false);
  // A document the reader can't open, or that doesn't exist.
  const [hidden, setHidden] = useState(false);
  const [status, setStatus] = useState<LiveStatus>(opening ? "connecting" : "live");
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [format, setFormat] = useState<Formatting | null>(null);
  const [linking, setLinking] = useState<{ href: string } | null>(null);
  const [describing, setDescribing] = useState<PictureAt | null>(null);
  // What to do to the picture once its alt text dialog has gone, since the
  // document can't have focus, or select it, while the dialog is open.
  const described = useRef<{ picture: PictureAt; alt?: string } | null>(null);
  const [sharing, setSharing] = useState<Item | null>(null);
  const [page, setPage] = useState<PageSetup | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [spacing, setSpacing] = useState<Layout | null>(null);
  const [restarting, setRestarting] = useState<number | null>(null);
  // The find panel, with what it looked for first and how many times Ctrl+F
  // has asked for it, so asking again puts focus back in it.
  const [finding, setFinding] = useState<{ initial: string; request: number } | null>(null);
  const [counting, setCounting] = useState(false);
  const [showCount, setShowCount] = useState(readShowCount);
  const [listingKeys, setListingKeys] = useState(false);
  const [choosingPreferences, setChoosingPreferences] = useState(false);
  const [outlined, setOutlined] = useState(readShowOutline);
  const [ruled, setRuled] = useState(readShowRuler);
  const [coloringCell, setColoringCell] = useState(false);
  const [editMenu, setEditMenu] = useState<{ place: MenuPlace; byKeyboard: boolean; entries: MenuEntry[] } | null>(null);
  const menuKey = useRef(false);
  const [namingCurrent, setNamingCurrent] = useState(false);
  // A version just restored from the history, with Undo.
  const [restoreNotice, setRestoreNotice] = useState<HomeNotice | null>(() => {
    const done = opening ? takeRestored(opening) : null;
    if (!done || !opening) return null;
    return {
      text: done.text,
      async undo() {
        try {
          await restoreVersion(opening, done.previous);
          setRestoreNotice({ text: t("docs.restoreUndone") });
        } catch (problem) {
          setRestoreNotice({ text: problemText(problem), problem: true });
        }
      },
    };
  });
  // The document's comments, the thread someone's looking at, and whether
  // the comments panel is open.
  const [comments, setComments] = useState<CommentsView | null>(null);
  const [activeThread, setActiveThreadId] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mount = useRef<HTMLDivElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const choosePictures = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const view = useRef<EditorView | null>(null);
  // A header or footer someone is editing, which the toolbar and menus
  // work on in place of the document.
  const partEditor = useRef<PartEditor | null>(null);
  const [editingPart, setEditingPart] = useState<PartKind | null>(null);
  // A footnote's note someone is editing at the bottom of its page, which
  // the toolbar works on in place of the document.
  const noteEditor = useRef<NoteEditor | null>(null);
  const stopParts = useRef<(() => void) | null>(null);
  const documentElement = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const live = useRef<LiveDocument | null>(null);
  /** The file's ID, once there is one. */
  const fileId = useRef(opening);
  const making = useRef<Promise<string> | null>(null);
  useTabTitle(t("shell.tabTitle", { page: info?.name ?? t("docs.title") }));

  useEffect(() => {
    if (!opening) return;
    let current = true;
    // The font pack's list first, so the editor keeps a document's pack
    // fonts.
    Promise.all([openDocument(opening), loadPackFonts()]).then(
      ([opened]) => current && setInfo(opened),
      (problem: unknown) => current && (hiddenItem(problem) ? setHidden(true) : setFailed(true)),
    );
    return () => {
      current = false;
    };
  }, [opening]);

  useEffect(() => {
    if (opening || info) return;
    let current = true;
    // Without settings, the page follows the browser's region.
    const settings = loadSettings().catch(() => null);
    const state = source ? templateState(source.from) : Promise.resolve(null);
    Promise.all([state, settings, loadPackFonts()]).then(
      ([started]) => {
        if (!current) return;
        startState.current = started;
        setInfo(draftInfo(source?.name ?? null));
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, []);

  // Commenters see the document as viewers do, and comment on it.
  const readOnly = info ? !canChange(info.access) : false;
  const loaded = info !== null;

  // The editor appears once the document has arrived from the server, so
  // it never starts from an empty page of its own. A new document's
  // editor starts at once.
  useEffect(() => {
    if (!loaded) return;
    const id = fileId.current;
    const me = { name: session.user.display_name, id: session.user.id };
    const document = id
      ? new LiveDocument(liveAddress(id), checkAddress(id), me, (next) => {
          setStatus(next);
          if (next === "live" && !view.current) start(document);
        })
      : new LiveDocument(null, "", me, (next) => {
          // Joining the file just made isn't news: the page is already here.
          if (next !== "connecting") setStatus(next);
        });
    live.current = document;
    const others = () => setVisitors(document.visitors());
    document.awareness.on("change", others);
    const pageMap = document.doc.getMap<unknown>(PAGE);
    const showPage = () => setPage(readPage(pageMap));
    pageMap.observe(showPage);
    let firstChange: (() => void) | null = null;
    if (!id) {
      const started = startState.current;
      if (started) {
        Y.applyUpdate(document.doc, started);
        // Docs' own templates take the reader's paper, and keep their
        // margins. A document used as a template keeps its whole page.
        const setup = readPage(pageMap);
        if (setup && source && "builtIn" in source.from) {
          writePage(pageMap, { ...setup, size: newDocumentPage().size });
        }
      } else {
        // The same single empty paragraph the server's new documents have.
        document.doc.getXmlFragment(FRAGMENT).insert(0, [new Y.XmlElement("paragraph")]);
      }
      start(document);
      firstChange = () => {
        if (fileId.current) {
          document.doc.off("update", firstChange!);
          return;
        }
        void makeFile().catch(() => undefined);
      };
      document.doc.on("update", firstChange);
    }
    return () => {
      closePart();
      closeNote();
      stopParts.current?.();
      stopParts.current = null;
      if (firstChange) document.doc.off("update", firstChange);
      pageMap.unobserve(showPage);
      document.awareness.off("change", others);
      view.current?.destroy();
      view.current = null;
      document.close();
      live.current = null;
    };
  }, [loaded, readOnly]);

  function start(document: LiveDocument) {
    if (!mount.current) return;
    view.current = createEditor(mount.current, document, {
      readOnly,
      // Pages lay out and others edit while a header, footer, or note is
      // open, and the toolbar stays on what's being edited.
      onChange: () => {
        const editor = target();
        if (editor) setFormat(formatting(editor.state));
      },
      onLink: () => startLink(),
      pictureAddress: (hash) => pictureAddress(fileId.current ?? "", hash),
      onPictures: (files) => void addPictures(files),
      onAltText: () => startAltText(),
      onOpenPart: (kind, sheet) => openPart(kind, sheet),
      onOpenNote: (pos) => openNote(pos),
      onInsertFootnote: () => addFootnote(),
      // The editor keeps these from when it was made, so they reach the
      // page's latest state through a ref.
      onComment: () => latestComments.current.startComment(),
      onCommentClick: (thread) => latestComments.current.lookAtThread(thread, false),
    });
    const editor = view.current;
    stopParts.current = watchParts(document.doc, (parts) => setPageParts(editor, parts));
    // Going back to the text closes a header, a footer, or a note.
    editor.dom.addEventListener("mousedown", () => {
      closePart();
      closeNote();
    });
    keepClearOfHeader();
    setFormat(formatting(view.current.state));
    // A new document, or one from before page setup, gets the paper of the
    // first editor to open it.
    const pageMap = document.doc.getMap<unknown>(PAGE);
    if (!readOnly && !readPage(pageMap)) writePage(pageMap, newDocumentPage());
    undoPageChanges(editor, pageMap);
    setPage(readPage(pageMap));
    view.current.focus();
  }

  /** Loads the document's comments, once it has a file. */
  const loadingComments = useRef(0);
  async function loadComments() {
    const id = fileId.current;
    if (!id) return;
    const request = ++loadingComments.current;
    try {
      const loaded = await listComments(id);
      if (request === loadingComments.current) setComments(loaded);
    } catch {
      // The next hint, or reconnecting, tries again.
    }
  }
  useEffect(() => {
    if (loaded) void loadComments();
  }, [loaded]);
  useLive(COMMENTS_HINT, (ids) => {
    if (fileId.current && (!ids || ids.includes(fileId.current))) void loadComments();
  });
  // The editor highlights each thread's text once both have arrived.
  const editorReady = format !== null;
  useEffect(() => {
    if (view.current && comments) showThreads(view.current, comments.threads);
  }, [comments, editorReady]);
  useEffect(() => {
    if (view.current) setActiveThread(view.current, activeThread);
  }, [activeThread, editorReady]);

  // A link from the bell names the thread to look at, as `?comment=`.
  const linkedThread = useQuery("comment");
  useEffect(() => {
    if (!linkedThread || !comments || !view.current) return;
    if (comments.threads.some((thread) => thread.id === linkedThread)) {
      setActiveThreadId(linkedThread);
      if (!marginFits) setCommentsOpen(true);
      showThreadText(view.current, linkedThread);
    }
    navigate(location.pathname, { replace: true });
  }, [linkedThread, comments, editorReady]);

  /** Everyone else who can open the document, for mentions. A draft that
   * has no file yet is the person's own. */
  function loadPeople() {
    return fileId.current ? listPeople(fileId.current) : Promise.resolve([]);
  }

  const canComment = comments?.can_comment ?? (!readOnly || info?.access === "commenter");
  /** Shows the results of a change to the comments: the server answers
   * each one with every thread. */
  function changedComments(result: CommentsView) {
    // Any answer that comes in from before is out of date.
    loadingComments.current++;
    setComments(result);
  }
  const threadActions: ThreadActions = {
    reply: async (thread, text, mentions) => changedComments(await replyTo(await makeFile(), thread, text, mentions)),
    resolve: async (thread, resolved) => {
      changedComments(await resolveThread(await makeFile(), thread, resolved));
      if (resolved) setActiveThreadId(null);
    },
    edit: async (thread, comment, text, mentions) =>
      changedComments(await editComment(await makeFile(), thread, comment, text, mentions)),
    remove: async (thread, comment) =>
      changedComments(
        comment === null ? await deleteThread(await makeFile(), thread) : await deleteComment(await makeFile(), thread, comment),
      ),
  };

  /** Starts a comment on the selected text, as Google Docs' **Add
   * comment**. */
  function startComment() {
    const main = view.current;
    if (!main || !canComment) return;
    closePart();
    closeNote();
    if (!startDraft(main)) {
      tell(t("docs.commentSelectFirst"));
      return;
    }
    setActiveThreadId(null);
    if (!marginFits) setCommentsOpen(true);
  }

  async function sendDraft(text: string, mentions: string[]) {
    const main = view.current;
    const draft = main && draftOf(main.state);
    if (!main || !draft) return;
    const before = new Set(comments?.threads.map((thread) => thread.id));
    const result = await startThread(await makeFile(), draft, draft.quote, text, mentions);
    clearDraft(main);
    changedComments(result);
    setActiveThreadId(result.threads.find((thread) => !before.has(thread.id))?.id ?? null);
    main.focus();
  }

  function cancelDraft() {
    if (view.current) {
      clearDraft(view.current);
      view.current.focus();
    }
  }

  /** Looks at a thread, or at none: a click in its text, or on its card.
   * On narrower screens the panel opens to show it. */
  function lookAtThread(thread: string | null, fromCard: boolean) {
    setActiveThreadId(thread);
    if (thread && !marginFits && !fromCard) setCommentsOpen(true);
    if (thread && fromCard && view.current) showThreadText(view.current, thread);
  }

  /** Opens the version history, for editors, as Google Docs' Ctrl+Alt+Shift+H. */
  async function seeHistory() {
    if (readOnly) return;
    try {
      navigate(historyPath(await makeFile()));
    } catch {
      // makeFile says what went wrong.
    }
  }

  // Keys and the editor keep these from when they were set up, so they
  // reach the page's latest state through a ref.
  const latestComments = useRef({ startComment, lookAtThread, seeHistory });
  latestComments.current = { startComment, lookAtThread, seeHistory };

  // The header covers the top of the window as the page scrolls. Its
  // height goes to the style sheet, for the outline and for headings the
  // outline scrolls to, and to the editor, so the caret never hides under
  // it as typing or the arrow keys scroll the page.
  const covered = useRef(0);
  function keepClearOfHeader() {
    const top = covered.current;
    view.current?.setProps({
      scrollThreshold: { top: top + 8, bottom: 0, left: 0, right: 0 },
      scrollMargin: { top: top + 24, bottom: 24, left: 5, right: 5 },
    });
  }
  useEffect(() => {
    const whole = header.current;
    const toolbar = tools.current;
    const page = documentElement.current;
    if (!whole || !toolbar || !page) return;
    const measure = () => {
      // On phones the header isn't a box of its own and only the toolbar
      // stays in view.
      covered.current = getComputedStyle(whole).display === "contents" ? toolbar.offsetHeight : whole.offsetHeight;
      page.style.setProperty("--docs-header-height", `${covered.current}px`);
      keepClearOfHeader();
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(whole);
    watcher.observe(toolbar);
    addEventListener("resize", measure);
    return () => {
      watcher.disconnect();
      removeEventListener("resize", measure);
    };
  }, [loaded]);

  /** The file's ID, making the file first for a new document. Its state
   * becomes the file's, and what changes meanwhile goes in on joining. */
  function makeFile(): Promise<string> {
    if (fileId.current) return Promise.resolve(fileId.current);
    making.current ??= (async () => {
      const document = live.current;
      if (!document) throw new Error("closed");
      const made = await createDocument(newDocumentPage().size, Y.encodeStateAsUpdate(document.doc), source?.name, source?.from);
      if (source) templatesChanged();
      fileId.current = made.id;
      setInfo(made);
      document.join(liveAddress(made.id), checkAddress(made.id));
      onStarted(made.id);
      return made.id;
    })().catch((problem: unknown) => {
      // The next change tries again.
      making.current = null;
      setError(t("docs.makeFailed", { problem: problemText(problem) }));
      throw problem;
    });
    return making.current;
  }

  function numberPages(kind: PartKind, fromSecond: boolean) {
    const document = live.current;
    if (!document) return;
    closePart();
    addPageNumbers(document.doc, kind, fromSecond);
    view.current?.focus();
  }

  // The page on screen is as wide as the paper, with its margins, and
  // shows the document on sheets of it, except on phones, where the text
  // takes the screen's width.
  const narrow = useNarrow();
  // Cards go beside the page where there's room for them as well as the
  // page and the outline, and in the panel otherwise.
  const marginFits = useMedia(outlined ? "(min-width: 1432px)" : "(min-width: 1200px)");
  // The rulers follow the sheets, so phones, which have none, don't show
  // them.
  const rulers = ruled && !narrow && format !== null ? page : null;
  const inches = usesInches();
  useEffect(() => {
    if (narrow) closePart();
    const element = mount.current;
    if (!element) return;
    showPaper(element, page);
    if (view.current) setPageGeometry(view.current, page && !narrow ? geometryOf(page) : null);
  }, [page, info, narrow, format !== null]);

  // Ctrl+P prints the document, not the editor around it, Ctrl+O opens
  // another document rather than a file from the computer, and Ctrl+F finds
  // in the document, as in Google Docs. Ctrl+Alt+M comments here too, for
  // commenters, whose text doesn't take keys, and when the text isn't
  // focused; the editor's own keymap gets it first otherwise.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.altKey && event.code === "KeyM" && !event.defaultPrevented) {
        if (document.querySelector("dialog[open]")) return;
        event.preventDefault();
        latestComments.current.startComment();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.altKey && event.shiftKey && event.code === "KeyH") {
        if (document.querySelector("dialog[open]")) return;
        event.preventDefault();
        latestComments.current.seeHistory();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      // A dialog that's open keeps its keys, so Ctrl+F doesn't open the
      // find panel behind it.
      if (document.querySelector("dialog[open]") && ["f", "h", "/"].includes(key)) return;
      if (event.shiftKey) {
        if (event.code === "KeyC") setCounting(true);
        else return;
      } else if (key === "p") void print();
      else if (key === "o") setChoosing(true);
      else if (key === "f" || key === "h") startFind();
      else if (key === "/") setListingKeys(true);
      else return;
      event.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  async function print(note = "") {
    setError("");
    if (note) tell(note);
    try {
      const id = await makeFile();
      const current = view.current;
      if (!current) throw new Error("closed");
      const name = info?.name.replace(/\.html?$/i, "") ?? "";
      await printDocument(current.state.doc, readParts(live.current!.doc), page ?? newDocumentPage(), name, (hash) =>
        pictureAddress(id, hash),
      );
    } catch {
      setNotice("");
      setError(t("docs.printFailed"));
    }
  }

  async function download(format: DownloadFormat) {
    let id: string;
    try {
      id = await makeFile();
    } catch {
      return;
    }
    const link = document.createElement("a");
    // Word and OpenDocument get each table of contents entry's page
    // number as the pages show it.
    const pages = (format === "docx" || format === "odt") && view.current ? contentsPages(view.current) : null;
    link.href = downloadAddress(id, format, pages);
    // The server names the file after the document, with the format's
    // extension.
    link.download = "";
    link.click();
  }

  /** Adds pictures where the caret is, one after another, each once the
   * server has checked and shrunk it. */
  async function addPictures(files: File[]) {
    setError("");
    for (const file of files) {
      setNotice(t("docs.addingPicture"));
      try {
        const added = await addPicture(await makeFile(), file);
        run(insertPicture(added.hash));
      } catch (problem) {
        setError(problemText(problem));
        break;
      }
    }
    setNotice("");
  }

  /** The editor the toolbar and menus work on: an open header's or
   * footer's, or the document's. */
  function target(): EditorView | null {
    return noteEditor.current?.view ?? partEditor.current?.view ?? view.current;
  }

  function run(command: Command) {
    const editor = target();
    if (!editor) return;
    command(editor.state, editor.dispatch, editor);
    editor.focus();
  }

  /** Undo or redo. An open note has no history of its own: its changes
   * are the document's, so they're undone there, as Ctrl+Z in the note
   * does. */
  function runHistory(command: Command) {
    const editor = noteEditor.current ? view.current : target();
    if (!editor) return;
    command(editor.state, editor.dispatch, editor);
    // An undo that takes the footnote away closes its note, which puts
    // focus back in the text.
    (noteEditor.current?.view ?? target())?.focus();
  }

  /** Runs a command while focus stays where it is, such as in the find
   * panel. */
  function apply(command: Command) {
    const editor = target();
    if (editor) command(editor.state, editor.dispatch, editor);
  }

  /** Opens the header or footer of sheet `sheet` for editing. */
  function openPart(kind: PartKind, sheet: number) {
    const document = live.current;
    const main = view.current;
    if (!document || !main || readOnly) return;
    closePart();
    const editor = new PartEditor(kind, sheet, document, {
      // The editor changes while it's being made, before it's open here.
      onChange: () => partEditor.current && setFormat(formatting(partEditor.current.view.state)),
      onLink: () => startLink(),
      onClose: () => {
        closePart();
        view.current?.focus();
      },
      pictureAddress: (hash) => pictureAddress(fileId.current ?? "", hash),
    });
    partEditor.current = editor;
    setEditingPart(kind);
    setPartEditing(main, { kind, sheet, element: editor.element });
    // The margin shows the editor once the pages are laid out, and only
    // then can it take focus.
    layOutNow(main);
    editor.view.focus();
    setFormat(formatting(editor.view.state));
  }

  function closePart() {
    const editor = partEditor.current;
    if (!editor) return;
    partEditor.current = null;
    setEditingPart(null);
    if (view.current) {
      setPartEditing(view.current, null);
      setFormat(formatting(view.current.state));
    }
    editor.close();
  }

  /** Opens the note of the footnote at `pos` for editing, at the bottom of
   * its page. */
  function openNote(pos: number) {
    const main = view.current;
    if (!main || readOnly) return;
    closePart();
    closeNote();
    const editor = new NoteEditor(main, pos, {
      onChange: () => noteEditor.current && setFormat(formatting(noteEditor.current.view.state)),
      onLink: () => startLink(),
      // Escape goes back to the text, just after the footnote's number.
      onClose: () => {
        const at = noteAt(main);
        closeNote();
        const node = at === null ? null : main.state.doc.nodeAt(at);
        if (at !== null && node)
          main.dispatch(main.state.tr.setSelection(TextSelection.create(main.state.doc, at + node.nodeSize)));
        main.focus();
      },
    });
    noteEditor.current = editor;
    // The page shows the editor once the pages are laid out, and only then
    // can it take focus.
    layOutNow(main);
    editor.focus();
    setFormat(formatting(editor.view.state));
  }

  function closeNote() {
    const editor = noteEditor.current;
    if (!editor) return;
    noteEditor.current = null;
    editor.close();
    if (view.current) setFormat(formatting(view.current.state));
  }

  /** Puts a footnote where the caret is in the text, and opens its note,
   * as Google Docs does. */
  function addFootnote() {
    const main = view.current;
    if (!main || readOnly || partEditor.current) return;
    closeNote();
    if (!insertFootnote(main.state, main.dispatch)) return;
    const pos = footnoteBefore(main.state);
    if (pos !== null) openNote(pos);
  }

  /** Puts a table of contents where the caret is in the text. */
  function addContents(style: ContentsStyle) {
    const main = view.current;
    if (!main || readOnly || partEditor.current) return;
    closeNote();
    insertContents(style)(main.state, main.dispatch);
    main.focus();
  }

  /** Opens the header or footer of the page the caret is on. */
  function openPartHere(kind: PartKind) {
    const main = view.current;
    if (main) openPart(kind, sheetAt(main, main.state.selection.head));
  }

  /** Opens the find panel, looking for the selected words if there are
   * some, or puts focus back in it. */
  function startFind() {
    const editor = view.current;
    if (!editor) return;
    const selected = selectedText(editor.state);
    const initial = selected.length <= 100 && !selected.includes("\n") ? selected : "";
    setFinding((now) => (now ? { ...now, request: now.request + 1 } : { initial, request: 0 }));
  }

  function stopFind() {
    setFinding(null);
    view.current?.focus();
  }

  function startLink() {
    const editor = target();
    if (!editor) return;
    const now = formatting(editor.state);
    const selected = selectedText(editor.state);
    setLinking({
      href: now.link ?? (linkFromTyped(selected) && /\.\w/.test(selected) ? selected : ""),
    });
  }

  function startSpacing() {
    const layout = view.current && formatting(view.current.state).layout;
    if (layout) setSpacing(layout);
  }

  function startRestart() {
    if (view.current) setRestarting(currentNumber(view.current.state));
  }

  function startAltText() {
    const picture = view.current && selectedPicture(view.current.state);
    if (picture) setDescribing(picture);
  }

  useEffect(() => {
    const done = described.current;
    if (describing || !done) return;
    described.current = null;
    run(selectPicture(done.picture, done.alt));
  }, [describing]);

  async function share() {
    try {
      const id = await makeFile();
      setSharing(await api<Item>("GET", `/api/drive/items/${id}`));
    } catch (problem) {
      setError(problemText(problem));
    }
  }

  async function copy(name: string, comments: boolean) {
    await copyAndOpen(makeFile(), name, comments);
    setCopying(false);
  }

  function savedTemplate(template: DocumentInfo) {
    setSavingTemplate(false);
    tell(t("docs.templateSaved", { name: template.name.replace(/\.html$/i, "") }));
    view.current?.focus();
  }

  /** Moves the document to the trash and goes back to Docs' home, which
   * offers **Undo**, as Google Docs does. Edits not yet saved aren't lost:
   * the server keeps them until the file is deleted for good, so they're
   * there again if it's restored. A draft with no file only closes. */
  async function moveToTrash() {
    let id: string | null = fileId.current;
    if (!id && making.current) {
      try {
        id = await making.current;
      } catch {
        id = null;
      }
    }
    if (id && info) {
      try {
        await api("DELETE", `/api/drive/items/${id}`);
      } catch (problem) {
        setError(problemText(problem));
        return;
      }
      trashedFromPage = { ...info, id };
    }
    navigate("/docs/");
  }

  async function rename(name: string): Promise<string> {
    return renameDocument(await makeFile(), name);
  }

  /** A notice that goes away by itself after a while. */
  function tell(text: string) {
    clearTimeout(noticeTimer.current);
    setNotice(text);
    noticeTimer.current = setTimeout(() => setNotice((now) => (now === text ? "" : now)), 10_000);
  }
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // Says which font Docs uses for each one it doesn't have, such as in a
  // paste, once for each font while the page is open.
  const toldFonts = useRef(new Set<string>());
  useEffect(
    () =>
      onFontsReplaced((replaced) => {
        const fresh = replaced.filter((each) => !toldFonts.current.has(each.from.toLowerCase()));
        if (!fresh.length) return;
        for (const each of fresh) toldFonts.current.add(each.from.toLowerCase());
        tell(
          fresh
            .map((each) => {
              const key = each.kind === "away" && !packIsOn() ? "docs.fontPackOff" : FONT_NOTICES[each.kind];
              return t(key, { from: each.from, to: each.to });
            })
            .join(" "),
        );
      }),
    [],
  );
  // A document just made from a file says which fonts Docs used in place
  // of the ones the file named, once.
  useEffect(() => {
    if (!id) return;
    let fonts: Replaced[] = [];
    try {
      const key = importedFontsKey(id);
      fonts = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Replaced[];
      sessionStorage.removeItem(key);
    } catch {
      return;
    }
    for (const each of fonts) reportReplaced(each);
  }, [id]);

  /** Cut or copy from the menu, which browsers allow right after a click. */
  function clipboard(action: "cut" | "copy") {
    const editor = target();
    if (!editor) return;
    editor.focus();
    if (!document.execCommand(action)) tell(t("docs.clipboardKeys"));
  }

  /** Paste from the menu. Browsers ask first, or don't allow it, since
   * only a key press shows the person chose to paste. */
  async function paste(plain: boolean) {
    const editor = target();
    if (!editor) return;
    editor.focus();
    try {
      if (plain) {
        editor.pasteText(await navigator.clipboard.readText());
        return;
      }
      for (const item of await navigator.clipboard.read()) {
        const picture = item.types.find((type) => PICTURE_TYPES.includes(type));
        if (item.types.includes("text/html")) editor.pasteHTML(await (await item.getType("text/html")).text());
        else if (picture)
          await addPictures([
            new File([await item.getType(picture)], "picture", {
              type: picture,
            }),
          ]);
        else if (item.types.includes("text/plain")) editor.pasteText(await (await item.getType("text/plain")).text());
        else continue;
        return;
      }
    } catch {
      tell(t("docs.pasteKeys"));
    }
  }

  /** Opens the right-click menu in the text, header, footer, or note:
   * what the Edit, Insert, and Format menus offer for what's there, such as
   * a table's rows and columns, as Google Docs does. Shift and right-click
   * shows the browser's own menu, for its spelling suggestions. On a touch
   * screen, pressing and holding keeps the browser's selecting, except in a
   * table or on a picture, whose tools are at the far end of the toolbar. */
  function openEditMenu(event: MouseEvent) {
    const editor = target();
    const at = event.target as Element;
    if (!editor || !editor.dom.contains(at) || event.shiftKey) return;
    const pointer = "pointerType" in event ? (event as PointerEvent).pointerType : "mouse";
    if (pointer === "touch" && !at.closest("td, th, img")) return;
    // The menu key and Shift+F10 open it at the caret, leaving the
    // selection as it is. Browsers send their event as if from the mouse,
    // so the key itself says.
    const byKeyboard = menuKey.current || pointer === "";
    menuKey.current = false;
    event.preventDefault();
    if (!byKeyboard) selectForMenu(editor, event.clientX, event.clientY);
    editor.focus();
    const caret = editor.coordsAtPos(editor.state.selection.head);
    setEditMenu({
      place: byKeyboard ? { x: caret.left, y: caret.bottom + 4 } : { x: event.clientX, y: event.clientY },
      byKeyboard,
      entries: editEntries(editor),
    });
  }

  /** The right-click menu's actions for what's selected in `editor`. */
  function editEntries(editor: EditorView): MenuEntry[] {
    const { state } = editor;
    const selected = !state.selection.empty;
    const commenting =
      canComment && editor === view.current && selected
        ? [{ label: t("docs.menuComment"), shortcut: t("docs.commentShortcut"), onSelect: startComment }]
        : [];
    const copying = selected
      ? [{ label: t("docs.copy"), shortcut: t("docs.copyShortcut"), onSelect: () => clipboard("copy") }]
      : [];
    if (readOnly) {
      return [
        ...copying,
        { label: t("docs.selectAll"), shortcut: t("docs.selectAllShortcut"), onSelect: () => run(selectAll) },
        ...(commenting.length ? [SEPARATOR, ...commenting] : []),
      ];
    }
    const now = formatting(state);
    const picture = selectedPicture(state);
    return [
      ...(selected ? [{ label: t("docs.cut"), shortcut: t("docs.cutShortcut"), onSelect: () => clipboard("cut") }] : []),
      ...copying,
      { label: t("docs.paste"), shortcut: t("docs.pasteShortcut"), onSelect: () => void paste(false) },
      { label: t("docs.pastePlain"), shortcut: t("docs.pastePlainShortcut"), onSelect: () => void paste(true) },
      ...(selected ? [{ label: t("docs.delete"), onSelect: () => run(deleteSelection) }] : []),
      SEPARATOR,
      ...commenting,
      { label: now.link ? t("docs.editLink") : t("docs.menuLink"), shortcut: t("docs.linkShortcut"), onSelect: startLink },
      ...(now.link ? [{ label: t("docs.linkRemove"), onSelect: () => run(removeLink) }] : []),
      ...(now.table ? [SEPARATOR, ...tableEntries(run, now.cell, () => setColoringCell(true))] : []),
      ...(picture
        ? [
            SEPARATOR,
            { label: t("docs.altTextMenu"), shortcut: t("docs.altTextShortcut"), onSelect: startAltText },
            { label: t("docs.resetSize"), onSelect: () => run(resetPictureSize) },
          ]
        : []),
      SEPARATOR,
      { label: t("docs.clearFormatting"), shortcut: t("docs.clearFormattingShortcut"), onSelect: () => run(clearFormatting) },
    ];
  }

  function showOutline(show: boolean) {
    setOutlined(show);
    saveShowOutline(show);
    if (!show) view.current?.focus();
  }

  /** Margins dragged on a ruler, as one change to the page setup. */
  function setMargins(margins: PageSetup["margins"]) {
    if (live.current && page) changePage(view.current, live.current.doc.getMap<unknown>(PAGE), { ...page, margins });
  }

  function fullScreen() {
    document.documentElement.requestFullscreen().then(
      () => view.current?.focus(),
      () => undefined,
    );
  }

  function menus(): MenuBarMenu[] {
    const editing = !readOnly && format !== null;
    const file: MenuEntry[] = [
      {
        label: t("docs.newDocument"),
        submenu: [
          {
            label: t("docs.new"),
            onSelect: () => window.open(NEW_DOCUMENT_PATH, "_blank", "noopener"),
          },
          {
            label: t("docs.fromTemplate"),
            onSelect: () => window.open(TEMPLATES_PATH, "_blank", "noopener"),
          },
        ],
      },
      {
        label: t("docs.openMenu"),
        shortcut: t("docs.openShortcut"),
        onSelect: () => setChoosing(true),
      },
      { label: t("docs.copyMenu"), onSelect: () => setCopying(true) },
      { label: t("docs.saveTemplateMenu"), onSelect: () => setSavingTemplate(true) },
      SEPARATOR,
      { label: t("docs.shareMenu"), onSelect: () => void share() },
      {
        label: t("docs.download"),
        submenu: [
          {
            label: t("docs.downloadDocx"),
            onSelect: () => void download("docx"),
          },
          {
            label: t("docs.downloadOdt"),
            onSelect: () => void download("odt"),
          },
          {
            label: t("docs.downloadPdf"),
            onSelect: () => void print(t("docs.pdfHint")),
          },
          {
            label: t("docs.downloadHtml"),
            onSelect: () => void download("html"),
          },
          { label: t("docs.downloadMd"), onSelect: () => void download("md") },
        ],
      },
      ...(readOnly
        ? []
        : [
            {
              label: t("docs.versionHistory"),
              submenu: [
                { label: t("docs.nameCurrent"), onSelect: () => setNamingCurrent(true) },
                {
                  label: t("docs.seeHistory"),
                  shortcut: t("docs.historyShortcut"),
                  onSelect: () => void seeHistory(),
                },
              ],
            },
          ]),
      ...(readOnly
        ? []
        : [
            {
              label: t("docs.renameMenu"),
              onSelect: () => nameField.current?.focus(),
            },
            { label: t("drive.toTrash"), onSelect: () => void moveToTrash() },
          ]),
      SEPARATOR,
      ...(readOnly ? [] : [{ label: t("docs.pageSetup"), onSelect: () => setSettingUp(true) }]),
      {
        label: t("docs.print"),
        shortcut: t("docs.printShortcut"),
        onSelect: () => void print(),
      },
    ];
    const edit: MenuEntry[] = readOnly
      ? [
          {
            label: t("docs.copy"),
            shortcut: t("docs.copyShortcut"),
            onSelect: () => clipboard("copy"),
          },
          SEPARATOR,
          {
            label: t("docs.selectAll"),
            shortcut: t("docs.selectAllShortcut"),
            onSelect: () => run(selectAll),
          },
          SEPARATOR,
          { label: t("docs.find"), shortcut: t("docs.findShortcut"), onSelect: startFind },
        ]
      : [
          {
            label: t("docs.undo"),
            shortcut: t("docs.undoShortcut"),
            onSelect: () => runHistory(undo),
          },
          {
            label: t("docs.redo"),
            shortcut: t("docs.redoShortcut"),
            onSelect: () => runHistory(redo),
          },
          SEPARATOR,
          {
            label: t("docs.cut"),
            shortcut: t("docs.cutShortcut"),
            onSelect: () => clipboard("cut"),
          },
          {
            label: t("docs.copy"),
            shortcut: t("docs.copyShortcut"),
            onSelect: () => clipboard("copy"),
          },
          {
            label: t("docs.paste"),
            shortcut: t("docs.pasteShortcut"),
            onSelect: () => void paste(false),
          },
          {
            label: t("docs.pastePlain"),
            shortcut: t("docs.pastePlainShortcut"),
            onSelect: () => void paste(true),
          },
          SEPARATOR,
          {
            label: t("docs.selectAll"),
            shortcut: t("docs.selectAllShortcut"),
            onSelect: () => run(selectAll),
          },
          { label: t("docs.delete"), onSelect: () => run(deleteSelection) },
          SEPARATOR,
          {
            label: t("docs.findReplace"),
            shortcut: t("docs.findReplaceShortcut"),
            onSelect: startFind,
          },
        ];
    const all: MenuBarMenu[] = [
      { label: t("docs.file"), entries: () => file },
      { label: t("docs.edit"), entries: () => edit },
    ];
    all.push({
      label: t("docs.view"),
      entries: () => [
        {
          label: t("docs.showRuler"),
          checked: ruled,
          onSelect: () => {
            setRuled(!ruled);
            saveShowRuler(!ruled);
          },
        },
        { label: t("docs.showOutline"), checked: outlined, onSelect: () => showOutline(!outlined) },
        { label: t("docs.showComments"), checked: commentsOpen, onSelect: () => setCommentsOpen(!commentsOpen) },
        ...(document.fullscreenEnabled ? [{ label: t("docs.fullScreen"), onSelect: fullScreen }] : []),
      ],
    });
    if (readOnly && canComment) {
      all.push({
        label: t("docs.insert"),
        entries: () => [{ label: t("docs.menuComment"), shortcut: t("docs.commentShortcut"), onSelect: startComment }],
      });
    }
    if (editing && format) {
      all.push(
        {
          label: t("docs.insert"),
          entries: () => [
            {
              label: t("docs.menuPicture"),
              onSelect: () => choosePictures.current?.click(),
            },
            { label: t("docs.menuTable"), onSelect: () => run(insertTable) },
            {
              label: t("docs.menuLink"),
              shortcut: t("docs.linkShortcut"),
              onSelect: startLink,
            },
            ...(editingPart
              ? []
              : [{ label: t("docs.menuComment"), shortcut: t("docs.commentShortcut"), onSelect: startComment }]),
            SEPARATOR,
            { label: t("docs.rule"), onSelect: () => run(insertRule) },
            ...(editingPart
              ? [
                  { label: t("docs.pageNumber"), onSelect: () => run(insertField("page")) },
                  { label: t("docs.pageCount"), onSelect: () => run(insertField("pages")) },
                ]
              : [
                  {
                    label: t("docs.pageBreak"),
                    shortcut: t("docs.pageBreakShortcut"),
                    onSelect: () => run(insertPageBreak),
                  },
                  {
                    label: t("docs.footnote"),
                    shortcut: t("docs.footnoteShortcut"),
                    onSelect: addFootnote,
                  },
                  {
                    label: t("docs.contents"),
                    submenu: contentsStyles().map(({ style, label }) => ({
                      label,
                      onSelect: () => addContents(style),
                    })),
                  },
                ]),
            SEPARATOR,
            // Headers and footers show on pages, which phones don't.
            ...(narrow
              ? []
              : [
                  { label: t("docs.header"), onSelect: () => openPartHere("header") },
                  { label: t("docs.footer"), onSelect: () => openPartHere("footer") },
                ]),
            {
              label: t("docs.pageNumbers"),
              submenu: [
                { label: t("docs.numbersTop"), onSelect: () => numberPages("header", false) },
                { label: t("docs.numbersTopFromSecond"), onSelect: () => numberPages("header", true) },
                { label: t("docs.numbersBottom"), onSelect: () => numberPages("footer", false) },
                { label: t("docs.numbersBottomFromSecond"), onSelect: () => numberPages("footer", true) },
              ],
            },
          ],
        },
        { label: t("docs.format"), entries: () => formatEntries(format) },
      );
    }
    all.push({
      label: t("docs.tools"),
      entries: () => [
        {
          label: t("docs.wordCount"),
          shortcut: t("docs.wordCountShortcut"),
          onSelect: () => setCounting(true),
        },
        // What changes as you type only matters to someone who can type.
        ...(readOnly ? [] : [SEPARATOR, { label: t("docs.preferences"), onSelect: () => setChoosingPreferences(true) }]),
        {
          label: t("docs.shortcutsMenu"),
          shortcut: t("docs.shortcutsShortcut"),
          onSelect: () => setListingKeys(true),
        },
      ],
    });
    return all;
  }

  function formatEntries(format: Formatting): MenuEntry[] {
    const picture = view.current && selectedPicture(view.current.state);
    const listStyles = (styles: readonly (BulletStyle | NumberStyle)[]) =>
      styles.map((style) => ({
        label: LIST_SAMPLES[style],
        checked: format.listStyle === style,
        onSelect: () => run(setListStyle(style)),
      }));
    return [
      {
        label: t("docs.text"),
        submenu: [
          {
            label: t("docs.bold"),
            shortcut: t("docs.boldShortcut"),
            onSelect: () => run(toggle.bold()),
          },
          {
            label: t("docs.italic"),
            shortcut: t("docs.italicShortcut"),
            onSelect: () => run(toggle.italic()),
          },
          {
            label: t("docs.underline"),
            shortcut: t("docs.underlineShortcut"),
            onSelect: () => run(toggle.underline()),
          },
          {
            label: t("docs.strike"),
            shortcut: t("docs.strikeShortcut"),
            onSelect: () => run(toggle.strike()),
          },
          {
            label: t("docs.superscript"),
            shortcut: t("docs.superscriptShortcut"),
            onSelect: () => run(toggle.superscript()),
          },
          {
            label: t("docs.subscript"),
            shortcut: t("docs.subscriptShortcut"),
            onSelect: () => run(toggle.subscript()),
          },
          {
            label: t("docs.inlineCode"),
            shortcut: t("docs.inlineCodeShortcut"),
            onSelect: () => run(toggle.code()),
          },
          SEPARATOR,
          {
            label: t("docs.larger"),
            shortcut: t("docs.largerShortcut"),
            onSelect: () => run(stepFontSize(1)),
          },
          {
            label: t("docs.smaller"),
            shortcut: t("docs.smallerShortcut"),
            onSelect: () => run(stepFontSize(-1)),
          },
        ],
      },
      {
        label: t("docs.paragraphStyles"),
        submenu: STYLES.map(([style, label, key]) => ({
          label: label(),
          shortcut: key === undefined ? undefined : t("docs.styleShortcut", { key }),
          checked: format.style === style,
          onSelect: () => run(setStyle(style)),
        })),
      },
      ...(format.layout
        ? [
            {
              label: t("docs.alignIndent"),
              submenu: [
                ...alignEntries(format, run),
                SEPARATOR,
                {
                  label: t("docs.indentMore"),
                  shortcut: t("docs.indentMoreShortcut"),
                  onSelect: () => run(changeIndent(1)),
                },
                {
                  label: t("docs.indentLess"),
                  shortcut: t("docs.indentLessShortcut"),
                  onSelect: () => run(changeIndent(-1)),
                },
                SEPARATOR,
                { label: t("docs.customSpacing"), onSelect: startSpacing },
              ],
            },
            {
              label: t("docs.lineSpacing"),
              submenu: spacingEntries(format.layout, run, startSpacing),
            },
          ]
        : []),
      {
        label: t("docs.bulletsNumbering"),
        submenu: [
          { label: t("docs.bullets"), submenu: listStyles(BULLET_STYLES) },
          { label: t("docs.numbers"), submenu: listStyles(NUMBER_STYLES) },
          {
            label: t("docs.checklist"),
            shortcut: t("docs.checklistShortcut"),
            onSelect: () => run(toggleList("checks")),
          },
          ...(format.numbered ? [SEPARATOR, { label: t("docs.restartNumbering"), onSelect: startRestart }] : []),
          ...(format.list
            ? [
                SEPARATOR,
                {
                  label: t("docs.removeList"),
                  onSelect: () => run(toggleList(format.list!)),
                },
              ]
            : []),
        ],
      },
      { label: t("docs.quote"), onSelect: () => run(toggleQuote()) },
      ...(format.table
        ? [{ label: t("docs.tableMenu"), submenu: tableEntries(run, format.cell, () => setColoringCell(true)) }]
        : []),
      ...(picture
        ? [
            {
              label: t("docs.picture"),
              submenu: [
                {
                  label: t("docs.altTextMenu"),
                  shortcut: t("docs.altTextShortcut"),
                  onSelect: startAltText,
                },
                {
                  label: t("docs.resetSize"),
                  onSelect: () => run(resetPictureSize),
                },
              ],
            },
          ]
        : []),
      SEPARATOR,
      {
        label: t("docs.clearFormatting"),
        shortcut: t("docs.clearFormattingShortcut"),
        onSelect: () => run(clearFormatting),
      },
    ];
  }

  // The document's icon and name take Accordion's name's place in the top
  // bar, with Share beside the app picker, so the page starts higher up.
  // The icon leads back to Docs.
  const bar = (children?: ComponentChildren) => (
    <TopBar
      session={session}
      onSignOut={onSignOut}
      className="docs-top-bar"
      brand={
        <a
          class="docs-home-link"
          href="/docs/"
          title={t("docs.backToDocs")}
          aria-label={t("docs.backToDocs")}
          onClick={followLink}
        >
          <DocIcon />
        </a>
      }
    >
      {children}
    </TopBar>
  );

  if (hidden && opening) {
    return (
      <>
        {bar()}
        <main class="page narrow">
          <RequestAccess item={opening} />
        </main>
      </>
    );
  }
  if (failed) {
    return (
      <>
        {bar()}
        <main class="page narrow">
          <p class="error" role="alert">
            {t("docs.loadDocumentFailed")}
          </p>
        </main>
      </>
    );
  }
  if (!info) {
    return (
      <>
        {bar()}
        <p class="loading">{t("shell.loading")}</p>
      </>
    );
  }

  // The page moves left for the cards beside it while there are threads
  // to show there, or one being written.
  const draft = view.current ? draftOf(view.current.state) : null;
  const showMargin =
    marginFits &&
    !narrow &&
    !commentsOpen &&
    view.current !== null &&
    (draft !== null || (comments !== null && commentRanges(view.current.state).length > 0));

  const statusText =
    status === "connecting"
      ? t("docs.connecting")
      : status === "reconnecting"
        ? t("docs.reconnecting")
        : status === "gone"
          ? t("docs.gone")
          : status === "signedOut"
            ? t("docs.signedOut")
            : "";

  return (
    <div class="docs-document" ref={documentElement}>
      {/* The top bar and the toolbar stay in view as the page scrolls, as in
          Google Docs. On phones only the toolbar does, to leave room for the
          text. */}
      <div class={rulers ? "docs-header ruled" : "docs-header"} ref={header}>
        {bar(
          <div class="docs-head">
            {/* The menus sit under the name, as in Google Docs. */}
            <div class="docs-title">
              <div class="docs-title-row">
                <DocumentName
                  info={info}
                  field={nameField}
                  rename={rename}
                  onRenamed={(name) => setInfo({ ...info, name })}
                  onError={(problem) => setError(t("docs.renameFailed", { problem }))}
                />
                {readOnly && (
                  <span class="docs-badge">{t(info.access === "commenter" ? "docs.commentOnly" : "docs.viewOnly")}</span>
                )}
              </div>
              <div class="docs-menus">
                <MenuBar label={t("docs.menus")} menus={menus()} />
              </div>
            </div>
            <span class="spacer" />
            {visitors.length > 0 && (
              <span
                class="docs-visitors"
                title={t("docs.others", {
                  names: formatList(visitors.map((visitor) => visitor.name)),
                })}
              >
                {visitors.slice(0, 4).map((visitor) => (
                  <Initials key={visitor.name} visitor={visitor} />
                ))}
              </span>
            )}
            <button
              type="button"
              class="icon-button docs-comments-button"
              title={t("docs.comments")}
              aria-label={t("docs.comments")}
              aria-expanded={commentsOpen}
              onClick={() => setCommentsOpen(!commentsOpen)}
            >
              <CommentsIcon />
            </button>
            <button type="button" class="docs-share" onClick={() => void share()}>
              {t("docs.share")}
            </button>
          </div>,
        )}
        {/* The find panel hangs under the toolbar. */}
        <div class="docs-tools" ref={tools}>
          {!readOnly && format && (
            <Toolbar
              format={format}
              run={run}
              runHistory={runHistory}
              onLink={startLink}
              onChoosePictures={() => choosePictures.current?.click()}
              onSpacing={startSpacing}
              onRestart={startRestart}
              onCellColor={() => setColoringCell(true)}
              onComment={startComment}
              admin={session.user.role === "owner" || session.user.role === "admin"}
            />
          )}
          {finding && view.current && (
            <FindBar
              state={view.current.state}
              readOnly={readOnly}
              initial={finding.initial}
              focusRequest={finding.request}
              apply={apply}
              onClose={stopFind}
            />
          )}
        </div>
        {rulers && mount.current && (
          <TopRuler
            page={rulers}
            pageElement={mount.current}
            inches={inches}
            editable={!readOnly}
            onMargins={setMargins}
            editor={target}
            layout={format?.list ? null : (format?.layout ?? null)}
            onIndents={(indents) => run(setIndents(indents))}
          />
        )}
      </div>
      <input
        ref={choosePictures}
        type="file"
        accept={PICTURE_TYPES.join(",")}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          if (files.length) void addPictures(files);
        }}
      />
      {statusText && (
        <p class={status === "gone" || status === "signedOut" ? "error docs-status" : "hint docs-status"} role="status">
          {statusText}
        </p>
      )}
      <div
        class={["docs-canvas", outlined && "outlined", showMargin && "commented", rulers && "ruled"].filter(Boolean).join(" ")}
        ref={canvas}
        onContextMenu={openEditMenu}
        onKeyDownCapture={(event) => {
          menuKey.current = event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
        }}
      >
        {outlined && view.current && format && <Outline view={view.current} onClose={() => showOutline(false)} />}
        {!outlined && format && (
          <div class="docs-side">
            <button
              type="button"
              class="icon-button docs-outline-open"
              aria-label={t("docs.showOutline")}
              title={t("docs.showOutline")}
              onClick={() => showOutline(true)}
            >
              <OutlineIcon />
            </button>
          </div>
        )}
        {rulers && mount.current && view.current && (
          <SideRuler
            page={rulers}
            pageElement={mount.current}
            inches={inches}
            editable={!readOnly}
            onMargins={setMargins}
            view={view.current}
          />
        )}
        <div class="docs-page" ref={mount} />
        {showMargin && view.current && canvas.current && mount.current && (
          <MentionPeople.Provider value={loadPeople}>
            <CommentsMargin
              view={view.current}
              canvas={canvas.current}
              page={mount.current}
              threads={comments?.threads ?? []}
              draft={draft}
              active={activeThread}
              canComment={canComment}
              actions={threadActions}
              onActivate={(thread) => lookAtThread(thread, true)}
              onDraftSubmit={sendDraft}
              onDraftCancel={cancelDraft}
            />
          </MentionPeople.Provider>
        )}
      </div>
      {commentsOpen && view.current && (
        <MentionPeople.Provider value={loadPeople}>
          <CommentsPanel
            view={view.current}
            threads={comments?.threads ?? []}
            draft={draft}
            active={activeThread}
            canComment={canComment}
            actions={threadActions}
            onActivate={(thread) => lookAtThread(thread, true)}
            onDraftSubmit={sendDraft}
            onDraftCancel={cancelDraft}
            onClose={() => {
              setCommentsOpen(false);
              cancelDraft();
            }}
          />
        </MentionPeople.Provider>
      )}
      {showCount && format && view.current && <WordCountBadge state={view.current.state} onOpen={() => setCounting(true)} />}
      {counting && view.current && (
        <WordCountDialog
          state={view.current.state}
          showing={showCount}
          onShow={(show) => {
            setShowCount(show);
            saveShowCount(show);
          }}
          onClose={() => {
            setCounting(false);
            view.current?.focus();
          }}
        />
      )}
      {editMenu && (
        <Menu
          label={t("docs.editActions")}
          entries={editMenu.entries}
          place={editMenu.place}
          byKeyboard={editMenu.byKeyboard}
          passKeys
          onClose={() => setEditMenu(null)}
        />
      )}
      {coloringCell && view.current && format?.cell && (
        <ColorMenu
          label={t("docs.cellColorTitle")}
          noneLabel={t("docs.colorNone")}
          color={format.cell.color}
          under={selectedCellElement(view.current) ?? view.current.dom}
          byKeyboard
          onPick={(picked) => run(tableCommands.cellColor(picked))}
          onClose={() => {
            setColoringCell(false);
            view.current?.focus();
          }}
        />
      )}
      {namingCurrent && (
        <NameDialog
          title={t("docs.nameCurrent")}
          submit={t("docs.versionNameSave")}
          onSubmit={async (name) => {
            await nameVersion(await makeFile(), "current", name);
            setNamingCurrent(false);
            tell(t("docs.versionNamed", { name: name.trim() }));
            view.current?.focus();
          }}
          onClose={() => {
            setNamingCurrent(false);
            view.current?.focus();
          }}
        >
          <p class="hint">{t("docs.versionNameHint")}</p>
        </NameDialog>
      )}
      {/* What just happened, such as a version named, in a bubble at the
          bottom left as Drive's are, so the page doesn't move. Problems stay
          until closed. */}
      <div class="notice-area docs-notices">
        <div role="status">
          {restoreNotice && <HomeNoticeView notice={restoreNotice} onClose={() => setRestoreNotice(null)} />}
          {notice && <HomeNoticeView notice={{ text: notice, lasting: true }} onClose={() => setNotice("")} />}
        </div>
        <div role="alert">
          {error && <HomeNoticeView notice={{ text: error, problem: true, lasting: true }} onClose={() => setError("")} />}
        </div>
      </div>
      {choosingPreferences && (
        <PreferencesDialog
          onClose={() => {
            setChoosingPreferences(false);
            view.current?.focus();
          }}
        />
      )}
      {listingKeys && (
        <DocsShortcutsDialog
          readOnly={readOnly}
          onClose={() => {
            setListingKeys(false);
            view.current?.focus();
          }}
        />
      )}
      {linking && (
        <LinkDialog
          href={linking.href}
          hasLink={format?.link !== null}
          onApply={(href) => {
            setLinking(null);
            run(setLink(href));
          }}
          onRemove={() => {
            setLinking(null);
            run(removeLink);
          }}
          onClose={() => {
            setLinking(null);
            view.current?.focus();
          }}
        />
      )}
      {describing && (
        <AltTextDialog
          alt={describing.alt}
          onApply={(alt) => {
            described.current = { picture: describing, alt };
            setDescribing(null);
          }}
          onClose={() => {
            described.current = { picture: describing };
            setDescribing(null);
          }}
        />
      )}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {choosing && <OpenDialog current={fileId.current} onClose={() => setChoosing(false)} />}
      {copying && info && <CopyDialog name={info.name} onCopy={copy} onClose={() => setCopying(false)} />}
      {savingTemplate && info && (
        <SaveTemplateDialog
          id={makeFile}
          name={info.name.replace(/\.html$/i, "")}
          onSaved={savedTemplate}
          onClose={() => {
            setSavingTemplate(false);
            view.current?.focus();
          }}
        />
      )}
      {spacing && (
        <SpacingDialog
          layout={spacing}
          onApply={(settings) => {
            setSpacing(null);
            run(setParagraph(settings));
          }}
          onClose={() => {
            setSpacing(null);
            view.current?.focus();
          }}
        />
      )}
      {restarting !== null && (
        <RestartDialog
          start={restarting}
          onApply={(start) => {
            setRestarting(null);
            run(restartNumbering(start));
          }}
          onClose={() => {
            setRestarting(null);
            view.current?.focus();
          }}
        />
      )}
      {settingUp && live.current && (
        <PageSetupDialog
          setup={page ?? newDocumentPage()}
          onApply={(setup) => {
            if (live.current) changePage(view.current, live.current.doc.getMap<unknown>(PAGE), setup);
            setSettingUp(false);
            view.current?.focus();
          }}
          onDefault={async (setup) => {
            await changeSettings({ page: setup });
            if (live.current) changePage(view.current, live.current.doc.getMap<unknown>(PAGE), setup);
            setSettingUp(false);
            tell(t("docs.defaultPageSet"));
            view.current?.focus();
          }}
          onClose={() => {
            setSettingUp(false);
            view.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** A new document's template, from its address: `?template=` names one of
 * Docs' own, and `?from=` a document. Its name becomes the document's. */
function draftSource(): { from: TemplateSource; name: string } | null {
  const query = new URLSearchParams(location.search);
  const builtIn = query.get("template");
  if (builtIn) return { from: { builtIn }, name: builtInName(builtIn) };
  const document = query.get("from");
  if (document) {
    const name = query.get("name") ?? "";
    return { from: { document, name }, name };
  }
  return null;
}

/** A new document, before it has a file, named after its template if it
 * has one. */
function draftInfo(name: string | null): DocumentInfo {
  return {
    id: "",
    name: `${name || t("docs.untitled")}.html`,
    folder: null,
    modified_at: "",
    access: "owner",
    owner: null,
    sha256: null,
    thumbnail: null,
    thumbnail_version: null,
  };
}

function liveAddress(id: string): string {
  return `/api/docs/documents/${id}/live`;
}

function checkAddress(id: string): string {
  return `/api/docs/documents/${id}`;
}

/** Whether the window is as narrow as a phone's, where the page takes the
 * screen's width. It matches the style sheet's. */
/** What the editor says when it uses another font in place of one. */
const FONT_NOTICES: Record<Replaced["kind"], MessageKey> = {
  same: "docs.fontSame",
  like: "docs.fontLike",
  other: "docs.fontOther",
  away: "docs.fontAway",
};

const SIZE_NAMES: Record<PageSize, MessageKey> = {
  letter: "docs.sizeLetter",
  a4: "docs.sizeA4",
  legal: "docs.sizeLegal",
  a5: "docs.sizeA5",
  a3: "docs.sizeA3",
  tabloid: "docs.sizeTabloid",
};

const PRESET_NAMES: Record<MarginPreset, MessageKey> = {
  normal: "docs.marginsNormal",
  narrow: "docs.marginsNarrow",
  wide: "docs.marginsWide",
};

/** Paper size, which way up, and margins, in inches or centimeters as the
 * reader's region measures them. */
function PageSetupDialog({
  setup,
  onApply,
  onDefault,
  onClose,
}: {
  setup: PageSetup;
  onApply: (setup: PageSetup) => void;
  /** **Set as default**: keeps the page for the reader's new documents,
   * and applies it here too. */
  onDefault: (setup: PageSetup) => Promise<void>;
  onClose: () => void;
}) {
  const inches = usesInches();
  const [size, setSize] = useState(setup.size);
  const [landscape, setLandscape] = useState(setup.landscape);
  const [typed, setTyped] = useState(setup.margins.map((points) => String(fromPoints(points, inches))));
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const typedPoints = typed.map((value) => toPoints(Number(value.replace(",", ".")), inches));
  const preset = typed.every((value) => value.trim() !== "" && Number.isFinite(Number(value.replace(",", "."))))
    ? marginPreset(typedPoints as PageSetup["margins"])
    : null;
  const unit = inches ? t("docs.unitInches") : t("docs.unitCentimeters");
  const sides = ["docs.marginTop", "docs.marginRight", "docs.marginBottom", "docs.marginLeft"] as const;

  /** The page as chosen, or null after saying what's wrong with it. */
  function checked(): PageSetup | null {
    const margins = typedPoints as PageSetup["margins"];
    if (typed.some((value) => value.trim() === "") || margins.some((points) => !Number.isFinite(points) || points < 0)) {
      setProblem(t("docs.marginsInvalid"));
      return null;
    }
    const wanted: PageSetup = { size, landscape, margins };
    const [width, height] = pagePoints(wanted);
    if (margins[1] + margins[3] > width - 72 || margins[0] + margins[2] > height - 72 || margins.some((points) => points > 288)) {
      setProblem(t("docs.marginsTooBig", { most: fromPoints(288, inches), unit }));
      return null;
    }
    return wanted;
  }

  async function setAsDefault() {
    const wanted = checked();
    if (!wanted) return;
    setSaving(true);
    try {
      await onDefault(wanted);
    } catch (problem) {
      setProblem(problemText(problem));
      setSaving(false);
    }
  }

  function choosePreset(name: string) {
    if (!(name in MARGIN_PRESETS)) return;
    setTyped(MARGIN_PRESETS[name as MarginPreset].map((points) => String(fromPoints(points, inches))));
  }

  return (
    <Dialog title={t("docs.pageSetupTitle")} class="docs-setup-dialog" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const wanted = checked();
          if (wanted) onApply(wanted);
        }}
      >
        <label>
          {t("docs.paperSize")}
          <select value={size} onChange={(event) => setSize(event.currentTarget.value as PageSize)}>
            {PAGE_SIZES.map((each) => (
              <option key={each} value={each}>
                {t(SIZE_NAMES[each])}
              </option>
            ))}
          </select>
        </label>
        <fieldset class="docs-orientation">
          <legend>{t("docs.orientation")}</legend>
          <label>
            <input type="radio" name="orientation" checked={!landscape} onChange={() => setLandscape(false)} />
            {t("docs.portrait")}
          </label>
          <label>
            <input type="radio" name="orientation" checked={landscape} onChange={() => setLandscape(true)} />
            {t("docs.landscape")}
          </label>
        </fieldset>
        <label>
          {t("docs.margins")}
          <select value={preset ?? "custom"} onChange={(event) => choosePreset(event.currentTarget.value)}>
            {(Object.keys(MARGIN_PRESETS) as MarginPreset[]).map((name) => (
              <option key={name} value={name}>
                {t(PRESET_NAMES[name], {
                  side: fromPoints(MARGIN_PRESETS[name][3], inches),
                  top: fromPoints(MARGIN_PRESETS[name][0], inches),
                  unit,
                })}
              </option>
            ))}
            <option value="custom">{t("docs.marginsCustom")}</option>
          </select>
        </label>
        <div class="docs-margin-fields">
          {sides.map((side, index) => (
            <label key={side}>
              {t(side, { unit })}
              <input
                type="text"
                inputMode="decimal"
                value={typed[index]}
                onInput={(event) => {
                  const value = event.currentTarget.value;
                  setTyped((now) => now.map((each, at) => (at === index ? value : each)));
                }}
              />
            </label>
          ))}
        </div>
        <p class="error" role="alert">
          {problem}
        </p>
        <div class="dialog-buttons docs-setup-buttons">
          <button type="button" class="secondary docs-setup-default" disabled={saving} onClick={() => void setAsDefault()}>
            {t("docs.setAsDefault")}
          </button>
          <button type="button" class="secondary" onClick={onClose}>
            {t("docs.cancel")}
          </button>
          <button type="submit" disabled={saving}>
            {t("docs.pageSetupApply")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** A paragraph's indents, in inches or centimeters as the reader's region
 * measures them, and its line spacing and the space around it, as Google
 * Docs' **Indentation options** and **Custom spacing** have them. */
function SpacingDialog({
  layout,
  onApply,
  onClose,
}: {
  layout: Layout;
  onApply: (settings: ParagraphSettings) => void;
  onClose: () => void;
}) {
  const inches = usesInches();
  const unit = inches ? t("docs.unitInches") : t("docs.unitCentimeters");
  const length = (points: number) => String(fromPoints(points, inches));
  const [left, setLeft] = useState(length(layout.indent));
  const [right, setRight] = useState(length(layout.indentRight));
  const [special, setSpecial] = useState<"none" | "first" | "hanging">(
    layout.firstLine > 0 ? "first" : layout.firstLine < 0 ? "hanging" : "none",
  );
  const [by, setBy] = useState(length(Math.abs(layout.firstLine) || 36));
  const [line, setLine] = useState(String(layout.line));
  const [before, setBefore] = useState(String(layout.before));
  const [after, setAfter] = useState(String(layout.after));
  const [problem, setProblem] = useState("");
  const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.replace(",", ".")));

  return (
    <Dialog title={t("docs.paragraphTitle")} class="docs-setup-dialog" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const values = [left, right, special === "none" ? "0" : by, line, before, after].map(number);
          const [leftValue, rightValue, byValue, lineValue, beforeValue, afterValue] = values as [
            number,
            number,
            number,
            number,
            number,
            number,
          ];
          if (values.some((value) => !Number.isFinite(value) || value < 0) || lineValue < 0.5 || lineValue > 10) {
            setProblem(t("docs.paragraphInvalid"));
            return;
          }
          const firstLine = toPoints(byValue, inches) * (special === "hanging" ? -1 : 1);
          onApply({
            indent: toPoints(leftValue, inches),
            indentRight: toPoints(rightValue, inches),
            firstLine: special === "none" ? 0 : firstLine,
            line: lineValue,
            before: beforeValue,
            after: afterValue,
          });
        }}
      >
        <fieldset>
          <legend>{t("docs.indents")}</legend>
          <div class="docs-margin-fields">
            <label>
              {t("docs.indentLeft", { unit })}
              <input type="text" inputMode="decimal" value={left} onInput={(event) => setLeft(event.currentTarget.value)} />
            </label>
            <label>
              {t("docs.indentRight", { unit })}
              <input type="text" inputMode="decimal" value={right} onInput={(event) => setRight(event.currentTarget.value)} />
            </label>
            <label>
              {t("docs.indentSpecial")}
              <select value={special} onChange={(event) => setSpecial(event.currentTarget.value as typeof special)}>
                <option value="none">{t("docs.indentNone")}</option>
                <option value="first">{t("docs.indentFirstLine")}</option>
                <option value="hanging">{t("docs.indentHanging")}</option>
              </select>
            </label>
            <label>
              {t("docs.indentBy", { unit })}
              <input
                type="text"
                inputMode="decimal"
                value={by}
                disabled={special === "none"}
                onInput={(event) => setBy(event.currentTarget.value)}
              />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>{t("docs.spacing")}</legend>
          <div class="docs-margin-fields">
            <label>
              {t("docs.spacingLine")}
              <input type="text" inputMode="decimal" value={line} onInput={(event) => setLine(event.currentTarget.value)} />
            </label>
            <label>
              {t("docs.spacingBefore")}
              <input type="text" inputMode="decimal" value={before} onInput={(event) => setBefore(event.currentTarget.value)} />
            </label>
            <label>
              {t("docs.spacingAfter")}
              <input type="text" inputMode="decimal" value={after} onInput={(event) => setAfter(event.currentTarget.value)} />
            </label>
          </div>
        </fieldset>
        <p class="error" role="alert">
          {problem}
        </p>
        <div class="dialog-buttons">
          <button type="button" class="secondary" onClick={onClose}>
            {t("docs.cancel")}
          </button>
          <button type="submit">{t("docs.paragraphApply")}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The number a numbered list's item starts from, which splits the list
 * there if the item isn't its first. */
function RestartDialog({ start, onApply, onClose }: { start: number; onApply: (start: number) => void; onClose: () => void }) {
  const [typed, setTyped] = useState(String(start));
  const [problem, setProblem] = useState("");
  return (
    <Dialog title={t("docs.restartTitle")} onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(typed.trim());
          if (typed.trim() === "" || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
            setProblem(t("docs.restartInvalid"));
            return;
          }
          onApply(value);
        }}
      >
        <label>
          {t("docs.restartAt")}
          <input type="text" inputMode="numeric" value={typed} onInput={(event) => setTyped(event.currentTarget.value)} />
        </label>
        <p class="error" role="alert">
          {problem}
        </p>
        <div class="dialog-buttons">
          <button type="button" class="secondary" onClick={onClose}>
            {t("docs.cancel")}
          </button>
          <button type="submit">{t("docs.restartApply")}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The document's name, which the owner and editors can change. */
function DocumentName({
  info,
  field,
  rename,
  onRenamed,
  onError,
}: {
  info: DocumentInfo;
  /** The name's box, which **Rename** in the File menu focuses. */
  field: RefObject<HTMLInputElement | null>;
  rename: (name: string) => Promise<string>;
  onRenamed: (name: string) => void;
  onError: (problem: string) => void;
}) {
  const [value, setValue] = useState(info.name);
  // A new document's file gets its name while someone may be typing one.
  useEffect(() => {
    if (document.activeElement !== field.current) setValue(info.name);
  }, [info.name]);
  const readOnly = !canChange(info.access);

  async function save() {
    const typed = value.trim();
    if (!typed || typed === info.name) {
      setValue(info.name);
      return;
    }
    try {
      onRenamed(await rename(typed));
    } catch (problem) {
      setValue(info.name);
      onError(problemText(problem));
    }
  }

  return (
    <input
      ref={field}
      class="docs-name"
      aria-label={t("docs.name")}
      value={value}
      readOnly={readOnly}
      onInput={(event) => setValue(event.currentTarget.value)}
      onFocus={(event) => {
        // The name without its extension, as Drive's rename does.
        const dot = event.currentTarget.value.lastIndexOf(".");
        if (!readOnly && dot > 0) event.currentTarget.setSelectionRange(0, dot);
      }}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setValue(info.name);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function Initials({ visitor }: { visitor: Visitor }) {
  const initials = visitor.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
  return (
    <span
      class="docs-visitor"
      ref={(element) => element?.style.setProperty("--caret", caretPaint(visitor.color))}
      title={visitor.name}
    >
      <Face user={visitor.id} name={visitor.name} letters={initials} />
    </span>
  );
}

type Run = (command: Command) => void;

/** The labels for each alignment, in menus and on buttons. */
const ALIGN_NAMES = {
  left: ["docs.alignLeftLong", "docs.alignLeftShortcut"],
  center: ["docs.alignCenterLong", "docs.alignCenterShortcut"],
  right: ["docs.alignRightLong", "docs.alignRightShortcut"],
  justify: ["docs.alignJustifyLong", "docs.alignJustifyShortcut"],
} as const satisfies Record<Align, readonly [string, string]>;

function alignEntries(format: Formatting, run: Run): MenuEntry[] {
  return ALIGNS.map((align) => ({
    label: t(ALIGN_NAMES[align][0]),
    shortcut: t(ALIGN_NAMES[align][1]),
    checked: format.align === align,
    onSelect: () => run(setAlign(align)),
  }));
}

/** The paragraph styles, with what names each and its key after Ctrl+Alt. */
const STYLES: [string, () => string, number?][] = [
  ["paragraph", () => t("docs.styleNormal"), 0],
  ["title", () => t("docs.styleTitle")],
  ["subtitle", () => t("docs.styleSubtitle")],
  ...HEADING_LEVELS.map((level): [string, () => string, number] => [
    `heading-${level}`,
    () => t("docs.styleHeading", { level }),
    level,
  ]),
  ["code", () => t("docs.styleCode")],
];

function spacingEntries(layout: Layout, run: Run, onSpacing: () => void): MenuEntry[] {
  return [
    ...LINE_PRESETS.map((line) => ({
      label: lineName(line),
      checked: layout.line === line,
      onSelect: () => run(setLineSpacing(line)),
    })),
    SEPARATOR,
    {
      label: t(layout.before === 0 ? "docs.addSpaceBefore" : "docs.removeSpaceBefore"),
      onSelect: () => run(toggleSpace("before")),
    },
    {
      label: t(layout.after === 0 ? "docs.addSpaceAfter" : "docs.removeSpaceAfter"),
      onSelect: () => run(toggleSpace("after")),
    },
    SEPARATOR,
    { label: t("docs.customSpacing"), onSelect: onSpacing },
  ];
}

/** The table menu's actions. Merging shows once more than one cell is
 * selected, by dragging across them or Shift and the arrow keys, and
 * unmerging on a merged cell. */
function tableEntries(run: Run, cell: CellFormat | null, onCellColor: () => void): MenuEntry[] {
  const merging: MenuEntry[] = [
    ...(cell?.merge ? [{ label: t("docs.mergeCells"), onSelect: () => run(tableCommands.merge) }] : []),
    ...(cell?.split ? [{ label: t("docs.unmergeCells"), onSelect: () => run(tableCommands.unmerge) }] : []),
  ];
  return [
    ...merging,
    ...(merging.length ? [SEPARATOR] : []),
    { label: t("docs.rowAbove"), onSelect: () => run(tableCommands.rowAbove) },
    { label: t("docs.rowBelow"), onSelect: () => run(tableCommands.rowBelow) },
    {
      label: t("docs.columnLeft"),
      onSelect: () => run(tableCommands.columnLeft),
    },
    {
      label: t("docs.columnRight"),
      onSelect: () => run(tableCommands.columnRight),
    },
    SEPARATOR,
    {
      label: t("docs.headerRow"),
      onSelect: () => run(tableCommands.headerRow),
    },
    { label: t("docs.cellColor"), onSelect: onCellColor },
    ...(cell?.lines ? [{ label: t("docs.hideBorders"), onSelect: () => run(tableCommands.hideBorders) }] : []),
    ...(cell?.lineless ? [{ label: t("docs.showBorders"), onSelect: () => run(tableCommands.showBorders) }] : []),
    SEPARATOR,
    {
      label: t("docs.deleteRow"),
      onSelect: () => run(tableCommands.deleteRow),
    },
    {
      label: t("docs.deleteColumn"),
      onSelect: () => run(tableCommands.deleteColumn),
    },
    {
      label: t("docs.deleteTable"),
      onSelect: () => run(tableCommands.deleteTable),
    },
  ];
}

/** The selected picture back to its own size, or the text's width. */
const resetPictureSize: Command = (state, dispatch) => {
  const picture = selectedPicture(state);
  if (!picture) return false;
  dispatch?.(state.tr.setNodeAttribute(picture.pos, "width", null));
  return true;
};

/** Line spacing as the menu names it. */
function lineName(line: number): string {
  if (line === 1) return t("docs.lineSingle");
  if (line === 2) return t("docs.lineDouble");
  return String(line);
}

function Toolbar({
  format,
  run,
  runHistory,
  onLink,
  onChoosePictures,
  onSpacing,
  onRestart,
  onCellColor,
  onComment,
  admin,
}: {
  format: Formatting;
  run: Run;
  /** Runs undo or redo on the document's history. */
  runHistory: Run;
  onLink: () => void;
  onChoosePictures: () => void;
  onSpacing: () => void;
  onRestart: () => void;
  onCellColor: () => void;
  onComment: () => void;
  /** Whether the reader can turn the font pack on in Settings. */
  admin: boolean;
}) {
  const [tableMenu, setTableMenu] = useState<{
    place: MenuPlace;
    byKeyboard: boolean;
  } | null>(null);
  const markButton = (on: boolean, label: string, command: Command, icon: ComponentChildren) => (
    <ToolButton label={label} pressed={on} onClick={() => run(command)}>
      {icon}
    </ToolButton>
  );
  const { toolbar, row, overflowing, open, setOpen } = useToolbarFit();
  return (
    <div
      ref={toolbar}
      class={
        overflowing
          ? open
            ? "docs-toolbar docs-toolbar-fits-not docs-toolbar-open"
            : "docs-toolbar docs-toolbar-fits-not"
          : "docs-toolbar"
      }
      role="toolbar"
      aria-label={t("docs.toolbar")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open && !(event.target as Element).closest(".menu")) {
          event.preventDefault();
          setOpen(false);
          toolbar.current?.querySelector<HTMLElement>(".docs-toolbar-more")?.focus();
        }
      }}
    >
      <div class="docs-toolbar-row" ref={row}>
        <ToolButton label={t("docs.undo")} onClick={() => runHistory(undo)}>
          <UndoIcon />
        </ToolButton>
        <ToolButton label={t("docs.redo")} onClick={() => runHistory(redo)}>
          <RedoIcon />
        </ToolButton>
        <span class="docs-toolbar-gap" />
        <select
          class="docs-style"
          aria-label={t("docs.style")}
          value={format.style}
          onChange={(event) => run(setStyle(event.currentTarget.value))}
        >
          <option value="paragraph">{t("docs.styleNormal")}</option>
          <option value="title">{t("docs.styleTitle")}</option>
          <option value="subtitle">{t("docs.styleSubtitle")}</option>
          {HEADING_LEVELS.map((level) => (
            <option key={level} value={`heading-${level}`}>
              {t("docs.styleHeading", { level })}
            </option>
          ))}
          <option value="code">{t("docs.styleCode")}</option>
        </select>
        <span class="docs-toolbar-gap" />
        <FontPicker font={format.text.font} weight={format.text.weight} run={run} admin={admin} />
        <span class="docs-toolbar-gap" />
        <SizeBox size={format.text.size} run={run} />
        <span class="docs-toolbar-gap" />
        {markButton(format.bold, t("docs.bold"), toggle.bold(), <BoldIcon />)}
        {markButton(format.italic, t("docs.italic"), toggle.italic(), <ItalicIcon />)}
        {markButton(format.underline, t("docs.underline"), toggle.underline(), <UnderlineIcon />)}
        {markButton(format.strike, t("docs.strike"), toggle.strike(), <StrikeIcon />)}
        {markButton(format.code, t("docs.inlineCode"), toggle.code(), <CodeIcon />)}
        <ColorButton kind="text" color={format.text.color} run={run} />
        <ColorButton kind="highlight" color={format.text.highlight} run={run} />
        <ToolButton label={t("docs.link")} pressed={format.link !== null} onClick={onLink}>
          <LinkIcon />
        </ToolButton>
        <ToolButton label={t("docs.addComment")} onClick={onComment}>
          <CommentIcon />
        </ToolButton>
        <span class="docs-toolbar-gap" />
        {format.layout && (
          <>
            <MenuButton
              label={t("docs.align")}
              icon={<AlignIcon align={format.align ?? "left"} />}
              entries={() => alignEntries(format, run)}
            />
            <MenuButton
              label={t("docs.lineSpacing")}
              icon={<LineSpacingIcon />}
              entries={() => spacingEntries(format.layout!, run, onSpacing)}
            />
            <span class="docs-toolbar-gap" />
          </>
        )}
        <ToolButton label={t("docs.bullets")} pressed={format.list === "bullets"} onClick={() => run(toggleList("bullets"))}>
          <BulletsIcon />
        </ToolButton>
        <ToolButton label={t("docs.numbers")} pressed={format.list === "numbers"} onClick={() => run(toggleList("numbers"))}>
          <NumbersIcon />
        </ToolButton>
        <MenuButton
          label={t("docs.listStyles")}
          icon={<ChevronIcon />}
          narrow
          entries={() => [
            ...BULLET_STYLES.map((style) => ({
              label: LIST_SAMPLES[style],
              checked: format.listStyle === style,
              onSelect: () => run(setListStyle(style)),
            })),
            SEPARATOR,
            ...NUMBER_STYLES.map((style) => ({
              label: LIST_SAMPLES[style],
              checked: format.listStyle === style,
              onSelect: () => run(setListStyle(style)),
            })),
            ...(format.numbered ? ([SEPARATOR, { label: t("docs.restartNumbering"), onSelect: onRestart }] as MenuEntry[]) : []),
          ]}
        />
        <ToolButton label={t("docs.checklist")} pressed={format.list === "checks"} onClick={() => run(toggleList("checks"))}>
          <ChecklistIcon />
        </ToolButton>
        <ToolButton label={t("docs.indentLess")} onClick={() => run(changeIndent(-1))}>
          <IndentLessIcon />
        </ToolButton>
        <ToolButton label={t("docs.indentMore")} onClick={() => run(changeIndent(1))}>
          <IndentMoreIcon />
        </ToolButton>
        <ToolButton label={t("docs.quote")} pressed={format.quote} onClick={() => run(toggleQuote())}>
          <QuoteIcon />
        </ToolButton>
        <span class="docs-toolbar-gap" />
        <ToolButton label={t("docs.picture")} onClick={onChoosePictures}>
          <PictureIcon />
        </ToolButton>
        <ToolButton label={t("docs.rule")} onClick={() => run(insertRule)}>
          <RuleIcon />
        </ToolButton>
        <ToolButton label={t("docs.pageBreak")} onClick={() => run(insertPageBreak)}>
          <PageBreakIcon />
        </ToolButton>
        {format.table ? (
          <button
            type="button"
            class="icon-button docs-tool"
            title={t("docs.tableMenu")}
            aria-label={t("docs.tableMenu")}
            aria-haspopup="menu"
            aria-expanded={tableMenu !== null}
            onClick={(event) =>
              setTableMenu({
                place: { under: event.currentTarget },
                byKeyboard: event.detail === 0,
              })
            }
          >
            <TableIcon />
          </button>
        ) : (
          <ToolButton label={t("docs.table")} onClick={() => run(insertTable)}>
            <TableIcon />
          </ToolButton>
        )}
        {tableMenu && (
          <Menu
            label={t("docs.tableMenu")}
            entries={tableEntries(run, format.cell, onCellColor)}
            place={tableMenu.place}
            byKeyboard={tableMenu.byKeyboard}
            onClose={() => setTableMenu(null)}
          />
        )}
        <span class="docs-toolbar-gap" />
        <ToolButton label={t("docs.clearFormatting")} onClick={() => run(clearFormatting)}>
          <ClearFormatIcon />
        </ToolButton>
      </div>
      {overflowing && (
        <button
          type="button"
          class="icon-button docs-tool docs-toolbar-more"
          title={t("docs.moreTools")}
          aria-label={t("docs.moreTools")}
          aria-expanded={open}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOpen(!open)}
        >
          <MoreIcon />
        </button>
      )}
    </div>
  );
}

/** Fits the toolbar on one line, as Google Docs does: when the window is
 * too narrow for every tool, the ones that don't fit wait behind **More
 * tools**, which shows them in rows over the page. Hidden tools are
 * inert, so Tab skips them. */
function useToolbarFit() {
  const toolbar = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [open, setOpen] = useState(false);
  const fit = useRef(() => {});
  fit.current = () => {
    const bar = toolbar.current;
    const tools = row.current;
    if (!bar || !tools) return;
    // Open menus are in the row too, but out of its flow.
    const items = [...tools.children].filter((item): item is HTMLElement => {
      const position = getComputedStyle(item).position;
      return position !== "fixed" && position !== "absolute";
    });
    const style = getComputedStyle(bar);
    const room = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const gap = parseFloat(getComputedStyle(tools).columnGap) || 0;
    let needed = gap * Math.max(items.length - 1, 0);
    for (const item of items) {
      const itemStyle = getComputedStyle(item);
      needed += item.getBoundingClientRect().width + parseFloat(itemStyle.marginLeft) + parseFloat(itemStyle.marginRight);
    }
    // What the tools need, not where they wrap, decides, so showing the
    // button can't make them fit again.
    const over = needed > room + 0.5;
    setOverflowing(over);
    if (!over) setOpen(false);
    const first = items[0]?.getBoundingClientRect();
    const below = (item: HTMLElement) => {
      const box = item.getBoundingClientRect();
      return first !== undefined && box.top + box.height / 2 > first.bottom;
    };
    for (const [index, item] of items.entries()) {
      const next = items[index + 1];
      // A divider left at the end of the line goes with the tool after it.
      const hidden =
        over && !open && (below(item) || (item.classList.contains("docs-toolbar-gap") && next !== undefined && below(next)));
      if (item.inert !== hidden) item.inert = hidden;
    }
  };
  // Every redraw can add or take away tools, such as the layout ones.
  useLayoutEffect(() => fit.current());
  useEffect(() => {
    const bar = toolbar.current;
    if (!bar) return;
    const watcher = new ResizeObserver(() => fit.current());
    watcher.observe(bar);
    // Fonts arriving change the style list's width.
    void document.fonts.ready.then(() => fit.current());
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!open) return;
    // A press outside the toolbar and its menus puts the tools away.
    const press = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest(".docs-toolbar, .menu, dialog")) setOpen(false);
    };
    document.addEventListener("pointerdown", press);
    return () => document.removeEventListener("pointerdown", press);
  }, [open]);
  return { toolbar, row, overflowing, open, setOpen };
}

/** The font menu, each font's name shown in that font, as in Google Docs:
 * the fonts that come with the app, and the font pack's fonts the reader
 * added with **More fonts**. Choosing a font sets it in its regular
 * weight, and a font with more than one weight has them in a submenu.
 * With more than one font selected, the button shows none. */
function FontPicker({ font, weight, run, admin }: { font: string | null; weight: number | null; run: Run; admin: boolean }) {
  const [menu, setMenu] = useState<{
    place: MenuPlace;
    byKeyboard: boolean;
  } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [mine, setMine] = useState<readonly string[]>(() => knownSettings()?.fonts ?? []);
  useEffect(() => {
    let current = true;
    loadSettings().then(
      (settings) => current && setMine(settings.fonts),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        class="docs-style docs-font"
        title={t("docs.font")}
        aria-label={t("docs.font")}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) =>
          setMenu({
            place: { under: event.currentTarget },
            byKeyboard: event.detail === 0,
          })
        }
      >
        <span class="docs-font-name">{font ?? ""}</span>
        <ChevronIcon />
      </button>
      {menu && (
        <Menu
          label={t("docs.font")}
          entries={[
            { label: t("docs.moreFonts"), onSelect: () => setChoosing(true) },
            SEPARATOR,
            ...menuFonts(mine, font).map((choice) => ({
              label: choice.name,
              font: fontStack(choice.name),
              checked: choice.name === font,
              onSelect: () => run(setFont(choice.name)),
              submenu:
                choice.weights.length > 1
                  ? choice.weights.map((each) => ({
                      label: t(`docs.weight${each}` as MessageKey),
                      font: fontStack(choice.name),
                      weight: each,
                      checked: choice.name === font && each === weight,
                      onSelect: () => run(setFont(choice.name, each)),
                    }))
                  : undefined,
            })),
          ]}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {choosing && (
        <MoreFontsDialog
          mine={mine}
          admin={admin}
          onSaved={setMine}
          onClose={() => {
            setChoosing(false);
            // Back to the text, where the caret was.
            run(() => true);
          }}
        />
      )}
    </>
  );
}

/** The font menu's fonts, by name: the app's own, the pack fonts the
 * reader added that this server has, and the selection's font, if it's a
 * pack font, so it shows as chosen. */
function menuFonts(mine: readonly string[], current: string | null): FontChoice[] {
  const fonts = new Map(FONTS.map((choice) => [choice.name, choice]));
  for (const name of [...mine, ...(current ? [current] : [])]) {
    const choice = fontNamed(name);
    if (choice?.pack && (fontIsHere(choice) || name === current)) fonts.set(choice.name, choice);
  }
  return [...fonts.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The size in points, with a step down and up on either side, as in
 * Google Docs. Typing a size and pressing Enter sets it, and the list
 * offers the usual ones. */
function SizeBox({ size, run }: { size: number | null; run: Run }) {
  // What's typed, until it's set or dropped.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? (size === null ? "" : String(size));
  const apply = (text: string) => {
    setTyped(null);
    const points = fitSize(Number(text.trim().replace(",", ".")));
    if (text.trim() && points !== null) run(setSize(points));
  };
  return (
    <span class="docs-size">
      <ToolButton label={t("docs.smaller")} onClick={() => run(stepFontSize(-1))}>
        <MinusIcon />
      </ToolButton>
      <input
        class="docs-size-input"
        inputMode="decimal"
        list="docs-sizes"
        title={t("docs.fontSize")}
        aria-label={t("docs.fontSize")}
        value={shown}
        onFocus={(event) => event.currentTarget.select()}
        onInput={(event) => {
          const value = event.currentTarget.value;
          // Choosing from the list sets the size straight away.
          if ((event as InputEvent).inputType === "insertReplacementText" || !(event as InputEvent).inputType) apply(value);
          else setTyped(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply(event.currentTarget.value);
          } else if (event.key === "Escape") {
            event.preventDefault();
            setTyped(null);
            run(() => true);
          }
        }}
        onBlur={() => setTyped(null)}
      />
      <datalist id="docs-sizes">
        {SIZES.map((choice) => (
          <option key={choice} value={choice} />
        ))}
      </datalist>
      <ToolButton label={t("docs.larger")} onClick={() => run(stepFontSize(1))}>
        <PlusIcon />
      </ToolButton>
    </span>
  );
}

/** Text color or highlight: the button shows the color now in a bar under
 * its icon, and opens the grid. */
function ColorButton({ kind, color, run }: { kind: "text" | "highlight"; color: string | null; run: Run }) {
  const [open, setOpen] = useState<{
    under: Element;
    byKeyboard: boolean;
  } | null>(null);
  const label = t(kind === "text" ? "docs.textColor" : "docs.highlight");
  const bar = color ?? (kind === "text" ? "currentColor" : "transparent");
  return (
    <>
      <button
        type="button"
        class="icon-button docs-tool docs-color-button"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => setOpen(open ? null : { under: event.currentTarget, byKeyboard: event.detail === 0 })}
      >
        {kind === "text" ? <TextColorIcon /> : <HighlightIcon />}
        <span class="docs-color-bar" style={{ backgroundColor: bar }} aria-hidden="true" />
      </button>
      {open && (
        <ColorMenu
          label={label}
          noneLabel={t(kind === "text" ? "docs.colorDefault" : "docs.colorNone")}
          color={color}
          under={open.under}
          byKeyboard={open.byKeyboard}
          onPick={(picked) => run(kind === "text" ? setColor(picked) : setHighlight(picked))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** A toolbar button that opens a menu under it. `entries` runs as it
 * opens, so the menu shows the selection as it is then. */
function MenuButton({
  label,
  icon,
  entries,
  narrow,
}: {
  label: string;
  icon: ComponentChildren;
  entries: () => MenuEntry[];
  /** A small arrow beside the button before it, as Google Docs has. */
  narrow?: boolean;
}) {
  const [menu, setMenu] = useState<{
    place: MenuPlace;
    byKeyboard: boolean;
  } | null>(null);
  return (
    <>
      <button
        type="button"
        class={narrow ? "icon-button docs-tool docs-tool-narrow" : "icon-button docs-tool"}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) =>
          setMenu({
            place: { under: event.currentTarget },
            byKeyboard: event.detail === 0,
          })
        }
      >
        {icon}
      </button>
      {menu && (
        <Menu label={label} entries={entries()} place={menu.place} byKeyboard={menu.byKeyboard} onClose={() => setMenu(null)} />
      )}
    </>
  );
}

function ToolButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      class="icon-button docs-tool"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      // The editor keeps its selection while a button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A picture's alt text: what it shows, for someone who can't see it, such
 * as a person using a screen reader. Downloads and the file keep it. */
/** **File** > **Open**: the reader's documents and the ones shared with
 * them, newest first, found by name. Each is a link, so it opens in a new
 * tab too. */
function OpenDialog({ current, onClose }: { current: string | null; onClose: () => void }) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    listDocuments().then(
      (found) => setDocuments(found.documents),
      () => setError(t("docs.loadFailed")),
    );
  }, []);
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = documents?.filter((document) => words.every((word) => document.name.toLocaleLowerCase().includes(word)));
  // The open document is already here.
  const go = (document: DocumentInfo) => (document.id === current ? onClose() : navigate(documentPath(document.id)));

  return (
    <Dialog title={t("docs.openTitle")} class="docs-open-dialog" onClose={onClose}>
      <input
        type="search"
        class="docs-open-search"
        aria-label={t("docs.openSearch")}
        placeholder={t("docs.openSearch")}
        autoFocus
        value={query}
        onInput={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          // Enter opens the first that matches.
          if (event.key !== "Enter" || !shown?.[0]) return;
          event.preventDefault();
          go(shown[0]);
        }}
      />
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : !shown ? (
        <p class="loading">{t("shell.loading")}</p>
      ) : shown.length === 0 ? (
        <p class="hint">{documents?.length ? t("docs.openNoMatch") : t("docs.openNone")}</p>
      ) : (
        <ul class="docs-open-list">
          {shown.map((document) => (
            <li key={document.id}>
              <a
                href={documentPath(document.id)}
                aria-current={document.id === current ? "page" : undefined}
                onClick={(event) => {
                  if (document.id !== current) return followLink(event);
                  event.preventDefault();
                  onClose();
                }}
              >
                <span class="docs-open-icon" aria-hidden="true">
                  <DocIcon />
                </span>
                <span class="docs-open-name">{document.name}</span>
                <span class="docs-open-meta">
                  {document.owner ? `${document.owner} · ${formatDate(document.modified_at)}` : formatDate(document.modified_at)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <div class="dialog-buttons">
        <span class="spacer" />
        <button type="button" class="secondary" onClick={onClose}>
          {t("docs.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

function AltTextDialog({ alt, onApply, onClose }: { alt: string; onApply: (alt: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState(alt);
  return (
    <Dialog title={t("docs.altTextTitle")} class="docs-alt-dialog" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onApply(typed);
        }}
      >
        <label class="field">
          <span>{t("docs.altTextLabel")}</span>
          <textarea
            rows={3}
            maxLength={MAX_ALT}
            autoFocus
            value={typed}
            onInput={(event) => setTyped(event.currentTarget.value)}
            onKeyDown={(event) => {
              // Enter saves, as in the other dialogs. Alt text is one line.
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                onApply(typed);
              }
            }}
          />
        </label>
        <p class="hint">{t("docs.altTextHint")}</p>
        <div class="dialog-buttons">
          <span class="spacer" />
          <button type="button" class="secondary" onClick={onClose}>
            {t("docs.cancel")}
          </button>
          <button type="submit">{t("docs.altTextApply")}</button>
        </div>
      </form>
    </Dialog>
  );
}

function LinkDialog({
  href,
  hasLink,
  onApply,
  onRemove,
  onClose,
}: {
  href: string;
  hasLink: boolean;
  onApply: (href: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(href);
  const [problem, setProblem] = useState("");
  return (
    <Dialog title={t("docs.linkTitle")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const link = linkFromTyped(typed);
          if (!link) {
            setProblem(t("docs.linkInvalid"));
            return;
          }
          onApply(link);
        }}
      >
        <label class="field">
          <span>{t("docs.linkAddress")}</span>
          <input type="text" inputMode="url" autoFocus value={typed} onInput={(event) => setTyped(event.currentTarget.value)} />
        </label>
        {problem && (
          <p class="error" role="alert">
            {problem}
          </p>
        )}
        <div class="dialog-buttons">
          {hasLink && (
            <button type="button" class="secondary" onClick={onRemove}>
              {t("docs.linkRemove")}
            </button>
          )}
          <span class="spacer" />
          <button type="button" class="secondary" onClick={onClose}>
            {t("docs.cancel")}
          </button>
          <button type="submit">{t("docs.linkApply")}</button>
        </div>
      </form>
    </Dialog>
  );
}
