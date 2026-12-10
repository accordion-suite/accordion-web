// A list of files and folders, as rows or as a grid. What can be done to
// them (item-actions.tsx) is in each item's ⋮ menu and its right-click menu,
// in the bar that shows what's selected, and on keys, or by dragging onto a
// folder.
//
// As in Google Drive, a click selects an item and a double-click opens it,
// with Ctrl, Cmd, and Shift for more than one, and a box drawn across empty
// space (selection.ts). On a touch screen, a tap opens, and a long press
// starts selecting. Files open in the viewer, over the list, with the list's
// other files a step away. Downloading is in the menus and the viewer, never
// a side effect of opening.
//
// Every page with items uses this, so they all work the same. A list that
// reaches across folders, such as search results, says where each item is.
// In the trash, an item can only be opened, restored, or deleted for good.

import type { ComponentChildren, TargetedMouseEvent } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { formatDate, formatSize, t } from "../i18n.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { PageThumbnail } from "../shell/page-thumbnail.tsx";
import { followLink, navigate, useQuery } from "../shell/router.ts";
import { clip, clippable, clipText, useClipped } from "./clipboard.ts";
import { languageOfName } from "./highlight.ts";
import { Highlighted } from "./highlight-view.tsx";
import { HoverCard } from "./hover-card.tsx";
import {
  OPENED_HERE,
  download,
  filePath,
  folderPath,
  located,
  locationPath,
  useItemActions,
} from "./item-actions.tsx";
import {
  CloseIcon,
  DownloadIcon,
  GridIcon,
  InfoIcon,
  ItemIcon,
  ListIcon,
  MoreIcon,
  MoveIcon,
  PeopleIcon,
  RenameIcon,
  RestoreIcon,
  SortIcon,
  ShortcutBadge,
  StarIcon,
  TrashIcon,
} from "./icons.tsx";
import {
  type Found,
  type Hit,
  type Item,
  type Shared,
  type SharedOut,
  canChange,
  canEdit,
  thumbnailAddress,
} from "./item.ts";
import { placeName } from "./places.ts";
import { typing, useDrive } from "./layout.tsx";
import { changeable, isLost, isShortcut } from "./shortcuts.ts";
import { useDriveSettings } from "./preferences.ts";
import { dropProps, endDrag, naming, startDrag } from "./move.ts";
import { nextSort, type SortKey, sortItems } from "./sort.ts";
import { clearFilters, FilterBar, useFilters, usePeople, usePersonIndex } from "./filter-bar.tsx";
import { matches } from "./filters.ts";
import { neighbor, range, useSelectionBand } from "./selection.ts";
import {
  announceChange,
  focusNextList,
  onListFocus,
  type SortScope,
  takeListFocus,
  useDetailsOpen,
  useSort,
  useViewMode,
} from "./store.ts";
import { Viewer } from "./viewer.tsx";

/** The people and groups an item is shared with, by name. */
function sharedWithNames(item: SharedOut): string[] {
  return [
    ...item.shared_with.map((share) => share.display_name),
    ...(item.shared_with_groups ?? []).map((share) => share.name),
  ];
}

/** Who an item is shared with, as short as fits a column: the first
 * person's or group's name, and how many more. */
function sharedWithText(item: SharedOut): string {
  const [first, ...more] = sharedWithNames(item);
  const people = !first
    ? ""
    : more.length === 0
      ? first
      : t("sharedByMe.withMore", { name: first, count: more.length });
  if (item.links === 0) return people;
  const links = t("sharedByMe.links", { count: item.links });
  return people ? t("sharedByMe.withLinks", { people, links }) : links;
}

/** Everyone an item is shared with, and its links, for the tooltip. */
function sharedWithTitle(item: SharedOut): string {
  const names = sharedWithNames(item);
  if (item.links > 0) names.push(t("sharedByMe.links", { count: item.links }));
  return names.join(", ");
}


const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

/** How long a pause in typing a name starts a new one. */
const TYPE_AHEAD_MS = 1000;

/** Compares the start of a name with what's typed, ignoring case and
 * accents, so "e" finds "Église". */
const nameStart = new Intl.Collator(undefined, { sensitivity: "base" });
type Arrow = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

/** Whether a key, rather than the pointer, pressed a button. A click from
 * Enter or Space counts no presses. */
function keyed(event: MouseEvent): boolean {
  return event.detail === 0;
}

/** What the trash page does with items in the trash, which asks first
 * before deleting for good. */
export interface TrashActions {
  restore(items: Item[]): void;
  remove(items: Item[]): void;
}

/** An open menu. `owner` names the button that opened it, if one did. */
interface OpenMenu {
  label: string;
  entries: MenuEntry[];
  place: MenuPlace;
  byKeyboard: boolean;
  owner?: string;
}

