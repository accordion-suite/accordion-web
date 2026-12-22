// Notes, as in Google Keep (decision 31): a box to take a note, then the
// notes as cards, pinned ones first. The sidebar has the notes, each label,
// the archive, and the trash, then the folders in the Notes place under a
// heading of their own (decision 32), last so the heading covers only them.
// The app loads this module only when Notes opens, so Drive's first load
// stays small.
//
// Right-clicking works as it does in Drive: the page offers a new note,
// list, or folder, a note offers what its buttons do and more, and each row
// in the sidebar offers what fits it, such as renaming a label or a folder.
// Notes can also be dragged onto a folder in the sidebar.

import "./messages.ts";

import type { ComponentChildren, TargetedMouseEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import type { Session } from "../api.ts";
import { api, ApiError } from "../api.ts";
import { NameDialog, ShareDialog } from "../drive/dialogs.tsx";
import type { Item } from "../drive/item.ts";
import { CloseIcon, PlusIcon, TrashIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { ConfirmDialog, Dialog, problemText } from "../shell/dialog.tsx";
import { useLive } from "../shell/live.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { PageTitle } from "../shell/page.tsx";
import { followLink, navigate, usePath, useQuery } from "../shell/router.ts";
import { SidebarToggle } from "../shell/sidebar-toggle.tsx";
import { TopBar } from "../shell/top-bar.tsx";
import { rememberAppPage } from "../shell/last-app.ts";
import { stepFocus } from "../shell/arrow-keys.ts";
import { ShortcutsDialog } from "../shell/shortcuts-dialog.tsx";
import { typing } from "../shell/typing.ts";
import { notesKey, notesShortcuts } from "./keys.ts";
import { toggleTask } from "./checklist.ts";
import { notesSettings } from "./preferences.ts";
import {
  FolderPicker,
  FolderTree,
  inside,
  makeFolder,
  type Movable,
  movableFolder,
  moveInto,
  Place,
  placeName,
  renameFolder,
  restoreFolder,
  trashFolder,
  useFolderDrop,
} from "../shell/place-folders.tsx";
import { PlaceSearch } from "../shell/place-search.tsx";
import { movableNote, noteName } from "./folders.tsx";
import { ArchiveIcon, ChecklistIcon, EditIcon, LabelIcon, NoteIcon, ReminderIcon } from "./icons.tsx";
import { NoteBody, NoteCard } from "./note-card.tsx";
import { ColorMenu, Composer, LabelPicker, NoteEditor } from "./note-editor.tsx";
import { applyReminder, type ReminderAction, ReminderDialog, ReminderMenu } from "./reminder-menu.tsx";
import { byDue } from "./reminders.ts";
import {
  addLabel,
  changeNote,
  createNote,
  deleteForever,
  emptyTrash,
  listNotes,
  listTrash,
  type Note,
  type NoteFolder,
  openNote,
  removeLabel,
  renameLabel,
  restoreNote,
  trashNote,
  type TrashedNote,
} from "./notes-api.ts";

type View =
  | { kind: "notes" }
  | { kind: "reminders" }
  | { kind: "archive" }
  | { kind: "trash" }
  | { kind: "label"; label: string }
  | { kind: "folder"; id: string }
  | { kind: "search"; q: string };

function viewOf(path: string, q: string | null): View | null {
  const trimmed = path.replace(/\/$/, "");
  if (trimmed === "/notes") return { kind: "notes" };
  if (trimmed === "/notes/reminders") return { kind: "reminders" };
  if (trimmed === "/notes/archive") return { kind: "archive" };
  if (trimmed === "/notes/trash") return { kind: "trash" };
  if (trimmed === "/notes/search") return { kind: "search", q: q ?? "" };
  const folder = /^\/notes\/folder\/([^/]+)$/.exec(trimmed);
  if (folder) return { kind: "folder", id: folder[1]! };
  const label = /^\/notes\/label\/([^/]+)$/.exec(trimmed);
  if (label) {
    try {
      return { kind: "label", label: decodeURIComponent(label[1]!) };
    } catch {
      return null;
    }
  }
  return null;
}

export function labelPath(label: string): string {
  return `/notes/label/${encodeURIComponent(label)}`;
}

function folderPath(id: string): string {
  return `/notes/folder/${id}`;
}

interface Notice {
  text: string;
  undo?: () => Promise<unknown>;
}

/** An open right-click menu. `on` is what it's for, which is marked. */
interface OpenMenu {
  label: string;
  entries: MenuEntry[];
  place: MenuPlace;
  byKeyboard: boolean;
  on: string;
}

/** Where a right-click menu opens: at the pointer, or under what has focus
 * for the context menu key, which gives no position. */
function menuAt(event: MouseEvent, holder: Element): { place: MenuPlace; byKeyboard: boolean } {
  const byKeyboard = !event.clientX && !event.clientY;
  return { place: byKeyboard ? { under: holder } : { x: event.clientX, y: event.clientY }, byKeyboard };
}

/** A dialog that a menu opened. */
type Open =
  | { kind: "move"; things: Movable[] }
  | { kind: "labels"; note: Note }
  | { kind: "reminder"; note: Note }
  | { kind: "share"; item: Item }
  | { kind: "newFolder"; parent: string }
  | { kind: "renameFolder"; folder: NoteFolder }
  | { kind: "deleteFolder"; folder: NoteFolder }
  | { kind: "renameLabel"; label: string }
  | { kind: "deleteLabel"; label: string }
  | { kind: "emptyTrash" }
  | { kind: "shortcuts" };

export function Notes({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const path = usePath();
  const q = useQuery("q");
  const view = viewOf(path, q);
  useEffect(() => rememberAppPage("notes", q ? `${path}?q=${encodeURIComponent(q)}` : path), [path, q]);
  // Lists show the way the reader's settings say, so they load with the
  // notes rather than after.
  useEffect(() => void notesSettings(), []);
  const [notes, setNotes] = useState<Note[] | null>(null);
  /** The notes shown, for live updates to check against. */
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const [labels, setLabels] = useState<string[]>([]);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [top, setTop] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  /** Pictures to add to the note being opened, chosen while taking it, or
   * a memo to record in it. */
  const [adding, setAdding] = useState<{ id: string; files: File[]; record?: "memo" | "transcribed" } | null>(null);
  const [editingLabels, setEditingLabels] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [colors, setColors] = useState<{ note: Note; place: MenuPlace } | null>(null);
  const [reminding, setReminding] = useState<{ note: Note; place: MenuPlace } | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [start, setStart] = useState<{ kind: "note" | "list"; at: number } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const searchWords = view?.kind === "search" ? view.q : "";

  function load(): Promise<void> {
    return listNotes(searchWords || undefined).then(
      (found) => {
        setNotes(found.notes);
        setLabels(found.labels);
        setFolders(found.folders ?? []);
        setTop(found.top);
        setError("");
      },
      (problem) => setError(problemText(problem)),
    );
  }
  useEffect(() => void load(), [searchWords]);
  // Notes are files in Drive, so a change there, in another tab, or on
  // another device can change them.
  useLive("drive.items", () => void load());
  // Notes others shared are in their owners' folders, which the reader
  // can't open, so changes to them come as activity on each note, and
  // sharing changes as what's shared with the reader.
  useLive("drive.activity", (ids) => {
    if (ids === null || notesRef.current?.some((note) => note.owner && ids.includes(note.id))) void load();
  });
  useLive("drive.shared", () => void load());
  // A reminder rang, or the reader changed one in another tab.
  useLive("notes.reminders", () => void load());
  // A memo stopped waiting for its transcript without changing the note.
  useLive("notes.transcripts", () => void load());
  useEffect(() => setSidebarOpen(false), [path]);
  // The bell links to a note with ?note=, which opens it here.
  const opening = useQuery("note");
  useEffect(() => {
    if (!opening) return;
    setEditing(opening);
    navigate(path, { replace: true });
  }, [opening]);

  /** Shows a change to one note at once, before the list loads again. */
  function replace(note: Note) {
    setNotes((current) => current && current.map((each) => (each.id === note.id ? note : each)));
  }

  async function act(change: () => Promise<unknown>, done?: Notice) {
    try {
      await change();
      if (done) setNotice(done);
    } catch (problem) {
      setNotice({ text: problemText(problem) });
    }
    void load();
  }

  const trash = (note: Note) => act(() => trashNote(note.id), { text: t("notes.trashed"), undo: () => restoreNote(note.id) });
  const archive = (note: Note) =>
    act(() => changeNote(note.id, { archived: !note.archived }), {
      text: t(note.archived ? "notes.unarchived" : "notes.archived"),
      undo: () => changeNote(note.id, { archived: note.archived }),
    });
  const pin = (note: Note) => act(() => changeNote(note.id, { pinned: !note.pinned }).then(replace));
  const remind = (note: Note, action: ReminderAction) =>
    act(async () => {
      const { reminder, text } = await applyReminder(note.id, action);
      replace({ ...note, reminder });
      setNotice({ text });
    });
  // The card has only the start of the text, so the note is opened first,
  // and the whole of it is saved. A shared note may be saved by someone
  // typing in it in between, so that's tried once more.
  const toggle = (note: Note, index: number) =>
    act(async () => {
      for (let attempt = 0; ; attempt++) {
        const full = await openNote(note.id);
        try {
          replace(await changeNote(note.id, { base: full.hash, body: toggleTask(full.body, index) }));
          return;
        } catch (problem) {
          if (attempt > 0 || !(problem instanceof ApiError && problem.status === 412)) throw problem;
        }
      }
    });
  /** Opens the share dialog, which is Drive's. */
  const share = (note: Note) =>
    act(async () => setOpen({ kind: "share", item: await api<Item>("GET", `/api/drive/items/${note.id}`) }));
  const copy = (note: Note) =>
    act(async () => {
      const full = await openNote(note.id);
      const made = await createNote({
        title: full.titled ? full.title : "",
        body: full.body,
        color: full.color,
        tags: full.tags,
        folder: full.folder,
      });
      setNotice({ text: t("notes.copied", { name: noteName(full) }), undo: () => trashNote(made.id) });
    });

  /** What a folder is called, with the top named Notes. */
  const placeOf = (id: string) => (top ? placeName(folders, id, top, t("notes.notes")) : t("notes.notes"));

  /** Moves notes or folders, asking first if that shares them. */
  const move = (things: Movable[], into: string) =>
    act(async () => {
      if (!top) return;
      const moved = await moveInto(things, { id: into, name: placeOf(into) });
      if (moved) setNotice(moved);
    });
  const drop = useFolderDrop(folders, top, (things, into) => void move(things, into));

  /** The folder a new folder or note goes in from here. */
  const hereFolder = view?.kind === "folder" ? view.id : top;

  function newNote(kind: "note" | "list", folder: string | null = null) {
    const into = folder && folder !== top ? folderPath(folder) : null;
    // A label or folder page saves the note there, so only the archive,
    // trash, and search go to Notes first.
    if (into) navigate(into);
    else if (view?.kind !== "notes" && view?.kind !== "label" && view?.kind !== "folder") navigate("/notes/");
    setStart({ kind, at: Date.now() });
  }

  // Google Keep's keys, for anywhere on Notes' pages but a note that's
  // open, which has its own.
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKey.current = (event) => {
    const target = event.target;
    if (event.defaultPrevented || typing(target) || document.querySelector("dialog[open]")) return;
    if (target instanceof Element && target.closest("[role=menu], select, .note-composer")) return;
    if (doKey(event)) event.preventDefault();
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => onKey.current(event);
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, []);

  /** Does what a key asks for, and says whether it asked for anything. */
  function doKey(event: KeyboardEvent): boolean {
    const key = notesKey(event);
    if (!key) return false;
    const cards = [...document.querySelectorAll<HTMLElement>(".frame-main .note-card[data-note]")];
    const card = cards.find((each) => each.contains(document.activeElement));
    const note = card && notes?.find((each) => each.id === card.dataset.note);
    /** Gives the focus to the card after this one, or before it, since this
     * one is leaving the page. */
    const handOn = () => {
      const at = card ? cards.indexOf(card) : -1;
      (cards[at + 1] ?? cards[at - 1])?.focus();
    };
    if (typeof key === "object") return !!card && stepFocus(cards, key.arrow);
    switch (key) {
      case "help":
        setOpen({ kind: "shortcuts" });
        return true;
      case "search":
        document.querySelector<HTMLInputElement>(".top-bar .search input")?.select();
        return true;
      case "undo": {
        const undo = notice?.undo;
        if (!undo) return false;
        setNotice(null);
        void undo().then(load, load);
        return true;
      }
      case "newNote":
      case "newList":
        if (!top) return false;
        newNote(key === "newList" ? "list" : "note");
        return true;
      case "next":
      case "previous": {
        // As in Keep, the first press goes to the first note.
        const at = card ? cards.indexOf(card) + (key === "next" ? 1 : -1) : 0;
        const next = cards[at];
        if (!next) return !!card;
        next.focus();
        next.scrollIntoView({ block: "nearest" });
        return true;
      }
    }
    if (!card || !note) return false;
    switch (key) {
      case "pin":
        // The card moves between Pinned and Others, which draws it anew, so
        // the focus follows it there.
        void pin(note).then(() =>
          requestAnimationFrame(() =>
            document.querySelector<HTMLElement>(`.note-card[data-note="${CSS.escape(note.id)}"]`)?.focus(),
          ),
        );
        return true;
      case "archive":
        if (view?.kind !== "search") handOn();
        void archive(note);
        return true;
      case "trash":
        // Only the owner throws a note away, as the menu says.
        if (note.access !== "owner") return false;
        handOn();
        void trash(note);
        return true;
      case "menu": {
        const place = { under: card };
        setMenu({
          label: t("notes.actionsFor", { name: noteName(note) }),
          entries: noteEntries(note, place),
          on: note.id,
          place,
          byKeyboard: true,
        });
        return true;
      }
    }
  }

  function openMenu(event: MouseEvent, holder: Element, on: string, label: string, entries: MenuEntry[]) {
    if (entries.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    setMenu({ label, entries, on, ...menuAt(event, holder) });
  }

  // The menus.

  function newEntries(folder: string | null): MenuEntry[] {
    if (!top) return [];
    return [
      { label: t("notes.newNote"), icon: <NoteIcon />, onSelect: () => newNote("note", folder) },
      { label: t("notes.takeChecklist"), icon: <ChecklistIcon />, onSelect: () => newNote("list", folder) },
      SEPARATOR,
      { label: t("notes.newFolder"), icon: <PlusIcon />, onSelect: () => setOpen({ kind: "newFolder", parent: folder ?? top }) },
    ];
  }

  /** A note's menu. Its colors open at `place`, where the menu was. Notes
   * others shared can't be moved or thrown away, and a viewer can't change
   * the color. */
  function noteEntries(note: Note, place: MenuPlace): MenuEntry[] {
    const own = note.access === "owner";
    const entries: MenuEntry[] = [
      { label: t("notes.open"), onSelect: () => setEditing(note.id) },
      { label: t(note.pinned ? "notes.unpin" : "notes.pin"), onSelect: () => void pin(note) },
      { label: t(note.reminder ? "notes.changeReminder" : "notes.remindMe"), onSelect: () => setReminding({ note, place }) },
      SEPARATOR,
    ];
    if (note.access !== "viewer") entries.push({ label: t("notes.color"), onSelect: () => setColors({ note, place }) });
    entries.push({
      label: t(note.tags.length > 0 ? "notes.changeLabels" : "notes.addLabel"),
      onSelect: () => setOpen({ kind: "labels", note }),
    });
    if (!own) {
      entries.push(
        { label: t("notes.makeCopy"), onSelect: () => void copy(note) },
        { label: t("notes.showInDrive"), onSelect: () => navigate(`/drive/shared?file=${note.id}`) },
        SEPARATOR,
        { label: t(note.archived ? "notes.unarchiveNote" : "notes.archiveNote"), onSelect: () => void archive(note) },
      );
      return entries;
    }
    entries.push(
      { label: t("notes.share"), onSelect: () => void share(note) },
      { label: t("notes.moveToFolder"), onSelect: () => top && setOpen({ kind: "move", things: [movableNote(note, top)] }) },
    );
    if (note.folder && top) {
      entries.push({ label: t("notes.removeFromFolder"), onSelect: () => void move([movableNote(note, top)], top) });
    }
    entries.push(
      { label: t("notes.makeCopy"), onSelect: () => void copy(note) },
      {
        label: t("notes.showInDrive"),
        onSelect: () => navigate(`${note.folder ? `/drive/folder/${note.folder}` : "/drive/place/notes"}?file=${note.id}`),
      },
      SEPARATOR,
      { label: t(note.archived ? "notes.unarchiveNote" : "notes.archiveNote"), onSelect: () => void archive(note) },
      { label: t("notes.toTrash"), onSelect: () => void trash(note) },
    );
    return entries;
  }

  function folderEntries(folder: NoteFolder): MenuEntry[] {
    if (!top) return [];
    return [
      { label: t("notes.open"), onSelect: () => navigate(folderPath(folder.id)) },
      { label: t("notes.newNote"), onSelect: () => newNote("note", folder.id) },
      { label: t("notes.newFolderInside"), onSelect: () => setOpen({ kind: "newFolder", parent: folder.id }) },
      SEPARATOR,
      { label: t("notes.renameFolder"), onSelect: () => setOpen({ kind: "renameFolder", folder }) },
      { label: t("notes.moveFolder"), onSelect: () => setOpen({ kind: "move", things: [movableFolder(folder, top)] }) },
      { label: t("notes.showInDrive"), onSelect: () => navigate(`/drive/folder/${folder.id}`) },
      SEPARATOR,
      { label: t("notes.deleteFolder"), onSelect: () => setOpen({ kind: "deleteFolder", folder }) },
    ];
  }

  function labelEntries(label: string): MenuEntry[] {
    return [
      { label: t("notes.open"), onSelect: () => navigate(labelPath(label)) },
      {
        label: t("notes.newNote"),
        onSelect: () => {
          navigate(labelPath(label));
          setStart({ kind: "note", at: Date.now() });
        },
      },
      SEPARATOR,
      { label: t("notes.renameLabelMenu"), onSelect: () => setOpen({ kind: "renameLabel", label }) },
      { label: t("notes.deleteLabelMenu"), onSelect: () => setOpen({ kind: "deleteLabel", label }) },
      SEPARATOR,
      { label: t("notes.editLabels"), onSelect: () => setEditingLabels(true) },
    ];
  }

  /** Right-clicking empty space on the page. */
  function pageMenu(event: TargetedMouseEvent<HTMLElement>) {
    const target = event.target as Element;
    if (event.defaultPrevented || target.closest("a, button, input, textarea, [contenteditable], .note-composer, dialog")) return;
    if (view?.kind !== "notes" && view?.kind !== "label" && view?.kind !== "folder") return;
    openMenu(event, target, "page", t("notes.pageActions"), newEntries(view.kind === "folder" ? view.id : null));
  }

  const cards = (shown: Note[]) => (
    <div class="note-grid">
      {shown.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          menuOpen={menu?.on === note.id}
          onOpen={() => setEditing(note.id)}
          onPin={() => void pin(note)}
          onColor={(button) => setColors({ note, place: { under: button } })}
          onLabels={() => setOpen({ kind: "labels", note })}
          onMove={() => top && setOpen({ kind: "move", things: [movableNote(note, top)] })}
          onArchive={() => void archive(note)}
          onTrash={() => void trash(note)}
          onToggle={note.access === "viewer" ? undefined : (index) => void toggle(note, index)}
          onShare={() => void share(note)}
          onReminder={(button) => setReminding({ note, place: { under: button } })}
          onMenu={(event) => {
            const card = event.currentTarget as Element;
            const entries = noteEntries(note, menuAt(event, card).place);
            openMenu(event, card, note.id, t("notes.actionsFor", { name: noteName(note) }), entries);
          }}
          onMore={(button) => {
            const place = { under: button };
            setMenu({
              label: t("notes.actionsFor", { name: noteName(note) }),
              entries: noteEntries(note, place),
              on: note.id,
              place,
              byKeyboard: false,
            });
          }}
          onDrag={
            note.access === "owner" ? (dragging) => drop.drag(dragging && top ? movableNote(dragging, top) : null) : undefined
          }
        />
      ))}
    </div>
  );

  let page: ComponentChildren;
  if (!view) {
    page = (
      <main class="page narrow">
        <PageTitle>{t("notFound.title")}</PageTitle>
        <p>{t("notFound.body")}</p>
      </main>
    );
  } else if (view.kind === "trash") {
    page = <TrashPage onNotice={setNotice} />;
  } else {
    const openFolder = view.kind === "folder" ? folders.find((folder) => folder.id === view.id) : undefined;
    const within = view.kind === "folder" ? inside(folders, view.id) : null;
    const title =
      view.kind === "notes"
        ? t("notes.title")
        : view.kind === "reminders"
          ? t("notes.reminders")
          : view.kind === "archive"
            ? t("notes.archive")
            : view.kind === "label"
              ? view.label
              : view.kind === "folder"
                ? (openFolder?.name ?? t("notes.folders"))
                : t("notes.searchTitle", { words: view.q });
    const shown = (notes ?? []).filter((note) => {
      switch (view.kind) {
        case "notes":
          return !note.archived;
        case "reminders":
          return note.reminder !== null;
        case "archive":
          return note.archived;
        case "label":
          return !note.archived && note.tags.some((tag) => tag.toLowerCase() === view.label.toLowerCase());
        case "folder":
          return !note.archived && note.folder !== null && within!.has(note.folder);
        case "search":
          return true;
      }
    });
    // Reminders show soonest first, and pins don't move them.
    if (view.kind === "reminders") shown.sort(byDue);
    const pinned =
      view.kind === "archive" || view.kind === "search" || view.kind === "reminders" ? [] : shown.filter((note) => note.pinned);
    const others = shown.filter((note) => !pinned.includes(note));
    const empty =
      view.kind === "notes"
        ? "notes.emptyAll"
        : view.kind === "reminders"
          ? "notes.emptyReminders"
          : view.kind === "archive"
            ? "notes.emptyArchive"
            : view.kind === "label"
              ? "notes.emptyLabel"
              : view.kind === "folder"
                ? "notes.emptyFolder"
                : "notes.emptySearch";
    page = (
      <main class="page notes-page" onContextMenu={pageMenu}>
        <div class="page-head">
          <PageTitle>{title}</PageTitle>
        </div>
        {(view.kind === "notes" || view.kind === "label" || view.kind === "folder") && (
          <Composer
            label={view.kind === "label" ? view.label : null}
            labels={labels}
            folder={view.kind === "folder" ? view.id : null}
            start={start}
            onStarted={() => setStart(null)}
            onCreated={(note) => {
              setNotes((current) => [note, ...(current ?? [])]);
              void load();
            }}
            onImages={(note, files) => {
              setAdding({ id: note.id, files });
              setEditing(note.id);
            }}
            onRecord={(note, transcribe) => {
              setAdding({ id: note.id, files: [], record: transcribe ? "transcribed" : "memo" });
              setEditing(note.id);
            }}
            onShare={(note) => void share(note)}
          />
        )}
        {error ? (
          <p class="error" role="alert">
            {error}
          </p>
        ) : notes === null ? (
          <p class="loading">{t("shell.loading")}</p>
        ) : shown.length === 0 ? (
          <p class="notes-empty">{t(empty)}</p>
        ) : (
          <>
            {pinned.length > 0 && (
              <>
                <h2 class="notes-section">{t("notes.pinned")}</h2>
                {cards(pinned)}
                {others.length > 0 && <h2 class="notes-section">{t("notes.others")}</h2>}
              </>
            )}
            {cards(others)}
          </>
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
        topName={t("notes.notes")}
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
  } else if (open?.kind === "share") {
    dialog = (
      <ShareDialog
        item={open.item}
        onClose={(changed) => {
          close();
          if (changed) void load();
        }}
      />
    );
  } else if (open?.kind === "labels") {
    const note = open.note;
    dialog = (
      <LabelPicker
        labels={labels}
        chosen={note.tags}
        onChoose={(tags) => void act(() => changeNote(note.id, { tags }).then(replace))}
        onClose={close}
      />
    );
  } else if (open?.kind === "reminder") {
    const note = open.note;
    dialog = (
      <ReminderDialog
        reminder={note.reminder}
        onSave={async (local, repeat) => {
          const { reminder, text } = await applyReminder(note.id, { kind: "set", local, repeat });
          close();
          replace({ ...note, reminder });
          setNotice({ text });
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "newFolder" && top) {
    const parent = open.parent;
    dialog = (
      <NameDialog
        title={t("notes.newFolderTitle", { folder: placeOf(parent) })}
        submit={t("notes.create")}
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
        title={t("notes.renameFolderTitle", { name: folder.name })}
        submit={t("notes.rename")}
        initial={folder.name}
        onSubmit={async (name) => {
          await renameFolder(folder.id, name);
          close();
          setNotice({ text: t("notes.renamedFolder", { name }), undo: () => renameFolder(folder.id, folder.name) });
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "deleteFolder") {
    const folder = open.folder;
    const count = (notes ?? []).filter((note) => note.folder !== null && inside(folders, folder.id).has(note.folder)).length;
    dialog = (
      <ConfirmDialog
        title={t("notes.deleteFolderTitle", { name: folder.name })}
        body={count === 0 ? t("notes.deleteEmptyFolderBody") : t("notes.deleteFolderBody", { count })}
        confirm={t("notes.deleteFolder")}
        onConfirm={async () => {
          await trashFolder(folder.id);
          close();
          if (view?.kind === "folder" && inside(folders, folder.id).has(view.id)) navigate("/notes/");
          setNotice({ text: t("notes.deletedFolder", { name: folder.name }), undo: () => restoreFolder(folder.id) });
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "renameLabel") {
    const label = open.label;
    dialog = (
      <NameDialog
        title={t("notes.renameLabelTitle", { label })}
        submit={t("notes.rename")}
        initial={label}
        onSubmit={async (name) => {
          setLabels((await renameLabel(label, name)).labels);
          close();
          if (view?.kind === "label" && view.label.toLowerCase() === label.toLowerCase()) navigate(labelPath(name));
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "deleteLabel") {
    const label = open.label;
    dialog = (
      <ConfirmDialog
        title={t("notes.deleteLabelTitle", { label })}
        body={t("notes.deleteLabelBody")}
        confirm={t("notes.deleteLabel", { label })}
        onConfirm={async () => {
          setLabels((await removeLabel(label)).labels);
          close();
          if (view?.kind === "label" && view.label.toLowerCase() === label.toLowerCase()) navigate("/notes/");
          void load();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "shortcuts") {
    dialog = <ShortcutsDialog groups={notesShortcuts()} onClose={close} />;
  } else if (open?.kind === "emptyTrash") {
    dialog = (
      <ConfirmDialog
        title={t("notes.emptyTrashTitle")}
        body={t("notes.emptyTrashBody")}
        confirm={t("notes.emptyTrashButton")}
        onConfirm={async () => {
          await emptyTrash();
          close();
          setNotice({ text: t("notes.trashEmptied") });
        }}
        onClose={close}
      />
    );
  }

  return (
    <div class={sidebarOpen ? "frame notes-frame sidebar-open" : "frame notes-frame"}>
      <TopBar
        session={session}
        onSignOut={onSignOut}
        module={t("notes.title")}
        home="/notes/"
        settings="/settings/notes"
        menuOpen={sidebarOpen}
        onMenu={() => setSidebarOpen(!sidebarOpen)}
      >
        <PlaceSearch searched={searchWords} label={t("notes.searchLabel")} base="/notes" />
      </TopBar>
      <nav id="sidebar" class="sidebar" aria-label={t("notes.places")}>
        <ul class="places">
          <Place
            href="/notes/"
            current={view?.kind === "notes"}
            icon={<NoteIcon />}
            row={top ? drop.rowProps(top, menu?.on === top) : { class: rowClass("notes") }}
            onMenu={(event) => openMenu(event, event.currentTarget, top ?? "notes", t("notes.notes"), newEntries(null))}
          >
            {t("notes.notes")}
          </Place>
          <Place href="/notes/reminders" current={view?.kind === "reminders"} icon={<ReminderIcon />}>
            {t("notes.reminders")}
          </Place>
          {labels.map((label) => (
            <Place
              key={label}
              href={labelPath(label)}
              current={view?.kind === "label" && view.label.toLowerCase() === label.toLowerCase()}
              icon={<LabelIcon />}
              row={{ class: rowClass(`label:${label}`) }}
              onMenu={(event) =>
                openMenu(
                  event,
                  event.currentTarget,
                  `label:${label}`,
                  t("notes.actionsFor", { name: label }),
                  labelEntries(label),
                )
              }
            >
              {label}
            </Place>
          ))}
          <li>
            <div class="place-row">
              <button type="button" class="place" onClick={() => setEditingLabels(true)}>
                <EditIcon />
                {t("notes.editLabels")}
              </button>
            </div>
          </li>
          <Place href="/notes/archive" current={view?.kind === "archive"} icon={<ArchiveIcon />}>
            {t("notes.archive")}
          </Place>
          <Place
            href="/notes/trash"
            current={view?.kind === "trash"}
            icon={<TrashIcon />}
            row={{ class: rowClass("trash") }}
            onMenu={(event) =>
              openMenu(event, event.currentTarget, "trash", t("notes.trash"), [
                { label: t("notes.open"), onSelect: () => navigate("/notes/trash") },
                { label: t("notes.emptyTrashButton"), onSelect: () => setOpen({ kind: "emptyTrash" }) },
              ])
            }
          >
            {t("notes.trash")}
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
                openMenu(event, event.currentTarget, "folders", t("notes.folders"), [
                  { label: t("notes.newFolder"), onSelect: () => setOpen({ kind: "newFolder", parent: top }) },
                ])
              }
              onMenu={(event, folder) =>
                openMenu(
                  event,
                  event.currentTarget,
                  folder.id,
                  t("notes.actionsFor", { name: folder.name }),
                  folderEntries(folder),
                )
              }
            />
          )}
        </ul>
        <p class="hint notes-where">{t("notes.inFolder")}</p>
        <SidebarToggle />
      </nav>
      <div class="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <div class="frame-main">{page}</div>
      {editing && (
        <NoteEditor
          key={editing}
          id={editing}
          me={session.user.display_name}
          labels={labels}
          images={adding?.id === editing ? adding.files : undefined}
          record={(adding?.id === editing && adding.record) || false}
          onShare={(note) => {
            setEditing(null);
            void share(note);
            void load();
          }}
          onChanged={replace}
          onTrash={(note) => {
            setEditing(null);
            void trash(note);
          }}
          onMove={(note) => {
            setEditing(null);
            if (top) setOpen({ kind: "move", things: [movableNote(note, top)] });
            void load();
          }}
          onClose={() => {
            setEditing(null);
            setAdding(null);
            void load();
          }}
        />
      )}
      {colors && (
        <ColorMenu
          place={colors.place}
          chosen={colors.note.color}
          onChoose={(color) => {
            const note = colors.note;
            setColors(null);
            void act(() => changeNote(note.id, { color: color ?? "" }).then(replace));
          }}
          onClose={() => setColors(null)}
        />
      )}
      {reminding && (
        <ReminderMenu
          note={reminding.note}
          place={reminding.place}
          onAction={(action) => void remind(reminding.note, action)}
          onPick={() => setOpen({ kind: "reminder", note: reminding.note })}
          onClose={() => setReminding(null)}
        />
      )}
      {menu && (
        <Menu
          label={menu.label}
          entries={menu.entries}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog}
      {editingLabels && (
        <EditLabels
          labels={labels}
          onLabels={setLabels}
          onClose={() => {
            setEditingLabels(false);
            void load();
          }}
        />
      )}
      <div class="notice-area" role="status">
        {notice && <NoticeView notice={notice} onClose={() => setNotice(null)} onUndone={() => void load()} />}
      </div>
    </div>
  );
}

function NoticeView({ notice, onClose, onUndone }: { notice: Notice; onClose: () => void; onUndone: () => void }) {
  // Notices go after a while, as Drive's do.
  useEffect(() => {
    const timer = window.setTimeout(onClose, 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div class="notice">
      <span>{notice.text}</span>
      {notice.undo && (
        <button
          type="button"
          class="link notice-undo"
          onClick={() => {
            const undo = notice.undo!;
            onClose();
            void undo().then(onUndone, onUndone);
          }}
        >
          {t("notes.undo")}
        </button>
      )}
      <button type="button" class="icon-button" aria-label={t("notes.close")} onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

/** Notes in the trash, which is Drive's, to restore or delete for good. */
function TrashPage({ onNotice }: { onNotice: (notice: Notice) => void }) {
  const [notes, setNotes] = useState<TrashedNote[] | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<{ note: TrashedNote } | "all" | null>(null);
  const [menu, setMenu] = useState<{ note: TrashedNote; place: MenuPlace; byKeyboard: boolean } | null>(null);
  const restore = (note: TrashedNote) =>
    void restoreNote(note.id).then(load, (problem) => onNotice({ text: problemText(problem) }));

  function load() {
    listTrash().then(
      (found) => setNotes(found.notes),
      (problem) => setError(problemText(problem)),
    );
  }
  useEffect(load, []);
  useLive("drive.items", load);

  return (
    <main class="page notes-page">
      <div class="page-head">
        <PageTitle>{t("notes.trash")}</PageTitle>
        {notes && notes.length > 0 && (
          <button type="button" class="secondary" onClick={() => setConfirm("all")}>
            {t("notes.emptyTrashButton")}
          </button>
        )}
      </div>
      <p class="hint">{t("notes.trashExplain")}</p>
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : notes === null ? (
        <p class="loading">{t("shell.loading")}</p>
      ) : notes.length === 0 ? (
        <p class="notes-empty">{t("notes.emptyTrash")}</p>
      ) : (
        <div class="note-grid">
          {notes.map((note) => (
            <article
              class={["note-card trashed", note.color && `note-${note.color}`, menu?.note.id === note.id && "menu-open"]
                .filter(Boolean)
                .join(" ")}
              key={note.id}
              onContextMenu={(event) => {
                if ((event.target as Element).closest("button")) return;
                event.preventDefault();
                setMenu({ note, ...menuAt(event, event.currentTarget) });
              }}
            >
              {note.titled && <h3 class="note-title">{note.title}</h3>}
              <NoteBody body={note.body} />
              <div class="note-trash-actions">
                <button type="button" class="link" onClick={() => restore(note)}>
                  {t("notes.restore")}
                </button>
                <button type="button" class="link" onClick={() => setConfirm({ note })}>
                  {t("notes.deleteForever")}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {menu && (
        <Menu
          label={t("notes.actionsFor", { name: noteName(menu.note) })}
          entries={[
            { label: t("notes.restore"), onSelect: () => restore(menu.note) },
            { label: t("notes.deleteForever"), onSelect: () => setConfirm({ note: menu.note }) },
          ]}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={t(confirm === "all" ? "notes.emptyTrashTitle" : "notes.deleteForeverTitle")}
          body={t(confirm === "all" ? "notes.emptyTrashBody" : "notes.deleteForeverBody")}
          confirm={t(confirm === "all" ? "notes.emptyTrashButton" : "notes.deleteForever")}
          onConfirm={async () => {
            if (confirm === "all") await emptyTrash();
            else await deleteForever(confirm.note.id);
            setConfirm(null);
            load();
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </main>
  );
}

/** Makes, renames, and deletes labels. */
function EditLabels({
  labels,
  onLabels,
  onClose,
}: {
  labels: readonly string[];
  onLabels: (labels: string[]) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  async function run(change: () => Promise<{ labels: string[] }>) {
    setError("");
    try {
      onLabels((await change()).labels);
    } catch (problem) {
      setError(problemText(problem));
    }
  }

  return (
    <Dialog title={t("notes.labelsTitle")} class="edit-labels" onClose={onClose}>
      <form
        class="label-new"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void run(() => addLabel(name)).then(() => setName(""));
        }}
      >
        <input
          aria-label={t("notes.newLabel")}
          placeholder={t("notes.newLabel")}
          maxLength={50}
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
        <button type="submit" class="secondary">
          {t("notes.createLabel")}
        </button>
      </form>
      <ul class="label-list">
        {labels.map((label) => (
          <LabelRow
            key={label}
            label={label}
            onRename={(to) => void run(() => renameLabel(label, to))}
            onDelete={() => setDeleting(label)}
          />
        ))}
      </ul>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="dialog-buttons">
        <button type="button" onClick={onClose}>
          {t("notes.done")}
        </button>
      </div>
      {deleting && (
        <ConfirmDialog
          title={t("notes.deleteLabelTitle", { label: deleting })}
          body={t("notes.deleteLabelBody")}
          confirm={t("notes.deleteLabel", { label: deleting })}
          onConfirm={async () => {
            onLabels((await removeLabel(deleting)).labels);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </Dialog>
  );
}

function LabelRow({ label, onRename, onDelete }: { label: string; onRename: (to: string) => void; onDelete: () => void }) {
  const [name, setName] = useState(label);
  const rename = () => {
    const to = name.trim();
    if (to && to !== label) onRename(to);
    else setName(label);
  };
  return (
    <li class="label-row">
      <LabelIcon />
      <input
        aria-label={t("notes.renameLabel", { label })}
        maxLength={50}
        value={name}
        onInput={(event) => setName(event.currentTarget.value)}
        onBlur={rename}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            rename();
          }
        }}
      />
      <button
        type="button"
        class="icon-button"
        title={t("notes.deleteLabel", { label })}
        aria-label={t("notes.deleteLabel", { label })}
        onClick={onDelete}
      >
        <TrashIcon />
      </button>
    </li>
  );
}
