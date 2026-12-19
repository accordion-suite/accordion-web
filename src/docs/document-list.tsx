// How Docs' home lists documents: the buttons for a list or a grid, the
// sort, and the list itself, with the columns Drive's has. The cards of the
// grid are in home.tsx.

import type { TargetedMouseEvent } from "preact";
import { useState } from "preact/hooks";

import { MoreIcon, SortIcon } from "../drive/icons.tsx";
import { holdDrag } from "../drive/move.ts";
import { formatDate, t } from "../i18n.ts";
import { Menu, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { menuAt } from "../shell/notice.tsx";
import { followLink, navigate } from "../shell/router.ts";
import { type ViewMode, ViewToggle } from "../shell/view-toggle.tsx";
import { type DocumentInfo, documentPath } from "./docs-api.ts";
import { type DocumentSort, type DocumentSortKey, firstWay, nextDocumentSort, readDocumentSort } from "./document-sort.ts";
import { DocIcon } from "./icons.tsx";

const VIEW_KEY = "accordion.docs.view";
const SORT_KEY = "accordion.docs.sort";

/** A choice kept in this browser only, or until the page reloads when the
 * browser keeps nothing, such as in a private window. */
function useKept<T>(key: string, read: (text: string | null) => T, write: (value: T) => string): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return read(localStorage.getItem(key));
    } catch {
      return read(null);
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(key, write(next));
      } catch {
        // The choice lasts until the page reloads.
      }
    },
  ];
}

/** Whether documents show as a list or as cards, which is how Docs starts. */
export function useDocumentView(): [ViewMode, (mode: ViewMode) => void] {
  return useKept<ViewMode>(
    VIEW_KEY,
    (text) => (text === "list" ? "list" : "grid"),
    (mode) => mode,
  );
}

export function useDocumentSort(): [DocumentSort, (sort: DocumentSort) => void] {
  return useKept<DocumentSort>(SORT_KEY, readDocumentSort, JSON.stringify);
}

const SORT_NAMES = { modified: "docs.modified", name: "drive.name", owner: "docs.owner" } as const;

/** The sort and the list and grid buttons, at the end of a list's heading.
 * Search results stay best match first, so they have no sort. */
export function ListTools({
  mode,
  onMode,
  sort,
  onSort,
}: {
  mode: ViewMode;
  onMode: (mode: ViewMode) => void;
  sort?: DocumentSort;
  onSort?: (sort: DocumentSort) => void;
}) {
  const [menu, setMenu] = useState<{ under: Element; byKeyboard: boolean } | null>(null);
  return (
    <div class="docs-list-tools">
      {sort && onSort && (
        <button
          type="button"
          class="chip docs-sort"
          title={t("docs.sort")}
          aria-label={t("docs.sortedBy", { order: t(SORT_NAMES[sort.key]) })}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => setMenu({ under: event.currentTarget, byKeyboard: event.detail === 0 })}
        >
          <span class="docs-sort-name">{t(SORT_NAMES[sort.key])}</span>
          <SortIcon descending={sort.descending} />
        </button>
      )}
      <ViewToggle mode={mode} onMode={onMode} />
      {menu && sort && onSort && (
        <Menu
          label={t("docs.sort")}
          entries={[
            ...(["modified", "name", "owner"] as const).map((key) => ({
              label: t(SORT_NAMES[key]),
              checked: sort.key === key,
              onSelect: () => sort.key !== key && onSort(firstWay(key)),
            })),
            SEPARATOR,
            ...(sort.key === "modified" ? [true, false] : [false, true]).map((descending) => ({
              label:
                sort.key === "modified"
                  ? t(descending ? "docs.newestFirst" : "docs.oldestFirst")
                  : t(descending ? "docs.zToA" : "docs.aToZ"),
              checked: sort.descending === descending,
              onSelect: () => onSort({ key: sort.key, descending }),
            })),
          ]}
          place={{ under: menu.under }}
          align="end"
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/** Documents as rows: name, owner, and when each last changed. A row opens
 * its document on a click, as a card does. */
export function DocumentTable({
  documents,
  sort,
  onSort,
  menuOn,
  onMenu,
  onDrag,
}: {
  documents: readonly DocumentInfo[];
  /** Without a sort, such as for search results, the headers only name
   * their columns. */
  sort?: DocumentSort;
  onSort?: (sort: DocumentSort) => void;
  /** The document whose menu is open. */
  menuOn: string | null;
  onMenu: (document: DocumentInfo, place: MenuPlace, byKeyboard: boolean, fromButton: boolean) => void;
  /** Starts and ends dragging a document onto a folder, for ones the reader
   * owns. */
  onDrag: (document: DocumentInfo, dragging: boolean) => void;
}) {
  function header(key: DocumentSortKey, className?: string) {
    const active = sort?.key === key;
    return (
      <th scope="col" class={className} aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}>
        {sort && onSort ? (
          <button type="button" class="sort-button" onClick={() => onSort(nextDocumentSort(sort, key))}>
            {t(SORT_NAMES[key])}
            {active && <SortIcon descending={sort.descending} />}
          </button>
        ) : (
          t(SORT_NAMES[key])
        )}
      </th>
    );
  }

  /** A click anywhere on a row but its link and button does what its link
   * does, in a new tab with Ctrl or Cmd. */
  function openRow(event: TargetedMouseEvent<HTMLElement>, document: DocumentInfo) {
    if (event.defaultPrevented || (event.target as Element).closest("a, button")) return;
    if (event.ctrlKey || event.metaKey) window.open(documentPath(document.id), "_blank", "noopener");
    else navigate(documentPath(document.id));
  }

  return (
    <table class="items docs-list">
      <thead>
        <tr>
          {header("name")}
          {header("owner", "location")}
          {header("modified", "modified")}
          <td class="more-cell" />
        </tr>
      </thead>
      <tbody>
        {documents.map((document) => {
          const own = document.access === "owner";
          return (
            <tr
              key={document.id}
              class={menuOn === document.id ? "menu-open" : undefined}
              draggable={own}
              onClick={(event) => openRow(event, document)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const { place, byKeyboard } = menuAt(event, event.currentTarget.querySelector("a") ?? event.currentTarget);
                onMenu(document, place, byKeyboard, false);
              }}
              onDragStart={(event) => {
                event.dataTransfer!.effectAllowed = "move";
                holdDrag(event, document.name);
                onDrag(document, true);
              }}
              onDragEnd={() => onDrag(document, false)}
            >
              <th scope="row">
                <span class="name-cell">
                  <span class="docs-list-icon">
                    <DocIcon />
                  </span>
                  <a
                    class="item-name"
                    href={documentPath(document.id)}
                    data-document={document.id}
                    draggable={false}
                    onClick={followLink}
                  >
                    {document.name}
                  </a>
                </span>
              </th>
              <td class="location">{document.owner ?? t("docs.me")}</td>
              <td class="modified">{formatDate(document.modified_at)}</td>
              <td class="more-cell">
                <button
                  type="button"
                  class="icon-button more"
                  title={t("docs.more")}
                  aria-label={t("drive.moreActions", { name: document.name })}
                  aria-haspopup="menu"
                  aria-expanded={menuOn === document.id}
                  onClick={(event) => onMenu(document, { under: event.currentTarget }, event.detail === 0, true)}
                >
                  <MoreIcon />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