export function ItemList({
  items: all,
  label,
  location: showLocation = false,
  owners = false,
  shares = false,
  empty,
  sortScope,
  toolbar,
  trash,
  filesTitle,
  summary,
}: {
  items: readonly (Item | Found)[];
  /** Names the list for screen readers, such as the folder's name. */
  label: string;
  /** Whether to show where each item is. */
  location?: boolean;
  /** Whether that's who owns each item instead, for Shared with me. */
  owners?: boolean;
  /** Whether to show who each item is shared with and when, for Shared by
   * me, in place of when it changed. */
  shares?: boolean;
  /** What to say when there are no items at all. */
  empty?: string;
  /** Which sort to remember, when the page isn't a folder or a search,
   * such as the storage page, which starts largest first. */
  sortScope?: SortScope;
  /** Filters in place of the list's own, for the search page, whose server
   * applies them all, so the list shows every item it's given. */
  toolbar?: ComponentChildren;
  /** For the trash: what restoring and deleting for good do. The list shows
   * when each item was deleted, in place of when it changed. */
  trash?: TrashActions;
  /** The grid's heading over the files, if not "Files", such as "Recent
   * files" on Home, which only lists files. */
  filesTitle?: string;
  /** Something between the filters and the items, such as the storage
   * page's summary. */
  summary?: ComponentChildren;
}) {
  const settings = useDriveSettings();
  const thumbnails = settings?.thumbnails ?? true;
  const clickAction = settings?.click ?? "select";
  const drive = useDrive();
  const filters = useFilters();
  const people = usePeople();
  const person = usePersonIndex(filters.people, people);
  // The same list until the items or the filters change, since effects
  // below run when it does.
  const items = useMemo(
    () =>
      toolbar
        ? all
        : all.filter((item) => matches(item, filters, new Date(), trash ? "deleted" : "modified", person)),
    [all, filters.type, filters.people, filters.modified, filters.source, person],
  );
  const [mode] = useViewMode();
  const [sort, setSort] = useSort(sortScope ?? (trash ? "trash" : showLocation ? "found" : "folder"));
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** Where a Shift range starts: the item last chosen on its own. */
  const anchor = useRef<string | null>(null);
  /** What the last press was, since a tap on a touch screen opens. */
  const pointer = useRef("mouse");
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [, setDetailsOpen] = useDetailsOpen();
  const actions = useItemActions({
    notify: drive.notify,
    docs: drive.modules.includes("docs"),
    details: (item) => {
      setSelected(new Set([item.id]));
      setDetailsOpen(true);
    },
  });
  const open = actions.busy;
  const showing = useQuery("file");
  // The shortcuts need what's shown now, so the list sets them each time.
  const shortcuts = useRef<((event: KeyboardEvent) => void) | null>(null);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => shortcuts.current?.(event);
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);

  // Ctrl+X and Ctrl+C cut or copy what's chosen, through the browser's own
  // clipboard events, so the names go on the system clipboard too. Copying
  // text selected on the page still copies the text.
  const clipboardKeys = useRef<(event: ClipboardEvent) => void>(() => undefined);
  clipboardKeys.current = (event) => {
    if (event.defaultPrevented || open || menu || shownFile || trash || typing(event.target)) return;
    if (event.target instanceof Element && event.target.closest("dialog")) return;
    if (!(window.getSelection()?.isCollapsed ?? true)) return;
    const focused = (document.activeElement as Element | null)?.closest<HTMLElement>("[data-id]");
    const focusedItem = focused && items.find((item) => item.id === focused.dataset["id"]);
    const chosen = chosenItems.length > 0 ? chosenItems : focusedItem ? [focusedItem] : [];
    if (chosen.length === 0) return;
    event.preventDefault();
    const mode = event.type === "cut" ? "cut" : "copy";
    const clipping = clippable(mode, chosen);
    if (typeof clipping === "string") {
      drive.notify({ message: clipping, problem: true });
      return;
    }
    const text = clipText(clipping);
    event.clipboardData?.setData("text/plain", text);
    clip(mode, clipping, event.clipboardData ? text : null, chosen, drive.notify);
  };
  useEffect(() => {
    const keys = (event: ClipboardEvent) => clipboardKeys.current(event);
    document.addEventListener("copy", keys);
    document.addEventListener("cut", keys);
    return () => {
      document.removeEventListener("copy", keys);
      document.removeEventListener("cut", keys);
    };
  }, []);
  const clipped = useClipped();
  const cut = new Set(clipped?.mode === "cut" ? clipped.items.map((item) => item.id) : []);

  // After a folder opens from the keyboard, its first item is selected and
  // focused, so the arrow keys and Enter carry on in it.
  const arrived = useRef(() => undefined as void);
  arrived.current = () => {
    // A list still loading, or an empty folder, leaves the ask for the
    // next.
    const first = order[0];
    if (!first || !takeListFocus()) return;
    focusItem(first);
    anchor.current = first;
    setSelected(new Set([first]));
  };
  useEffect(() => arrived.current(), [items]);
  useEffect(() => onListFocus(() => arrived.current()), []);

  // Drops what's no longer here, such as a file moved elsewhere.
  useEffect(() => {
    const here = new Set(items.map((item) => item.id));
    setSelected((before) => new Set([...before].filter((id) => here.has(id))));
  }, [items]);

  const chosenItems = items.filter((item) => selected.has(item.id));
  const chosenEditable = chosenItems.every(changeable);
  const chosenLost = chosenItems.some(isLost);

  // The details panel shows what's selected, as it is after each reload.
  useEffect(() => drive.select(chosenItems), [items, selected]);
  useEffect(() => () => drive.select([]), []);
  // The grid and the viewer's Previous and Next follow the list's sort too.
  const ordered = sortItems(items, sort);
  const files = ordered.filter((item) => item.kind === "file");
  const folders = ordered.filter((item) => item.kind === "folder");
  // The viewer steps through the files it can show, which leaves out
  // shortcuts to files the reader can't open anymore.
  const shown = files.filter((item) => !isLost(item));
  const shownFile = shown.find((file) => file.id === showing);

  /** Opens a file in the viewer, or goes to a folder. From the keyboard,
   * the folder's first item takes the focus. */
  function openItem(item: Item, byKeyboard = false) {
    // A shortcut the reader can't follow anymore asks for access.
    if (isLost(item)) navigate(itemHref(item));
    // A folder in the trash has no page, as in Google Drive.
    else if (item.kind === "folder" && trash) drive.notify({ message: t("trash.folderClosed", { name: item.name }) });
    else if (item.kind === "folder") {
      if (byKeyboard) focusNextList();
      navigate(folderPath(item));
    }
    else navigate(filePath(item), { state: OPENED_HERE });
  }

  /** What a click does when it doesn't select: download a file, if the
   * reader chose that, or open the item. */
  function activate(item: Item) {
    if (clickAction === "download" && item.kind === "file" && !isLost(item)) download([item]);
    else openItem(item);
  }

  function closeFile() {
    if ((history.state as typeof OPENED_HERE | null)?.viewer) {
      history.back();
    } else {
      // Opened from a link or a reload, so there's nothing to go back to.
      const query = new URLSearchParams(location.search);
      query.delete("file");
      const rest = query.toString();
      navigate(rest ? `${location.pathname}?${rest}` : location.pathname, { replace: true });
    }
  }

  /** What an action on `item` applies to: everything selected, if it's
   * among them, or else just the item. */
  function targets(item: Item): Item[] {
    return selected.has(item.id) && chosenItems.length > 1 ? chosenItems : [item];
  }

  function itemMenu(item: Item, place: MenuPlace, byKeyboard: boolean, owner?: string): OpenMenu {
    const chosen = targets(item);
    const label =
      chosen.length > 1 ? t("drive.actionsForMany", { count: chosen.length }) : t("drive.actionsFor", { name: item.name });
    return { label, entries: trash ? trashEntries(chosen, trash) : actions.entries(chosen), place, byKeyboard, owner };
  }

  /** An item's menu in the trash. */
  function trashEntries(chosen: Item[], trash: TrashActions): MenuEntry[] {
    const many = chosen.length > 1;
    const entries: MenuEntry[] = [];
    if (!many && chosen[0]!.kind === "file") {
      entries.push({ label: t("drive.open"), onSelect: () => openItem(chosen[0]!) });
    }
    if (!many) {
      entries.push({
        label: t("details.title"),
        onSelect: () => {
          setSelected(new Set([chosen[0]!.id]));
          setDetailsOpen(true);
        },
      });
      entries.push(SEPARATOR);
    }
    entries.push(
      {
        label: many ? t("trash.restoreMany", { count: chosen.length }) : t("trash.restore"),
        onSelect: () => trash.restore(chosen),
      },
      {
        label: many ? t("trash.deleteMany", { count: chosen.length }) : t("trash.delete"),
        shortcut: "Delete",
        onSelect: () => trash.remove(chosen),
      },
    );
    return entries;
  }

  /** Right-clicking an item, or the context menu key on one. Empty space is
   * left to the page. */
  function contextMenu(event: TargetedMouseEvent<HTMLElement>) {
    const target = event.target as Element;
    const holder = target.closest<HTMLElement>("[data-id]");
    const item = holder && items.find((child) => child.id === holder.dataset["id"]);
    if (!item || typing(target)) return;
    event.preventDefault();
    event.stopPropagation();
    // The context menu key may give no position, so the menu opens under
    // the item.
    // A long press on a touch screen starts selecting, and the ⋮ button
    // has the menu.
    if (pointer.current === "touch") {
      anchor.current = item.id;
      toggle(item.id);
      return;
    }
    // As in Google Drive, the menu is for what's selected, so an item
    // outside it becomes the selection.
    if (!selected.has(item.id)) {
      anchor.current = item.id;
      setSelected(new Set([item.id]));
    }
    const byKeyboard = !event.clientX && !event.clientY;
    const place: MenuPlace = byKeyboard ? { under: holder } : { x: event.clientX, y: event.clientY };
    setMenu(itemMenu(item, place, byKeyboard));
  }

  // The keys follow Google Drive's, and file managers' where Drive has
  // none, such as Home and End. Ctrl is Cmd on a Mac, and Alt is Option,
  // which changes the letter a key types there, so those keys go by where
  // they are on the keyboard.
  shortcuts.current = (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (open || menu || shownFile || typing(event.target)) return;
    if (event.target instanceof Element && event.target.closest("dialog")) return;
    const command = event.ctrlKey || event.metaKey;
    const focused = (document.activeElement as Element | null)?.closest<HTMLElement>("[data-id]");
    const focusedItem = focused && items.find((item) => item.id === focused.dataset["id"]);
    const chosen = chosenItems.length > 0 ? chosenItems : focusedItem ? [focusedItem] : [];
    const only = chosen.length === 1 ? chosen[0]! : null;
    const letter = event.code.startsWith("Key") ? event.code.slice(3).toLowerCase() : "";
    if (event.key === "Delete" || event.key === "#" || (event.key === "Backspace" && event.metaKey)) {
      if (trash && chosen.length > 0) {
        trash.remove(chosen);
        event.preventDefault();
        return;
      }
      if (chosen.length === 0 || !chosen.every(changeable)) return;
      void actions.trash(chosen);
    } else if (event.key === "F2") {
      if (!only || !changeable(only)) return;
      actions.rename(only);
    } else if (event.key === "Enter" && !command && !event.altKey && !event.shiftKey) {
      // Enter opens the item whose name has the focus, here rather than
      // through the link's click, which browsers report differently. With
      // nothing focused, or only the page's title, it opens what's selected.
      // On a button, such as ⋮, it presses the button.
      const active = document.activeElement;
      const onName = focusedItem && active?.matches("[data-open]");
      const loose = !active || active === document.body || active.matches("h1");
      const opening = onName ? focusedItem : loose ? only : null;
      if (!opening) return;
      openItem(opening, true);
    } else if (event.key === "Enter" && command && !event.altKey && chosen.length > 0) {
      // In new tabs, as a link opens with Ctrl. Browsers may allow only
      // the first.
      if (trash) return;
      for (const item of chosen) window.open(itemHref(item), "_blank");
    } else if (command && event.altKey && !event.shiftKey && letter) {
      if (trash || chosen.length === 0) return;
      if (letter === "p" && only?.kind === "file") openItem(only);
      else if (letter === "a" && only && canChange(only.access)) actions.share(only);
      else if (letter === "m" && chosen.every(changeable)) actions.move(chosen);
      else if (letter === "s" && !chosen.some(isLost)) {
        void actions.star(
          chosen,
          chosen.some((item) => !item.starred),
        );
      }
      else return;
    } else if (command && event.shiftKey && !event.altKey && letter === "c") {
      if (chosen.length === 0) return;
      const names = chosen.map((item) => item.name).join("\n");
      // Browsers have no clipboard on a page that isn't secure, so that
      // fails too.
      Promise.resolve()
        .then(() => navigator.clipboard.writeText(names))
        .then(
          () => drive.notify({ message: naming(chosen, "drive.copiedName", "drive.copiedNames") }),
          () => drive.notify({ message: t("drive.copyFailed"), problem: true }),
        );
    } else if (event.altKey && !command && !event.shiftKey && letter === "a") {
      // The ⋮ menu for what's chosen, under the item, as the context menu
      // key opens it.
      const item = focusedItem ?? only ?? chosen[0];
      const holder = item && root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(item.id)}"]`);
      if (!item || !holder) return;
      setMenu(itemMenu(item, { under: holder }, true));
    } else if (command && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "a") {
      setSelected(new Set(items.map((item) => item.id)));
    } else if (event.key === "Escape" && selected.size > 0) {
      setSelected(new Set());
    } else if (!command && !event.altKey && typeAhead(event.key, focusedItem ?? null)) {
      // Typing a name's first letters goes to it, as in Google Drive and
      // file managers.
    } else if (focusedItem && event.key === " " && !event.altKey) {
      anchor.current = focusedItem.id;
      toggle(focusedItem.id);
    } else if (focusedItem && [...ARROWS, "Home", "End"].includes(event.key) && !event.altKey) {
      // In a list, left and right are for scrolling across.
      if (mode === "list" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) return;
      const next =
        event.key === "Home"
          ? (order[0] ?? null)
          : event.key === "End"
            ? (order[order.length - 1] ?? null)
            : arrowTo(focusedItem.id, event.key as Arrow);
      if (!next) return;
      focusItem(next);
      if (event.shiftKey) {
        selectRange(next, command);
      } else if (!command) {
        anchor.current = next;
        setSelected(new Set([next]));
      }
    } else {
      return;
    }
    event.preventDefault();
  };

  /** Letters typed so far to go to an item by name, and when the last
   * came. */
  const typed = useRef({ text: "", at: 0 });

  /** Goes to the next item whose name starts with what's been typed, and
   * says whether `key` was typing. A space counts only after a letter, so
   * Space still selects. "#", "/", and "?" are shortcuts of their own. It
   * works from the list, or with nothing focused, not from the sidebar or
   * a menu. */
  function typeAhead(key: string, from: Item | null): boolean {
    const focus = document.activeElement;
    if (focus && focus !== document.body && !root.current?.contains(focus)) return false;
    const now = Date.now();
    const going = now - typed.current.at < TYPE_AHEAD_MS ? typed.current.text : "";
    if (key.length !== 1 || "#/?".includes(key) || (key === " " && !going)) return false;
    const text = (going + key).toLocaleLowerCase();
    typed.current = { text, at: now };
    // Typing one letter over and over steps through the names that start
    // with it. Otherwise the item already there stays, if it still fits.
    const repeated = [...text].every((letter) => letter === text[0]);
    const prefix = repeated ? text[0]! : text;
    const start = from ? order.indexOf(from.id) + (repeated ? 1 : 0) : 0;
    const byId = new Map(items.map((item) => [item.id, item]));
    for (let step = 0; step < order.length; step++) {
      const id = order[(start + step) % order.length]!;
      const name = byId.get(id)?.name ?? "";
      if (nameStart.compare(name.slice(0, prefix.length), prefix) !== 0) continue;
      focusItem(id);
      anchor.current = id;
      setSelected(new Set([id]));
      break;
    }
    return true;
  }

  /** The items' IDs in the order they're shown, folders first in a grid. */
  const order = (mode === "list" ? ordered : [...folders, ...files]).map((item) => item.id);

  /** Where an arrow key goes from `id`, by where the items are on the
   * screen. */
  function arrowTo(id: string, key: Arrow): string | null {
    const boxes = [...(root.current?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].map((element) => {
      const rect = element.getBoundingClientRect();
      return { id: element.dataset["id"]!, box: rect };
    });
    return neighbor(boxes, id, key);
  }

  function focusItem(id: string) {
    const link = root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] [data-open]`);
    link?.focus();
    link?.scrollIntoView({ block: "nearest" });
  }

  /** Selects from the anchor to `id`, adding to what's selected with
   * `adding`. The anchor stays, so the range can grow or shrink. */
  function selectRange(id: string, adding: boolean) {
    const ids = range(order, anchor.current, id);
    if (anchor.current === null) anchor.current = id;
    setSelected((before) => new Set([...(adding ? before : []), ...ids]));
  }

  /** A click on an item: selects it, or with Ctrl, Cmd, or Shift, more
   * than one. In Settings, the reader can choose for a click to open or
   * download instead. On a touch screen, a tap opens or downloads, unless
   * something's selected already. Other links and buttons in the item do
   * their own thing. */
  function itemClick(event: MouseEvent, item: Item) {
    const control = (event.target as Element).closest("a, button");
    if (keyed(event) || (control && !control.hasAttribute("data-open"))) return;
    if (pointer.current === "touch") {
      if (selected.size === 0) {
        activate(item);
      } else {
        anchor.current = item.id;
        toggle(item.id);
      }
      return;
    }
    if (event.shiftKey) {
      selectRange(item.id, event.ctrlKey || event.metaKey);
    } else if (event.ctrlKey || event.metaKey) {
      anchor.current = item.id;
      toggle(item.id);
    } else if (clickAction === "select") {
      anchor.current = item.id;
      setSelected(new Set([item.id]));
    } else if (event.detail === 1) {
      // The second click of a double click would open or download again.
      activate(item);
    }
  }

  function itemDoubleClick(event: MouseEvent, item: Item) {
    const control = (event.target as Element).closest("a, button");
    if (pointer.current === "touch" || clickAction !== "select") return;
    if (control && !control.hasAttribute("data-open")) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    openItem(item);
  }

  /** What each item's element needs for choosing and opening it. */
  function choosing(item: Item) {
    return {
      onClick: (event: MouseEvent) => itemClick(event, item),
      onDblClick: (event: MouseEvent) => itemDoubleClick(event, item),
    };
  }

  /** What was selected when a box started, which it adds to with Ctrl,
   * Cmd, or Shift. */
  const bandBase = useRef<ReadonlySet<string> | null>(null);
  const band = useSelectionBand(root, {
    allowed: () => !open && !menu && !shownFile,
    touch: (ids, adding) => {
      setSelected((before) => {
        const base = adding ? (bandBase.current ??= before) : new Set<string>();
        return new Set([...base, ...ids]);
      });
    },
    click: (adding) => {
      if (!adding) setSelected(new Set());
    },
  });
  if (!band) bandBase.current = null;

  function toggle(id: string) {
    setSelected((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Where an item's name leads: a folder's page, a file in the viewer,
   * or for a shortcut the reader can't follow, the page that asks for
   * access. */
  function itemHref(item: Item): string {
    if (isLost(item)) return `/drive/item/${item.id}`;
    return item.kind === "folder" ? folderPath(item) : filePath(item);
  }

  /** An item's icon, with its card on hover, and a shortcut's arrow. */
  function icon(item: Item) {
    const shown = (
      <span class={isShortcut(item) ? "shortcut-icon" : undefined}>
        <ItemIcon item={item} />
        {isShortcut(item) && <ShortcutBadge />}
      </span>
    );
    if (isLost(item)) return shown;
    return (
      <HoverCard item={item} onStar={trash ? undefined : (on) => void actions.star([item], on)}>
        {isShortcut(item) ? shown : <ItemIcon item={item} />}
      </HoverCard>
    );
  }

  /** The item's name, as a link to it. A click selects the item, and Enter
   * opens it. A middle click opens it in a new tab, as links do. */
  function nameLink(item: Item, className?: string) {
    return (
      <a
        class={className}
        href={itemHref(item)}
        // A tile cuts off a long name, so hovering shows all of it.
        title={item.name}
        data-open
        draggable={false}
        onClick={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          if (keyed(event)) openItem(item, true);
        }}
      >
        {item.name}
        {item.shortcut && <span class="visually-hidden">{item.shortcut.lost ? t("shortcut.lostMark") : t("shortcut.mark")}</span>}
        {selected.has(item.id) && <span class="visually-hidden">{t("drive.selectedMark")}</span>}
      </a>
    );
  }

  function moreButton(item: Item) {
    return (
      <button
        type="button"
        class="icon-button more"
        aria-label={t("drive.moreActions", { name: item.name })}
        aria-haspopup="menu"
        aria-expanded={menu?.owner === item.id}
        onClick={(event) => setMenu(itemMenu(item, { under: event.currentTarget }, keyed(event), item.id))}
      >
        <MoreIcon />
      </button>
    );
  }

  /** Marks for a starred item, and for one the reader shared, apart from
   * on Shared by me, where everything is. A shared folder's icon shows
   * it's shared, so only screen readers get its mark. */
  function starMark(item: Item) {
    const shared = item.shared && !shares;
    if (!shared && !item.starred) return null;
    return (
      <span class="marks">
        {shared &&
          (item.kind === "folder" ? (
            <span class="visually-hidden">{t("share.sharedMark")}</span>
          ) : (
            <span class="shared-mark" title={t("share.sharedMark")}>
              <PeopleIcon />
              <span class="visually-hidden">{t("share.sharedMark")}</span>
            </span>
          ))}
        {item.starred && (
          <span class="star-mark" title={t("drive.starred")}>
            <StarIcon filled />
            <span class="visually-hidden">{t("drive.starred")}</span>
          </span>
        )}
      </span>
    );
  }

  function where(item: Item | Found) {
    if (!located(item)) return null;
    if (owners) {
      const group = (item as Shared).group;
      return <span>{group ? t("shared.ownerThrough", { owner: item.owner ?? "", group }) : item.owner}</span>;
    }
    const path = [item.owner === null ? placeName((item as Found).place) : t("shared.title"), ...item.folders];
    return (
      <a href={locationPath(item)} onClick={followLink} title={path.join(" › ")}>
        {path[path.length - 1]}
      </a>
    );
  }

  /** What lets an item be dragged onto a folder, with everything selected
   * if it's selected, and lets a folder take a drag. */
  function dragging(item: Item) {
    return {
      draggable: changeable(item),
      onDragStart: (event: DragEvent) => {
        // As in Google Drive, dragging an item outside the selection
        // selects it instead.
        if (!selected.has(item.id)) {
          anchor.current = item.id;
          setSelected(new Set([item.id]));
        }
        startDrag(event, selected.has(item.id) ? chosenItems : [item]);
      },
      onDragEnd: () => {
        endDrag();
        setDropOn(null);
      },
      ...(item.kind === "folder" && canEdit(item) && !isLost(item) ? dropProps(item, setDropOn, drive.notify) : {}),
    };
  }

  /** An item's classes: whether it's selected, and whether a drag is over
   * it. */
  function classes(item: Item, base = "") {
    return (
      [
        base,
        selected.has(item.id) && "selected",
        dropOn === item.id && "drop-target",
        cut.has(item.id) && "cut",
        isLost(item) && "lost",
      ]
        .filter(Boolean)
        .join(" ") || undefined
    );
  }

  /** The date an item shows: when it was shared, deleted, or changed. */
  function when(item: Item): string {
    if (shares) return (item as SharedOut).shared_at;
    return (trash && item.trashed_at) || item.modified_at;
  }

  /** A column's header, which sorts the list by that column. */
  function header(key: SortKey, name: string, className?: string) {
    const active = sort?.key === key ? sort : null;
    return (
      <th
        scope="col"
        class={className}
        aria-sort={active ? (active.descending ? "descending" : "ascending") : undefined}
      >
        <button type="button" class="sort-button" onClick={() => setSort(nextSort(sort, key))}>
          {name}
          {active && <SortIcon descending={active.descending} />}
        </button>
      </th>
    );
  }

  return (
    <div
      class="item-list"
      ref={root}
      onContextMenu={contextMenu}
      onPointerDown={(event) => (pointer.current = event.pointerType)}
    >
      {/* Filters fill the row until something is selected, then the
          selection's actions take their place, so selecting doesn't move
          the items under the pointer. */}
      <div class="list-toolbar">
        {chosenItems.length === 0 ? (
          (toolbar ?? <FilterBar
            items={all}
            people={people}
            filters={filters}
            // The storage page lists only the reader's own files.
            source={showLocation && !owners && !shares && sortScope !== "storage"}
            mine={!owners}
            shares={shares}
            deleted={!!trash}
          />)
        ) : (
          <div class="selection-bar" role="group" aria-label={t("drive.selection")}>
            <button
              type="button"
              class="icon-button"
              aria-label={t("drive.clearSelection")}
              onClick={() => setSelected(new Set())}
            >
              <CloseIcon />
            </button>
            <span class="selection-count">{t("drive.selected", { count: chosenItems.length })}</span>
            {trash && (
              <>
                <BarButton label={t("trash.restore")} onClick={() => trash.restore(chosenItems)}>
                  <RestoreIcon />
                </BarButton>
                <BarButton label={t("trash.delete")} onClick={() => trash.remove(chosenItems)}>
                  <TrashIcon />
                </BarButton>
              </>
            )}
            {/* Icons with names in tooltips, as in Google Drive, so the bar
                fits on one line and never pushes the list down. */}
            {!trash && chosenItems.length === 1 && chosenEditable && (
              <BarButton label={t("drive.rename")} onClick={() => actions.rename(chosenItems[0]!)}>
                <RenameIcon />
              </BarButton>
            )}
            {chosenEditable && (
              <BarButton label={t("drive.move")} onClick={() => actions.move(chosenItems)}>
                <MoveIcon />
              </BarButton>
            )}
            {!trash && !chosenLost && (
              <BarButton label={t("viewer.download")} onClick={() => download(chosenItems)}>
                <DownloadIcon />
              </BarButton>
            )}
            {trash || chosenLost ? null : chosenItems.some((item) => !item.starred) ? (
              <BarButton label={t("drive.addStar")} onClick={() => actions.star(chosenItems, true)}>
                <StarIcon />
              </BarButton>
            ) : (
              <BarButton label={t("drive.removeStar")} onClick={() => actions.star(chosenItems, false)}>
                <StarIcon filled />
              </BarButton>
            )}
            {chosenEditable && (
              <BarButton
                label={chosenItems.every(isShortcut) ? t("shortcut.remove") : t("drive.toTrash")}
                onClick={() => actions.trash(chosenItems)}
              >
                <TrashIcon />
              </BarButton>
            )}
          </div>
        )}
      </div>
      {/* Above the items, where the selection box doesn't go. */}
      {summary && <div class="list-summary">{summary}</div>}

      {items.length === 0 ? (
        <div class="empty">
          {all.length > 0 ? (
            <>
              <p class="hint">{t("filters.none")}</p>
              <button type="button" class="secondary" onClick={clearFilters}>
                {t("search.clearFilters")}
              </button>
            </>
          ) : (
            <p class="hint">{empty}</p>
          )}
        </div>
      ) : mode === "list" ? (
        <table class="items" aria-label={label}>
          <thead>
            <tr>
              {header("name", t("drive.name"))}
              {showLocation && header("location", owners ? t("shared.owner") : t("drive.location"), "location")}
              {shares && header("with", t("sharedByMe.with"), "with")}
              {shares
                ? header("shared", t("sharedByMe.sharedOn"), "modified")
                : trash
                  ? header("deleted", t("trash.deleted"), "modified")
                  : header("modified", t("drive.modified"), "modified")}
              {header("size", t("drive.size"), "size")}
              <td class="more-cell" />
            </tr>
          </thead>
          <tbody>
            {ordered.map((item) => (
              <tr key={item.id} data-id={item.id} class={classes(item)} {...dragging(item)} {...choosing(item)}>
                <th scope="row">
                  <span class="name-cell">
                    {icon(item)}
                    {nameLink(item, "item-name")}
                    {starMark(item)}
                  </span>
                  <Snippet item={item} />
                </th>
                {showLocation && <td class="location">{where(item)}</td>}
                {shares && (
                  <td class="with" title={sharedWithTitle(item as SharedOut)}>
                    {sharedWithText(item as SharedOut)}
                  </td>
                )}
                <td class="modified">{formatDate(when(item))}</td>
                <td class="size">{item.size === null ? "—" : formatSize(item.size)}</td>
                <td class="more-cell">{moreButton(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div class="grid-view" role="group" aria-label={label}>
          {folders.length > 0 && (
            <section>
              <h2 class="section-title">{t("drive.folders")}</h2>
              <ul class="tiles">
                {folders.map((item) => (
                  <li
                    key={item.id}
                    data-id={item.id}
                    class={classes(item, "tile")}
                    {...dragging(item)}
                    {...choosing(item)}
                  >
                    {icon(item)}
                    {nameLink(item, "tile-name")}
                    {starMark(item)}
                    {moreButton(item)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {files.length > 0 && (
            <section>
              <h2 class="section-title">{filesTitle ?? t("drive.files")}</h2>
              <ul class="cards">
                {files.map((item) => (
                  <li
                    key={item.id}
                    data-id={item.id}
                    class={classes(item, "card")}
                    {...dragging(item)}
                    {...choosing(item)}
                  >
                    <div class="card-top">
                      {icon(item)}
                      {nameLink(item, "tile-name")}
                      {starMark(item)}
                      {moreButton(item)}
                    </div>
                    <CardPreview item={item} thumbnail={thumbnails} />
                    <Snippet item={item} />
                    <p class="card-meta">
                      {located(item) ? where(item) : formatDate(when(item))}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {band && (
        <div
          class="selection-band"
          style={{
            left: `${band.left}px`,
            top: `${band.top}px`,
            width: `${Math.max(0, band.right - band.left)}px`,
            height: `${Math.max(0, band.bottom - band.top)}px`,
          }}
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
      {actions.dialog}
      {shownFile && (
        <Viewer
          files={shown}
          file={shownFile}
          // Steps replace the entry, so Back closes the viewer.
          onShow={(file) => navigate(filePath(file), { replace: true, state: history.state })}
          onClose={closeFile}
        />
      )}
    </div>
  );
}

/** An action in the selection bar: an icon, with its name in a tooltip and
 * for screen readers. */
function BarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ComponentChildren }) {
  return (
    <button type="button" class="icon-button" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

/** The picture on a grid card: the file's thumbnail if the server has one,
 * or a large icon that shows what kind of file it is. The card's name link
 * covers it, so screen readers skip it. */
export function CardPreview({ item, thumbnail = true }: { item: Item; thumbnail?: boolean }) {
  const [failed, setFailed] = useState(false);
  // With thumbnails turned off in Settings, the card keeps its size and
  // shows the file type's icon, so the grid looks the same either way.
  const kind = thumbnail && item.sha256 && !failed ? item.thumbnail : null;
  // The address changes with each version of the file and of its
  // thumbnail, so browsers keep each one and fetch a new one when either
  // changes.
  const src = thumbnailAddress(item);
  const page = item.preview === "pdf" || item.preview === "document" ? " is-page" : "";
  return (
    <div class={kind ? `card-preview has-thumbnail has-${kind}${page}` : "card-preview"} aria-hidden="true">
      {kind === "picture" ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : kind === "text" ? (
        <TextPreview src={src} language={languageOfName(item.name)} onError={() => setFailed(true)} />
      ) : kind === "page" ? (
        <PageThumbnail src={src} onError={() => setFailed(true)} />
      ) : (
        <ItemIcon item={item} />
      )}
    </div>
  );
}

/** A text file's first lines, drawn as a small page. Like a lazy image, it
 * waits until the card is nearly on screen, so a folder of a thousand notes
 * doesn't fetch them all at once. */
function TextPreview({ src, language, onError }: { src: string; language: string | null; onError: () => void }) {
  const page = useRef<HTMLPreElement>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    const element = page.current;
    if (!element) return;
    let current = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        fetch(src)
          .then((response) => (response.ok ? response.text() : Promise.reject()))
          .then((lines) => current && setText(lines))
          .catch(() => current && onError());
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [src]);
  return (
    <pre ref={page} class="card-text">
      <Highlighted text={text} language={language} />
    </pre>
  );
}

/** The buttons beside a page's title: one that opens the details panel, and
 * the switch between rows and a grid. */
/** A line of text from inside a search result, around the words it
 * matched, which are marked. */
function Snippet({ item }: { item: Item | Found }) {
  const pieces = "snippet" in item ? (item as Hit).snippet : null;
  if (!pieces?.length) return null;
  return (
    <span class="snippet">
      {pieces.map((piece, index) => (piece.matched ? <mark key={index}>{piece.text}</mark> : piece.text))}
    </span>
  );
}

export function PageTools() {
  const drive = useDrive();
  const [detailsOpen, setDetailsOpen] = useDetailsOpen();
  useEffect(() => {
    drive.offerDetails(true);
    return () => drive.offerDetails(false);
  }, []);
  // The head these tools sit in is pinned, and the list's toolbar pins under
  // it, so the panel needs its height. It changes when the path wraps.
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const head = tools.current?.closest<HTMLElement>(".page-head");
    const panel = head?.closest<HTMLElement>(".frame-main");
    if (!head || !panel) return;
    const observer = new ResizeObserver(() => {
      panel.style.setProperty("--page-head-height", `${head.offsetHeight}px`);
    });
    observer.observe(head);
    return () => {
      observer.disconnect();
      panel.style.removeProperty("--page-head-height");
    };
  }, []);
  return (
    <div class="page-tools" ref={tools}>
      <button
        type="button"
        class="icon-button"
        aria-pressed={detailsOpen}
        aria-label={t("details.show")}
        title={t("details.show")}
        onClick={() => setDetailsOpen(!detailsOpen)}
      >
        <InfoIcon />
      </button>
      <ViewToggle />
    </div>
  );
}

/** Switches every list between rows and a grid. */
function ViewToggle() {
  const [mode, setMode] = useViewMode();
  return (
    <div class="view-toggle" role="group" aria-label={t("drive.layout")}>
      <button
        type="button"
        aria-pressed={mode === "list"}
        aria-label={t("drive.listView")}
        title={t("drive.listView")}
        onClick={() => setMode("list")}
      >
        <ListIcon />
      </button>
      <button
        type="button"
        aria-pressed={mode === "grid"}
        aria-label={t("drive.gridView")}
        title={t("drive.gridView")}
        onClick={() => setMode("grid")}
      >
        <GridIcon />
      </button>
    </div>
  );
}
