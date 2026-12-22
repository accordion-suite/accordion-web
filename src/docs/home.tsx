// Docs' home, with a sidebar as Drive's and Notes' have: Documents, Shared
// with me, Templates, and Trash, then the folders in the Docs place under a
// heading of their own, as in Notes (decision 32). The top bar searches
// documents' names and text.
//
// Right-clicking works as it does in Notes: the page offers a new document
// or folder, a document offers what its ⋮ menu does, and each row in the
// sidebar offers what fits it. Documents and folders can be dragged onto a
// folder in the sidebar.

import type { ComponentChildren, TargetedMouseEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { api, type Session } from "../api.ts";
import { NameDialog } from "../drive/dialogs.tsx";
import { MoreIcon, PeopleIcon, TrashIcon } from "../drive/icons.tsx";
import { holdDrag } from "../drive/move.ts";
import { canChange } from "../drive/item.ts";
import { formatDate, t } from "../i18n.ts";
import { stepFocus } from "../shell/arrow-keys.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { useLive } from "../shell/live.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { type HomeNotice, HomeNoticeView, menuAt } from "../shell/notice.tsx";
import { PageTitle } from "../shell/page.tsx";
import {
  FolderPicker,
  FolderTree,
  inside,
  makeFolder,
  type Movable,
  movableFolder,
  moveInto,
  Place,
  type PlaceFolder,
  placeName,
  renameFolder,
  restoreFolder,
  trashFolder,
  useFolderDrop,
} from "../shell/place-folders.tsx";
import { PlaceSearch } from "../shell/place-search.tsx";
import { followLink, navigate, usePath, useQuery } from "../shell/router.ts";
import { ShortcutsDialog } from "../shell/shortcuts-dialog.tsx";
import { expandSidebar } from "../shell/sidebar.ts";
import { SidebarToggle } from "../shell/sidebar-toggle.tsx";
import { TopBar } from "../shell/top-bar.tsx";
import { typing } from "../shell/typing.ts";
import {
  deleteForever,
  type DocumentInfo,
  documentPath,
  emptyTrash,
  inFolder,
  listDocuments,
  listTrash,
  loadSettings,
  NEW_DOCUMENT_PATH,
  renameDocument,
  restoreDocument,
  type TrashedDocument,
} from "./docs-api.ts";
import { DocumentTable, ListTools, useDocumentSort, useDocumentView } from "./document-list.tsx";
import { sortDocuments } from "./document-sort.ts";
import { homeKeyReader, homeShortcuts } from "./home-keys.ts";
import { copyAndOpen, CopyDialog, takeTrashedOnPage } from "./home-parts.tsx";
import { DocIcon, TemplatesIcon } from "./icons.tsx";
import { documentPreview, PagePreview } from "./page-preview.tsx";
import { StartRow, TemplateGallery } from "./templates.tsx";

type View =
  | { kind: "home" }
  | { kind: "shared" }
  | { kind: "templates" }
  | { kind: "trash" }
  | { kind: "folder"; id: string }
  | { kind: "search"; q: string };

function viewOf(path: string, q: string | null): View | null {
  const trimmed = path.replace(/\/$/, "");
  if (trimmed === "/docs") return { kind: "home" };
  if (trimmed === "/docs/shared") return { kind: "shared" };
  if (trimmed === "/docs/templates") return { kind: "templates" };
  if (trimmed === "/docs/trash") return { kind: "trash" };
  if (trimmed === "/docs/search") return { kind: "search", q: q ?? "" };
  const folder = /^\/docs\/folder\/([^/]+)$/.exec(trimmed);
  if (folder) return { kind: "folder", id: folder[1]! };
  return null;
}

function folderPath(id: string): string {
  return `/docs/folder/${id}`;
}

/** An open right-click or ⋮ menu. `on` is what it's for, which is marked. */
interface OpenMenu {
  label: string;
  entries: MenuEntry[];
  place: MenuPlace;
  byKeyboard: boolean;
  on: string;
  /** Lines up with the end of a ⋮ button. */
  align?: "end";
}

/** A dialog that a menu opened. */
type Open =
  | { kind: "move"; things: Movable[] }
  | { kind: "newFolder"; parent: string }
  | { kind: "renameFolder"; folder: PlaceFolder }
  | { kind: "deleteFolder"; folder: PlaceFolder }
  | { kind: "rename"; document: DocumentInfo }
  | { kind: "copy"; document: DocumentInfo }
  | { kind: "emptyTrash" }
  | { kind: "shortcuts" };

/** A document as something to move. One at the top is in `top`. */
function movableDocument(document: DocumentInfo, top: string): Movable {
  return { id: document.id, name: document.name, parent: document.folder ?? top };
}

export function DocsHome({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const path = usePath();
  const q = useQuery("q");
  const view = viewOf(path, q);
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [folders, setFolders] = useState<PlaceFolder[]>([]);
  const [top, setTop] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<HomeNotice | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mode, setMode] = useDocumentView();
  const [sort, setSort] = useDocumentSort();
  const searchWords = view?.kind === "search" ? view.q : "";

  function load(): Promise<void> {
    return listDocuments(searchWords || undefined).then(
      (found) => {
        setDocuments(found.documents);
        setFolders(found.folders ?? []);
        setTop(found.top);
        setError("");
      },
      () => setError(t("docs.loadFailed")),
    );
  }
  useEffect(() => void load(), [searchWords]);
  // Documents are files in Drive, so a change there, in another tab, or on
  // another device can change them.
  useLive("drive.items", () => void load());
  useLive("drive.shared", () => void load());
  useEffect(() => setSidebarOpen(false), [path]);
  // A new document starts with the reader's default page, so it's ready
  // before they choose one.
  useEffect(() => void loadSettings().catch(() => undefined), []);
  // A document moved to the trash from its own page says so here.
  useEffect(() => {
    const document = takeTrashedOnPage();
    if (document) trashed(document);
  }, []);

  async function act(change: () => Promise<unknown>, done?: HomeNotice) {
    try {
      await change();
      if (done) setNotice(done);
    } catch (problem) {
      setNotice({ text: problemText(problem), problem: true });
    }
    void load();
  }

  /** What a folder is called, with the top named Docs. */
  const placeOf = (id: string) => (top ? placeName(folders, id, top, t("docs.title")) : t("docs.title"));

  /** Moves documents or folders, asking first if that shares them. */
  const move = (things: Movable[], into: string) =>
    act(async () => {
      if (!top) return;
      const moved = await moveInto(things, { id: into, name: placeOf(into) });
      if (moved) setNotice(moved);
    });
  const drop = useFolderDrop(folders, top, (things, into) => void move(things, into));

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
        await act(() => api("POST", `/api/drive/items/${document.id}/restore`), {
          text: t("drive.restoredOne", { name: document.name }),
        });
      },
    });
  }

  /** The folder a new folder or document goes in from here. */
  const hereFolder = view?.kind === "folder" ? view.id : top;

  function openMenu(event: MouseEvent, holder: Element, on: string, label: string, entries: MenuEntry[]) {
    if (entries.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    setMenu({ label, entries, on, ...menuAt(event, holder) });
  }

  // The menus.

  function newEntries(folder: string | null): MenuEntry[] {
    if (!top) return [];
    const into = folder && folder !== top ? folder : null;
    return [
      { label: t("docs.newDocument"), icon: <DocIcon />, onSelect: () => navigate(inFolder(NEW_DOCUMENT_PATH, into)) },
      SEPARATOR,
      { label: t("folders.newFolder"), onSelect: () => setOpen({ kind: "newFolder", parent: folder ?? top }) },
    ];
  }

  /** A document's menu. Documents others shared can't be moved, and only
   * those who can change one rename it or move it to the trash. */
  function documentEntries(document: DocumentInfo): MenuEntry[] {
    const own = document.access === "owner";
    const entries: MenuEntry[] = [
      { label: t("shortcuts.newTab"), onSelect: () => window.open(documentPath(document.id), "_blank", "noopener") },
      // Viewers can copy too: the copy is theirs, in their own Docs.
      { label: t("docs.copyMenu"), onSelect: () => setOpen({ kind: "copy", document }) },
    ];
    if (canChange(document.access))
      entries.push({ label: t("drive.rename"), onSelect: () => setOpen({ kind: "rename", document }) });
    if (own && top) {
      entries.push({
        label: t("docs.moveToFolder"),
        onSelect: () => setOpen({ kind: "move", things: [movableDocument(document, top)] }),
      });
      if (document.folder && document.folder !== top) {
        entries.push({ label: t("docs.removeFromFolder"), onSelect: () => void move([movableDocument(document, top)], top) });
      }
    }
    entries.push({
      label: t("docs.showInDrive"),
      onSelect: () =>
        navigate(
          !own
            ? `/drive/shared?file=${document.id}`
            : document.folder && document.folder !== top
              ? `/drive/folder/${document.folder}?file=${document.id}`
              : `/drive/place/docs?file=${document.id}`,
        ),
    });
    if (canChange(document.access)) entries.push(SEPARATOR, { label: t("drive.toTrash"), onSelect: () => void trash(document) });
    return entries;
  }

  function folderEntries(folder: PlaceFolder): MenuEntry[] {
    if (!top) return [];
    return [
      { label: t("docs.open"), onSelect: () => navigate(folderPath(folder.id)) },
      { label: t("docs.newDocument"), onSelect: () => navigate(inFolder(NEW_DOCUMENT_PATH, folder.id)) },
      { label: t("docs.newFolderInside"), onSelect: () => setOpen({ kind: "newFolder", parent: folder.id }) },
      SEPARATOR,
      { label: t("drive.rename"), onSelect: () => setOpen({ kind: "renameFolder", folder }) },
      { label: t("docs.moveFolder"), onSelect: () => setOpen({ kind: "move", things: [movableFolder(folder, top)] }) },
      { label: t("docs.showInDrive"), onSelect: () => navigate(`/drive/folder/${folder.id}`) },
      SEPARATOR,
      { label: t("docs.deleteFolder"), onSelect: () => setOpen({ kind: "deleteFolder", folder }) },
    ];
  }

  /** Right-clicking empty space on the page. */
  function pageMenu(event: TargetedMouseEvent<HTMLElement>) {
    const target = event.target as Element;
    if (event.defaultPrevented || target.closest("a, button, input, textarea, dialog")) return;
    if (view?.kind !== "home" && view?.kind !== "folder") return;
    openMenu(event, target, "page", t("docs.pageActions"), newEntries(view.kind === "folder" ? view.id : null));
  }

  function showMenu(document: DocumentInfo, place: MenuPlace, byKeyboard: boolean, fromButton: boolean) {
    setMenu({
      label: t("drive.actionsFor", { name: document.name }),
      entries: documentEntries(document),
      place,
      byKeyboard,
      on: document.id,
      align: fromButton ? "end" : undefined,
    });
  }

  // Drive's keys, since the home lists documents as Drive lists files.
  const readKey = useRef(homeKeyReader());
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKey.current = (event) => {
    const target = event.target;
    if (event.defaultPrevented || typing(target) || document.querySelector("dialog[open]")) return;
    if (target instanceof Element && target.closest("[role=menu], select")) return;
    if (doKey(event)) event.preventDefault();
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => onKey.current(event);
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, []);

  /** Does what a key asks for, and says whether it asked for anything. */
  function doKey(event: KeyboardEvent): boolean {
    const key = readKey.current(event);
    if (!key) return false;
    const items = [...window.document.querySelectorAll<HTMLElement>(".frame-main [data-document]")];
    const item = items.find((each) => each.contains(window.document.activeElement));
    const document = item && documents?.find((each) => each.id === item.dataset.document);
    if (typeof key === "object") return !!item && stepFocus(items, key.arrow);
    switch (key) {
      case "help":
        setOpen({ kind: "shortcuts" });
        return true;
      case "search":
        window.document.querySelector<HTMLInputElement>(".top-bar .search input")?.select();
        return true;
      case "undo": {
        const undo = notice?.undo;
        if (!undo) return false;
        setNotice(null);
        void undo();
        return true;
      }
      case "newDocument":
        navigate(inFolder(NEW_DOCUMENT_PATH, view?.kind === "folder" ? view.id : null));
        return true;
      case "newFolder":
        if (!top) return false;
        setOpen({ kind: "newFolder", parent: hereFolder ?? top });
        return true;
      case "sidebar": {
        setSidebarOpen(true);
        expandSidebar();
        const places = window.document.querySelector("#sidebar");
        (
          places?.querySelector<HTMLElement>('.place[aria-current="page"]') ?? places?.querySelector<HTMLElement>(".place")
        )?.focus();
        return true;
      }
      case "documents":
        items[0]?.focus();
        return items.length > 0;
      case "layout":
        setMode(mode === "list" ? "grid" : "list");
        return true;
    }
    if (!item || !document) return false;
    switch (key) {
      case "menu":
        showMenu(document, { under: item }, true, false);
        return true;
      case "rename":
        if (!canChange(document.access)) return false;
        setOpen({ kind: "rename", document });
        return true;
      case "move":
        if (document.access !== "owner" || !top) return false;
        setOpen({ kind: "move", things: [movableDocument(document, top)] });
        return true;
      case "trash": {
        if (!canChange(document.access)) return false;
        // The focus goes on to the next document, since this one leaves.
        const at = items.indexOf(item);
        (items[at + 1] ?? items[at - 1])?.focus();
        void trash(document);
        return true;
      }
    }
  }

  const dragDocument = (document: DocumentInfo, dragging: boolean) =>
    drop.drag(dragging && top ? movableDocument(document, top) : null);

  const cards = (shown: DocumentInfo[]) => (
    <ul class="docs-grid">
      {shown.map((document) => (
        <li key={document.id}>
          <DocumentCard
            document={document}
            menuOpen={menu?.on === document.id}
            onMenu={(place, byKeyboard, fromButton) => showMenu(document, place, byKeyboard, fromButton)}
            onDrag={document.access === "owner" && top ? (dragging) => dragDocument(document, dragging) : undefined}
          />
        </li>
      ))}
    </ul>
  );

  let page: ComponentChildren;
  if (!view) {
    page = (
      <main class="page narrow">
        <PageTitle>{t("notFound.title")}</PageTitle>
        <p>{t("notFound.body")}</p>
      </main>
    );
  } else if (view.kind === "templates") {
    page = <TemplateGallery />;
  } else if (view.kind === "trash") {
    page = <TrashPage onNotice={setNotice} />;
  } else {
    const openFolder = view.kind === "folder" ? folders.find((folder) => folder.id === view.id) : undefined;
    const within = view.kind === "folder" ? inside(folders, view.id) : null;
    const found = (documents ?? []).filter((document) => {
      switch (view.kind) {
        case "home":
        case "search":
          return true;
        case "shared":
          return document.access !== "owner";
        case "folder":
          return document.access === "owner" && document.folder !== null && within!.has(document.folder);
      }
    });
    // Search results stay best match first.
    const sorting = view.kind === "search" ? {} : { sort, onSort: setSort };
    const shown = view.kind === "search" ? found : sortDocuments(found, sort);
    // With the row of templates above them, the documents get a heading of
    // their own, which has the tools beside it.
    const starts = view.kind === "home" || view.kind === "folder";
    const tools = shown.length > 0 && <ListTools mode={mode} onMode={setMode} {...sorting} />;
    const title =
      view.kind === "home"
        ? t("docs.title")
        : view.kind === "shared"
          ? t("docs.sharedWithMe")
          : view.kind === "folder"
            ? (openFolder?.name ?? t("folders.folders"))
            : t("docs.searchTitle", { words: view.q });
    const empty =
      view.kind === "home"
        ? t("docs.none")
        : view.kind === "shared"
          ? t("docs.emptyShared")
          : view.kind === "folder"
            ? t("docs.emptyFolder")
            : t("docs.emptySearch");
    const list =
      documents === null ? (
        !error && <p class="loading">{t("shell.loading")}</p>
      ) : shown.length === 0 ? (
        <p class="hint">{empty}</p>
      ) : mode === "list" ? (
        <DocumentTable documents={shown} {...sorting} menuOn={menu?.on ?? null} onMenu={showMenu} onDrag={dragDocument} />
      ) : (
        cards(shown)
      );
    page = (
      <main class="page docs-home" onContextMenu={pageMenu}>
        <div class="page-head">
          <PageTitle bare={view.kind === "home"}>{title}</PageTitle>
          {!starts && tools}
        </div>
        {starts && <StartRow folder={view.kind === "folder" ? view.id : null} />}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        {starts ? (
          <section class="docs-recent" aria-labelledby="docs-recent-title">
            <div class="docs-recent-head">
              <h2 id="docs-recent-title">{view.kind === "home" ? t("docs.recent") : t("docs.documents")}</h2>
              {tools}
            </div>
            {list}
          </section>
        ) : (
          list
        )}
      </main>
    );
  }

  const rowClass = (on: string) => (menu?.on === on ? "place-row menu-open" : "place-row");

  let dialog: ComponentChildren = null;
  const close = () => setOpen(null);
  if (open?.kind === "move" && top) {
    dialog = (
      <FolderPicker
        things={open.things}
        folders={folders}
        top={top}
        topName={t("docs.title")}
        onMoved={(moved) => {
          close();
          setNotice(moved);
          void load();
        }}
        onNewFolder={async (parent, name) => {
          const made = await makeFolder(parent, name);
          await load();
          return made.id;
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "newFolder" && top) {
    const parent = open.parent;
    dialog = (
      <NameDialog
        title={t("docs.newFolderTitle", { folder: placeOf(parent) })}
        submit={t("folders.create")}
        onSubmit={async (name) => {
          await makeFolder(parent, name);
          close();
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "renameFolder") {
    const folder = open.folder;
    dialog = (
      <NameDialog
        title={t("docs.renameFolderTitle", { name: folder.name })}
        submit={t("drive.rename")}
        initial={folder.name}
        onSubmit={async (name) => {
          await renameFolder(folder.id, name);
          close();
          setNotice({ text: t("docs.renamedFolder", { name }), undo: () => act(() => renameFolder(folder.id, folder.name)) });
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "deleteFolder") {
    const folder = open.folder;
    const within = inside(folders, folder.id);
    const count = (documents ?? []).filter(
      (document) => document.access === "owner" && document.folder !== null && within.has(document.folder),
    ).length;
    dialog = (
      <ConfirmDialog
        title={t("docs.deleteFolderTitle", { name: folder.name })}
        body={count === 0 ? t("docs.deleteEmptyFolderBody") : t("docs.deleteFolderBody", { count })}
        confirm={t("docs.deleteFolder")}
        onConfirm={async () => {
          await trashFolder(folder.id);
          close();
          if (view?.kind === "folder" && within.has(view.id)) navigate("/docs/");
          setNotice({ text: t("docs.deletedFolder", { name: folder.name }), undo: () => act(() => restoreFolder(folder.id)) });
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "rename") {
    const document = open.document;
    dialog = (
      <NameDialog
        title={t("drive.renameNamed", { name: document.name })}
        submit={t("drive.rename")}
        initial={document.name}
        file
        onSubmit={async (name) => {
          const named = await renameDocument(document.id, name);
          setDocuments((now) => now && now.map((other) => (other.id === document.id ? { ...document, name: named } : other)));
          close();
          setNotice({ text: t("drive.renamed", { name: named }) });
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "copy") {
    const document = open.document;
    dialog = (
      <CopyDialog
        name={document.name}
        onCopy={async (name, comments) => {
          await copyAndOpen(document.id, name, comments);
          close();
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "shortcuts") {
    dialog = <ShortcutsDialog groups={homeShortcuts()} onClose={close} />;
  } else if (open?.kind === "emptyTrash") {
    dialog = (
      <ConfirmDialog
        title={t("docs.emptyTrashTitle")}
        body={t("docs.emptyTrashBody")}
        confirm={t("docs.emptyTrashButton")}
        onConfirm={async () => {
          await emptyTrash();
          close();
          setNotice({ text: t("docs.trashEmptied") });
        }}
        onClose={close}
      />
    );
  }

  return (
    <div class={sidebarOpen ? "frame docs-frame sidebar-open" : "frame docs-frame"}>
      <TopBar
        session={session}
        onSignOut={onSignOut}
        module={t("apps.docs")}
        home="/docs/"
        settings="/settings/docs"
        menuOpen={sidebarOpen}
        onMenu={() => setSidebarOpen(!sidebarOpen)}
      >
        <PlaceSearch searched={searchWords} label={t("docs.searchLabel")} base="/docs" />
      </TopBar>
      <nav id="sidebar" class="sidebar" aria-label={t("docs.places")}>
        <ul class="places">
          <Place
            href="/docs/"
            current={view?.kind === "home"}
            icon={<DocIcon />}
            row={top ? drop.rowProps(top, menu?.on === top) : { class: rowClass("home") }}
            onMenu={(event) => openMenu(event, event.currentTarget, top ?? "home", t("docs.documents"), newEntries(null))}
          >
            {t("docs.documents")}
          </Place>
          <Place href="/docs/shared" current={view?.kind === "shared"} icon={<PeopleIcon />}>
            {t("docs.sharedWithMe")}
          </Place>
          <Place href="/docs/templates" current={view?.kind === "templates"} icon={<TemplatesIcon />}>
            {t("docs.templates")}
          </Place>
          <Place
            href="/docs/trash"
            current={view?.kind === "trash"}
            icon={<TrashIcon />}
            row={{ class: rowClass("trash") }}
            onMenu={(event) =>
              openMenu(event, event.currentTarget, "trash", t("docs.trash"), [
                { label: t("docs.open"), onSelect: () => navigate("/docs/trash") },
                { label: t("docs.emptyTrashButton"), onSelect: () => setOpen({ kind: "emptyTrash" }) },
              ])
            }
          >
            {t("docs.trash")}
          </Place>
          {top && (
            <FolderTree
              folders={folders}
              top={top}
              current={view?.kind === "folder" ? view.id : null}
              path={folderPath}
              drop={drop}
              menuOn={menu?.on ?? null}
              onNew={() => setOpen({ kind: "newFolder", parent: hereFolder ?? top })}
              onHeadingMenu={(event) =>
                openMenu(event, event.currentTarget, "folders", t("folders.folders"), [
                  { label: t("folders.newFolder"), onSelect: () => setOpen({ kind: "newFolder", parent: top }) },
                ])
              }
              onMenu={(event, folder) =>
                openMenu(
                  event,
                  event.currentTarget,
                  folder.id,
                  t("drive.actionsFor", { name: folder.name }),
                  folderEntries(folder),
                )
              }
            />
          )}
        </ul>
        <p class="hint notes-where">{t("docs.inDrive")}</p>
        <SidebarToggle />
      </nav>
      <div class="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <div class="frame-main">{page}</div>
      {menu && (
        <Menu
          label={menu.label}
          entries={menu.entries}
          place={menu.place}
          align={menu.align}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog}
      <div class="notice-area" role="status">
        {notice && <HomeNoticeView notice={notice} onClose={() => setNotice(null)} />}
      </div>
    </div>
  );
}

/** A document on Docs' home: the top of its page as the editor shows it,
 * its name, who owns it if someone shared it, and when it last changed. */
function DocumentCard({
  document,
  menuOpen,
  onMenu,
  onDrag,
}: {
  document: DocumentInfo;
  menuOpen: boolean;
  /** Opens the document's menu, from its ⋮ button or a right-click. */
  onMenu: (place: MenuPlace, byKeyboard: boolean, fromButton: boolean) => void;
  /** Starts and ends dragging it onto a folder, for documents the reader
   * owns. */
  onDrag?: (dragging: boolean) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div class="docs-card-frame">
      <a
        class="docs-card"
        href={documentPath(document.id)}
        data-document={document.id}
        onClick={followLink}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onMenu(menuAt(event, event.currentTarget).place, menuAt(event, event.currentTarget).byKeyboard, false);
        }}
        onDragStart={(event) => {
          if (!onDrag) return;
          event.dataTransfer!.effectAllowed = "move";
          holdDrag(event, document.name);
          onDrag(true);
        }}
        onDragEnd={() => onDrag?.(false)}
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
        onClick={(event) => onMenu({ under: event.currentTarget }, event.detail === 0, true)}
      >
        <MoreIcon />
      </button>
    </div>
  );
}

/** Documents in the trash, which is Drive's, to restore or delete for good,
 * as Notes' trash does. */
function TrashPage({ onNotice }: { onNotice: (notice: HomeNotice) => void }) {
  const [documents, setDocuments] = useState<TrashedDocument[] | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<{ document: TrashedDocument } | "all" | null>(null);
  const [menu, setMenu] = useState<{ document: TrashedDocument; place: MenuPlace; byKeyboard: boolean } | null>(null);

  function load() {
    listTrash().then(
      (found) => {
        setDocuments(found.documents);
        setError("");
      },
      (problem) => setError(problemText(problem)),
    );
  }
  useEffect(load, []);
  useLive("drive.items", load);

  function restore(document: TrashedDocument) {
    restoreDocument(document.id).then(
      () => {
        onNotice({ text: t("drive.restoredOne", { name: document.name }) });
        load();
      },
      (problem) => onNotice({ text: problemText(problem), problem: true }),
    );
  }

  return (
    <main class="page docs-home">
      <div class="page-head">
        <PageTitle>{t("docs.trash")}</PageTitle>
        {documents && documents.length > 0 && (
          <button type="button" class="secondary" onClick={() => setConfirm("all")}>
            {t("docs.emptyTrashButton")}
          </button>
        )}
      </div>
      <p class="hint">{t("docs.trashExplain")}</p>
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : documents === null ? (
        <p class="loading">{t("shell.loading")}</p>
      ) : documents.length === 0 ? (
        <p class="hint">{t("docs.emptyTrash")}</p>
      ) : (
        <ul class="docs-grid">
          {documents.map((document) => (
            <li key={document.id}>
              <TrashCard
                document={document}
                menuOpen={menu?.document.id === document.id}
                onMenu={(event) => {
                  event.preventDefault();
                  setMenu({ document, ...menuAt(event, event.currentTarget) });
                }}
                onRestore={() => restore(document)}
                onDelete={() => setConfirm({ document })}
              />
            </li>
          ))}
        </ul>
      )}
      {menu && (
        <Menu
          label={t("drive.actionsFor", { name: menu.document.name })}
          entries={[
            { label: t("docs.restore"), onSelect: () => restore(menu.document) },
            { label: t("docs.deleteForever"), onSelect: () => setConfirm({ document: menu.document }) },
          ]}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm === "all" ? t("docs.emptyTrashTitle") : t("docs.deleteForeverTitle", { name: confirm.document.name })}
          body={confirm === "all" ? t("docs.emptyTrashBody") : t("docs.deleteForeverBody")}
          confirm={confirm === "all" ? t("docs.emptyTrashButton") : t("docs.deleteForever")}
          onConfirm={async () => {
            if (confirm === "all") await emptyTrash();
            else await deleteForever(confirm.document.id);
            setConfirm(null);
            if (confirm === "all") onNotice({ text: t("docs.trashEmptied") });
            load();
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </main>
  );
}

/** A document in the trash: its page, name, and when it went, with Restore
 * and Delete forever. It doesn't open, as in Notes' trash. */
function TrashCard({
  document,
  menuOpen,
  onMenu,
  onRestore,
  onDelete,
}: {
  document: TrashedDocument;
  menuOpen: boolean;
  onMenu: (event: TargetedMouseEvent<HTMLElement>) => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div class={menuOpen ? "docs-card-frame docs-trashed menu-open" : "docs-card-frame docs-trashed"} onContextMenu={onMenu}>
      <div class="docs-card">
        <span class={failed ? "docs-card-page" : "docs-card-page has-page"} aria-hidden="true">
          {failed ? <DocIcon /> : <PagePreview source={documentPreview(document)} onError={() => setFailed(true)} />}
        </span>
        <span class="docs-card-name">
          <span class="docs-card-icon">
            <DocIcon />
          </span>
          <span class="docs-card-title">{document.name}</span>
        </span>
        <span class="docs-card-meta">{t("docs.trashedOn", { date: formatDate(document.trashed_at) })}</span>
        <span class="docs-trash-actions">
          <button type="button" class="link" onClick={onRestore}>
            {t("docs.restore")}
          </button>
          <button type="button" class="link" onClick={onDelete}>
            {t("docs.deleteForever")}
          </button>
        </span>
      </div>
    </div>
  );
}
