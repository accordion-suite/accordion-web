// Folders inside an app's place, such as Notes' or Docs' (decision 32). A
// folder is a Drive folder in the place, so making, renaming, moving, and
// deleting go through Drive's API: a move into a folder that's shared asks
// first, as it does in Drive, and undoing a move out of one doesn't ask
// again. Notes and Docs share the folder picker, the sidebar's tree, and
// dragging onto it.

import type { ComponentChildren, HTMLAttributes, TargetedMouseEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { ApiError, api } from "../api.ts";
import {
  type Consent,
  type Person,
  askToMove,
  consentFor,
  everyone,
  movedNotice,
  moveWithConsent,
} from "../drive/move-check.tsx";
import { ItemIcon, PlusIcon } from "../drive/icons.tsx";
import { holdDrag, releaseDrag } from "../drive/move.ts";
import { freeName } from "../drive/names.ts";
import { t } from "../i18n.ts";
import { Dialog, problemText } from "./dialog.tsx";
import type { PlaceFolder } from "./place-folder.ts";
import { followLink } from "./router.ts";

export type { PlaceFolder } from "./place-folder.ts";

/** Something to move, such as a note, a document, or a folder, with the
 * folder it's in now. */
export interface Movable {
  id: string;
  /** What the reader calls it, such as a note's title. */
  name: string;
  parent: string;
  /** What moves with it, such as a note's pictures beside it, so they stay
   * side by side (decision 31). */
  along?: Movable[];
}

/** What a move says, with how to undo it. */
export interface Moved {
  text: string;
  undo?: () => Promise<unknown>;
}

/** A folder as something to move. A folder at the top is in `top`. */
export function movableFolder(folder: PlaceFolder, top: string): Movable {
  return { id: folder.id, name: folder.name, parent: folder.parent ?? top };
}

/** What a folder is called, with the top named as the place is, such as
 * Notes. */
export function placeName(folders: readonly PlaceFolder[], id: string, top: string, topName: string): string {
  return id === top ? topName : (folders.find((folder) => folder.id === id)?.name ?? topName);
}

/** Makes a folder in `parent`. */
export function makeFolder(parent: string, name: string): Promise<{ id: string; name: string }> {
  return api("POST", `/api/drive/items/${parent}/children`, { name });
}

export function renameFolder(id: string, name: string): Promise<unknown> {
  return api("PATCH", `/api/drive/items/${id}`, { name });
}

/** Moves a folder to Drive's trash, with what's in it. */
export function trashFolder(id: string): Promise<unknown> {
  return api("DELETE", `/api/drive/items/${id}`);
}

export function restoreFolder(id: string): Promise<unknown> {
  return api("POST", `/api/drive/items/${id}/restore`);
}

/** Moves `things` into `folder`, asking first if that lets anyone new open
 * them. Returns what to say, or null if the reader canceled. */
export async function moveInto(things: readonly Movable[], folder: { id: string; name: string }): Promise<Moved | null> {
  const moving = things.filter((thing) => thing.parent !== folder.id && thing.id !== folder.id);
  if (moving.length === 0) return null;
  const consent = await askToMove(moving, folder);
  if (!consent) return null;
  const done: Movable[] = [];
  const lost: Person[][] = [];
  for (const thing of moving) {
    const gone = await moveOne(thing, folder.id, consent, folder.name);
    if (gone === null) break;
    done.push(thing);
    lost.push(gone);
    // What goes along follows. One that won't move stays where it is.
    for (const along of thing.along ?? []) {
      try {
        await moveOne(along, folder.id, consent, folder.name);
      } catch {
        // Left where it was.
      }
    }
  }
  if (done.length === 0) return null;
  const who = everyone(lost);
  const moved =
    done.length === 1
      ? t("folders.movedOne", { name: done[0]!.name, folder: folder.name })
      : t("folders.movedMany", { count: done.length, folder: folder.name });
  return {
    text: movedNotice(moved, who, done.length).message,
    async undo() {
      // Each goes back where it was, which gives back what the move took.
      const back = consentFor(who);
      for (const thing of done) {
        await moveOne(thing, thing.parent, back, t("move.cameFrom"));
        for (const along of thing.along ?? []) await moveOne(along, along.parent, back, t("move.cameFrom")).catch(() => null);
      }
    },
  };
}

/** Moves one thing. One whose name the folder has already gets a number,
 * as a new note or document does. */
async function moveOne(thing: Movable, parent: string, consent: Consent, folderName: string): Promise<Person[] | null> {
  try {
    return await moveWithConsent(thing, { parent }, consent, folderName);
  } catch (problem) {
    if (!(problem instanceof ApiError) || problem.status !== 409 || problem.code !== null) throw problem;
    const [item, there] = await Promise.all([
      api<{ name: string }>("GET", `/api/drive/items/${thing.id}`),
      api<{ name: string }[]>("GET", `/api/drive/items/${parent}/children`),
    ]);
    const taken = new Set(there.map((child) => child.name));
    if (!taken.has(item.name)) throw problem;
    return moveWithConsent(thing, { parent, name: freeName(item.name, taken) }, consent, folderName);
  }
}

/** `id` and the folders inside it, however deep. */
export function inside(folders: readonly PlaceFolder[], id: string): Set<string> {
  const within = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parent !== null && within.has(folder.parent) && !within.has(folder.id)) {
        within.add(folder.id);
        grew = true;
      }
    }
  }
  return within;
}

