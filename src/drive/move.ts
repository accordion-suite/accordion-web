// Moving items by dragging them onto a folder, in the list or the sidebar.
// A drag's data can't be read until it's dropped, so while it's over a
// folder, the folder checks what's being dragged here instead. The drag
// carries no files, so the upload drop zone leaves it alone.
//
// Browsers show a stop sign wherever a drag can't be dropped, which is
// almost everywhere, and a picture of the link being dragged. While items
// are dragged, the page takes the drag everywhere, so the pointer stays a
// move pointer, and dropping outside a folder does nothing. A small card
// with the items' name follows the pointer, as in Google Drive.

import { api } from "../api.ts";
import { t } from "../i18n.ts";
import type { Item } from "./item.ts";
import type { Notice } from "./layout.tsx";
import { type Person, askToMove, consentFor, everyone, movedNotice, moveWithConsent } from "./move-check.tsx";
import { announceChange } from "./store.ts";

/** Marks a drag as Accordion's own, for other apps it's dropped on. */
const DRAG_TYPE = "application/x-accordion-items";

let dragging: readonly Item[] | null = null;

/** "Photo.jpg" for one item, or "3 items" for more. */
export function naming(
  items: readonly Item[],
  one: Parameters<typeof t>[0],
  many: Parameters<typeof t>[0],
  to = "",
): string {
  return items.length === 1
    ? t(one, { name: items[0]!.name, folder: to })
    : t(many, { count: items.length, folder: to });
}

/** Starts dragging `items`. */
export function startDrag(event: DragEvent, items: readonly Item[]): void {
  dragging = items;
  const data = event.dataTransfer!;
  data.effectAllowed = "move";
  data.setData(DRAG_TYPE, items.map((item) => item.id).join(","));
  holdDrag(event, items.length === 1 ? items[0]!.name : t("drive.dragging", { count: items.length }));
}

export function endDrag(): void {
  dragging = null;
  releaseDrag();
}

/** Whether a drag of Accordion's own is under way, which the page takes. */
let holding = false;

/** Starts a drag that moves something, which Notes uses too. A small card
 * with `name` follows the pointer, in place of the browser's picture of
 * what's dragged. The page takes the drag everywhere, so the pointer stays
 * a move pointer, and a drop outside a folder does nothing. */
export function holdDrag(event: DragEvent, name: string): void {
  // The card has to be on the page when the browser takes its picture, so
  // it's placed out of sight, then removed.
  const card = document.createElement("div");
  card.className = "drag-card";
  card.textContent = name;
  document.body.append(card);
  event.dataTransfer!.setDragImage(card, -12, -12);
  requestAnimationFrame(() => card.remove());

  holding = true;
  document.addEventListener("dragover", anywhere);
  document.addEventListener("drop", anywhere);
}

/** Ends a drag that `holdDrag` started. */
export function releaseDrag(): void {
  holding = false;
  document.removeEventListener("dragover", anywhere);
  document.removeEventListener("drop", anywhere);
}

/** Takes the drag outside the folders, which then does nothing. */
function anywhere(event: DragEvent): void {
  if (!holding || event.defaultPrevented) return;
  event.preventDefault();
  if (event.type === "dragover") event.dataTransfer!.dropEffect = "move";
}

/** Whether `folder` takes what's being dragged: not the folder itself, and
 * not when everything is in it already. */
function takes(folder: { id: string }): boolean {
  return (
    dragging !== null &&
    dragging.every((item) => item.id !== folder.id) &&
    dragging.some((item) => item.parent !== folder.id)
  );
}

/** What makes `folder` take a drag. `onOver` says which folder the drag is
 * over, or `null` when it leaves, for the page to show. */
export function dropProps(
  folder: { id: string; name: string },
  onOver: (id: string | null) => void,
  notify: (notice: Notice | null) => void,
) {
  return {
    onDragOver(event: DragEvent) {
      if (!takes(folder)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "move";
      onOver(folder.id);
    },
    onDragLeave(event: DragEvent) {
      // Moving onto something inside the folder's row isn't leaving it.
      const into = event.relatedTarget as Node | null;
      if (!(event.currentTarget as Node).contains(into)) onOver(null);
    },
    onDrop(event: DragEvent) {
      if (!takes(folder)) return;
      event.preventDefault();
      onOver(null);
      const items = dragging!;
      // The move can take the dragged row away, and then some browsers
      // never say the drag ended.
      endDrag();
      void moveInto(items, folder, notify);
    },
  };
}

async function moveInto(
  all: readonly Item[],
  folder: { id: string; name: string },
  notify: (notice: Notice | null) => void,
): Promise<void> {
  // Shortcuts move on their own, within the reader's My Drive.
  const links = all.filter((item) => item.shortcut);
  if (links.length > 0) {
    await moveShortcuts(links, all.length, folder, notify);
    return;
  }
  const items = all;
  const moving = items.filter((item) => item.parent !== folder.id);
  const moved: Item[] = [];
  const lost: Person[][] = [];
  try {
    // Moving where more people can open them asks first.
    const consent = await askToMove(moving, folder);
    if (!consent) return;
    for (const item of moving) {
      const gone = await moveWithConsent(item, { parent: folder.id }, consent, folder.name);
      if (!gone) break;
      moved.push(item);
      lost.push(gone);
    }
    if (moved.length === 0) return;
    const leftOut = everyone(lost);
    notify({
      ...movedNotice(naming(moved, "drive.movedOne", "drive.movedMany", folder.name), leftOut, moved.length),
      async undo() {
        // Each goes back, which gives back what the move took away.
        const back = consentFor(leftOut);
        for (const item of moved) {
          await moveWithConsent(item, { parent: item.parent! }, back, t("move.cameFrom"));
        }
      },
      async redo() {
        for (const item of moved) await moveWithConsent(item, { parent: folder.id }, consent, folder.name);
      },
    });
  } catch (failure) {
    // Such as a folder dropped into one of its own folders.
    notify({ message: failure instanceof Error ? failure.message : t("error.problem"), problem: true });
  }
  announceChange();
}

/** Moves the reader's shortcuts into `folder`, which has to be one of
 * their folders in My Drive. Dragged with other items, nothing moves. */
async function moveShortcuts(
  links: readonly Item[],
  dragged: number,
  folder: { id: string; name: string },
  notify: (notice: Notice | null) => void,
): Promise<void> {
  if (links.length < dragged) {
    notify({ message: t("shortcut.moveApart"), problem: true });
    return;
  }
  const moving = links.filter((link) => link.parent !== folder.id);
  const to = (id: (link: Item) => string) => async () => {
    for (const link of moving) await api("PATCH", `/api/drive/shortcuts/${link.shortcut!.id}`, { folder: id(link) });
  };
  try {
    await to(() => folder.id)();
    notify({
      message: naming(moving, "drive.movedOne", "drive.movedMany", folder.name),
      undo: to((link) => link.parent!),
      redo: to(() => folder.id),
    });
  } catch (failure) {
    notify({ message: failure instanceof Error ? failure.message : t("error.problem"), problem: true });
  }
  announceChange();
}