/** The folders in the order the sidebar shows them: each folder's folders
 * right after it, by name, with how deep each is. */
export function treeOrder(folders: readonly PlaceFolder[]): { folder: PlaceFolder; depth: number }[] {
  const collator = new Intl.Collator(undefined, { numeric: true });
  const ordered: { folder: PlaceFolder; depth: number }[] = [];
  const add = (parent: string | null, depth: number) => {
    const here = folders.filter((folder) => folder.parent === parent).sort((a, b) => collator.compare(a.name, b.name));
    for (const folder of here) {
      ordered.push({ folder, depth });
      add(folder.id, depth + 1);
    }
  };
  add(null, 0);
  return ordered;
}

/** Dragging things and folders onto folders in the sidebar. `onMove` moves
 * what was dropped into the folder. */
export function useFolderDrop(
  folders: readonly PlaceFolder[],
  top: string | null,
  onMove: (things: Movable[], into: string) => void,
) {
  const [dropOn, setDropOn] = useState<string | null>(null);
  const dragged = useRef<{ thing: Movable; folder: boolean } | null>(null);

  /** Whether what's dragged can go into `folder`: not where it is, and a
   * folder not inside itself. */
  function takes(folder: string): boolean {
    const held = dragged.current;
    if (!held || !top) return false;
    return held.thing.parent !== folder && !(held.folder && inside(folders, held.thing.id).has(folder));
  }

  return {
    /** Starts or ends a drag. A folder can't go inside itself. */
    drag(thing: Movable | null, folder = false) {
      dragged.current = thing && { thing, folder };
      if (thing) return;
      releaseDrag();
      setDropOn(null);
    },
    /** A sidebar row's class, and what it does when something's dropped on
     * it. `menuOpen` marks the row whose menu is open. */
    rowProps(folder: string, menuOpen: boolean): HTMLAttributes<HTMLDivElement> {
      return {
        class: dropOn === folder ? "place-row drop-target" : menuOpen ? "place-row menu-open" : "place-row",
        onDragOver: (event: DragEvent) => {
          if (!takes(folder)) return;
          event.preventDefault();
          event.dataTransfer!.dropEffect = "move";
          if (dropOn !== folder) setDropOn(folder);
        },
        onDragLeave: (event: DragEvent) => {
          const into = event.relatedTarget as Node | null;
          if (!into || !(event.currentTarget as Element).contains(into)) setDropOn((on) => (on === folder ? null : on));
        },
        onDrop: (event: DragEvent) => {
          event.preventDefault();
          setDropOn(null);
          const held = dragged.current;
          const taken = takes(folder);
          dragged.current = null;
          if (!held || !taken) return;
          onMove([held.thing], folder);
        },
      };
    },
  };
}

export type FolderDrop = ReturnType<typeof useFolderDrop>;

/** A row in an app's sidebar, such as Notes' Archive. */
export function Place({
  href,
  current,
  icon,
  row = { class: "place-row" },
  onMenu,
  children,
}: {
  href: string;
  current: boolean;
  icon: ComponentChildren;
  /** The row's class, and what it does when something's dropped on it. */
  row?: HTMLAttributes<HTMLDivElement>;
  onMenu?: (event: TargetedMouseEvent<HTMLElement>) => void;
  children: ComponentChildren;
}) {
  return (
    <li>
      <div {...row} onContextMenu={onMenu}>
        <a class="place" href={href} onClick={followLink} aria-current={current ? "page" : undefined}>
          {icon}
          <span class="place-name">{children}</span>
        </a>
      </div>
    </li>
  );
}

/** The Folders heading and tree at the end of an app's sidebar. */
export function FolderTree({
  folders,
  top,
  current,
  path,
  drop,
  menuOn,
  onNew,
  onHeadingMenu,
  onMenu,
}: {
  folders: readonly PlaceFolder[];
  top: string;
  /** The folder whose page is open. */
  current: string | null;
  /** A folder's page. */
  path: (id: string) => string;
  drop: FolderDrop;
  /** The folder whose menu is open. */
  menuOn: string | null;
  /** The heading's New folder button. */
  onNew: () => void;
  onHeadingMenu: (event: TargetedMouseEvent<HTMLElement>) => void;
  onMenu: (event: TargetedMouseEvent<HTMLElement>, folder: PlaceFolder) => void;
}) {
  return (
    <li>
      <div class="places-heading folders-heading" onContextMenu={onHeadingMenu}>
        <span id="place-folders">{t("folders.folders")}</span>
        <button
          type="button"
          class="icon-button"
          title={t("folders.newFolder")}
          aria-label={t("folders.newFolder")}
          onClick={onNew}
        >
          <PlusIcon />
        </button>
      </div>
      {folders.length > 0 && (
        <ul class="tree" aria-labelledby="place-folders">
          {treeOrder(folders).map(({ folder, depth }) => (
            <li key={folder.id}>
              <div {...drop.rowProps(folder.id, menuOn === folder.id)} onContextMenu={(event) => onMenu(event, folder)}>
                <a
                  class="place"
                  style={{ paddingLeft: `${36 + depth * 20}px`, gap: "16px" }}
                  href={path(folder.id)}
                  onClick={followLink}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer!.effectAllowed = "move";
                    holdDrag(event, folder.name);
                    drop.drag(movableFolder(folder, top), true);
                  }}
                  onDragEnd={() => drop.drag(null)}
                  aria-current={current === folder.id ? "page" : undefined}
                >
                  <ItemIcon item={{ kind: "folder", name: folder.name }} />
                  <span class="place-name">{folder.name}</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Chooses a folder in an app's place to move things or a folder into. A
 * folder can't go inside itself, so those aren't offered. */
export function FolderPicker({
  things,
  folders,
  top,
  topName,
  onMoved,
  onNewFolder,
  onClose,
}: {
  things: readonly Movable[];
  folders: readonly PlaceFolder[];
  top: string;
  /** What the top of the place is called, such as Notes. */
  topName: string;
  onMoved: (moved: Moved) => void;
  /** Makes a folder named `name` in `parent`, and returns it once the
   * list of folders has it. */
  onNewFolder: (parent: string, name: string) => Promise<string>;
  onClose: () => void;
}) {
  const now = things.length === 1 ? things[0]!.parent : null;
  const [chosen, setChosen] = useState(now ?? top);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The name of a folder being made in the chosen one. */
  const [naming, setNaming] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const isNaming = naming !== null;
  useEffect(() => {
    if (isNaming) nameBox.current?.focus();
  }, [isNaming]);
  const barred = new Set<string>();
  for (const thing of things)
    if (folders.some((folder) => folder.id === thing.id)) for (const id of inside(folders, thing.id)) barred.add(id);
  const rows = treeOrder(folders).filter(({ folder }) => !barred.has(folder.id));
  const title =
    things.length === 1
      ? t("folders.moveTitleOne", { name: things[0]!.name })
      : t("folders.moveTitleMany", { count: things.length });
  const nameOf = (id: string) => placeName(folders, id, top, topName);

  async function move() {
    setBusy(true);
    setError("");
    try {
      const moved = await moveInto(things, { id: chosen, name: nameOf(chosen) });
      if (moved) onMoved(moved);
      else setBusy(false);
    } catch (problem) {
      setError(problemText(problem));
      setBusy(false);
    }
  }

  async function make() {
    const name = naming?.trim();
    if (!name) return;
    setBusy(true);
    setError("");
    try {
      setChosen(await onNewFolder(chosen, name));
      setNaming(null);
    } catch (problem) {
      setError(problemText(problem));
    }
    setBusy(false);
  }

  const row = (id: string, name: string, depth: number) => (
    <label class="choice folder-choice" key={id} style={{ paddingLeft: `${depth * 20}px` }}>
      <input type="radio" name="place-folder" checked={chosen === id} onChange={() => setChosen(id)} />
      <ItemIcon item={{ kind: "folder", name }} />
      <span>
        {name}
        {id === now && <span class="hint"> {t("folders.here")}</span>}
      </span>
    </label>
  );

  return (
    <Dialog title={title} class="folder-picker" onClose={onClose}>
      <fieldset class="choices">
        <legend class="visually-hidden">{t("folders.folders")}</legend>
        {row(top, topName, 0)}
        {rows.map(({ folder, depth }) => row(folder.id, folder.name, depth + 1))}
      </fieldset>
      {naming === null ? (
        <button type="button" class="link folder-new" disabled={busy} onClick={() => setNaming("")}>
          {t("folders.newFolderIn", { folder: nameOf(chosen) })}
        </button>
      ) : (
        <form
          class="label-new"
          onSubmit={(event) => {
            event.preventDefault();
            void make();
          }}
        >
          <input
            aria-label={t("folders.newFolderIn", { folder: nameOf(chosen) })}
            placeholder={t("folders.folderName")}
            ref={nameBox}
            maxLength={255}
            value={naming}
            onInput={(event) => setNaming(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setNaming(null);
              }
            }}
          />
          <button type="submit" class="secondary" disabled={busy}>
            {t("folders.create")}
          </button>
        </form>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="dialog-buttons">
        <button type="button" disabled={busy || chosen === now} onClick={() => void move()}>
          {t("folders.moveHere")}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}
