// Dragging a table row's bottom line sets the row's least height, as in
// Google Docs. prosemirror-tables resizes only columns. The height goes in
// the row's `height`, in points, which the file and downloads already keep
// (tables.ts).

import type { Node } from "prosemirror-model";
import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import { TableMap, columnResizingPluginKey } from "prosemirror-tables";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";

/** How near a row's bottom line, in pixels, the pointer picks it up, as
 * prosemirror-tables does for columns. */
const HANDLE = 5;

/** The shortest row a drag makes, in points, about one line of 11 point
 * text. A row is never shorter than its text anyway. */
const SHORTEST = 12;

/** The row whose bottom line is under the pointer: its table's start and
 * its index. */
type Active = { table: number; row: number };

const key = new PluginKey<Active | null>("rowResizing");

export function rowResizing(): Plugin {
  return new Plugin<Active | null>({
    key,
    state: {
      init: () => null,
      apply(tr, active) {
        const next = tr.getMeta(key) as Active | null | undefined;
        if (next !== undefined) return next;
        // Rows may have moved; the next move of the pointer finds it again.
        return tr.docChanged ? null : active;
      },
    },
    props: {
      attributes: (state): Record<string, string> => (key.getState(state) ? { class: "row-resize-cursor" } : {}),
      decorations: (state) => {
        const active = key.getState(state);
        return active ? handles(state, active) : null;
      },
      handleDOMEvents: {
        mousemove(view, event) {
          if (dragging) return false;
          const found = view.editable && !columnBusy(view.state) ? rowAt(view, event) : null;
          const active = key.getState(view.state);
          if (found?.table !== active?.table || found?.row !== active?.row) view.dispatch(view.state.tr.setMeta(key, found));
          return false;
        },
        mouseleave(view) {
          if (!dragging && key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, null));
          return false;
        },
        mousedown(view, event) {
          const active = key.getState(view.state);
          if (!active || event.button !== 0) return false;
          event.preventDefault();
          drag(view, active, event);
          return true;
        },
      },
    },
  });
}

/** Whether a drag is under way, in any editor. */
let dragging = false;

/** Whether prosemirror-tables has a column's line under the pointer, which
 * wins where the two meet. */
function columnBusy(state: EditorState): boolean {
  const columns = columnResizingPluginKey.getState(state);
  return !!columns && (columns.activeHandle > -1 || !!columns.dragging);
}

/** The table and row whose bottom line is within {@link HANDLE} pixels of
 * the pointer, if any. */
function rowAt(view: EditorView, event: MouseEvent): Active | null {
  const cellDom = (event.target as Element | null)?.closest?.("td, th");
  if (!cellDom || !view.dom.contains(cellDom)) return null;
  const box = cellDom.getBoundingClientRect();
  const nearBottom = event.clientY >= box.bottom - HANDLE;
  const nearTop = event.clientY <= box.top + HANDLE;
  if (!nearBottom && !nearTop) return null;
  const found = cellOf(view, cellDom);
  if (!found) return null;
  const rect = found.map.findCell(found.pos);
  // Near a cell's top is the line under the row above it.
  const row = nearBottom ? rect.bottom - 1 : rect.top - 1;
  return row < 0 ? null : { table: found.table, row };
}

function cellOf(view: EditorView, dom: Element): { table: number; map: TableMap; pos: number } | null {
  let $pos;
  try {
    $pos = view.state.doc.resolve(view.posAtDOM(dom, 0));
  } catch {
    return null;
  }
  for (let depth = $pos.depth; depth > 0; depth--) {
    const role = $pos.node(depth).type.spec.tableRole as string | undefined;
    if (role === "cell" || role === "header_cell") {
      const table = $pos.start(depth - 2);
      return { table, map: TableMap.get($pos.node(depth - 2)), pos: $pos.before(depth) - table };
    }
  }
  return null;
}

function tableAt(state: EditorState, table: number): Node | null {
  const node = state.doc.nodeAt(table - 1);
  return node?.type.spec.tableRole === "table" ? node : null;
}

/** A blue line at the bottom of every cell that ends with the row. */
function handles(state: EditorState, { table, row }: Active): DecorationSet | null {
  const node = tableAt(state, table);
  if (!node || row >= node.childCount) return null;
  const map = TableMap.get(node);
  const seen = new Set<number>();
  const decorations: Decoration[] = [];
  for (let col = 0; col < map.width; col++) {
    const pos = map.map[row * map.width + col]!;
    if (seen.has(pos) || map.findCell(pos).bottom !== row + 1) continue;
    seen.add(pos);
    const end = table + pos + node.nodeAt(pos)!.nodeSize - 1;
    decorations.push(
      Decoration.widget(end, () => {
        const handle = document.createElement("div");
        handle.className = "row-resize-handle";
        return handle;
      }),
    );
  }
  return DecorationSet.create(state.doc, decorations);
}

/** Follows the pointer with a guide line across the table, and sets the
 * row's height where the button comes up. */
function drag(view: EditorView, { table, row }: Active, start: MouseEvent) {
  const node = tableAt(view.state, table);
  if (!node) return;
  let rowPos = table;
  for (let i = 0; i < row; i++) rowPos += node.child(i).nodeSize;
  const rowDom = view.nodeDOM(rowPos) as HTMLElement | null;
  const tableDom = rowDom?.closest("table");
  if (!rowDom || !tableDom) return;
  // The page may be drawn smaller than its size, as on phones.
  const scale = rowDom.getBoundingClientRect().height / rowDom.offsetHeight || 1;
  const startHeight = rowDom.offsetHeight;
  const guide = document.createElement("div");
  guide.className = "docs-row-guide";
  document.body.append(guide);
  const place = (y: number) => {
    const box = tableDom.getBoundingClientRect();
    const top = rowDom.getBoundingClientRect().top;
    guide.style.left = `${box.left}px`;
    guide.style.width = `${box.width}px`;
    guide.style.top = `${Math.max(y, top + SHORTEST * (4 / 3) * scale) - 1}px`;
  };
  place(start.clientY);
  dragging = true;
  document.documentElement.classList.add("docs-row-dragging");
  const move = (event: MouseEvent) => place(event.clientY);
  const done = (event: MouseEvent) => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", done);
    guide.remove();
    dragging = false;
    document.documentElement.classList.remove("docs-row-dragging");
    const pixels = startHeight + (event.clientY - start.clientY) / scale;
    // CSS pixels to points, to the nearest point.
    const height = Math.max(SHORTEST, Math.round(pixels * 0.75));
    const current = view.state.doc.nodeAt(rowPos);
    const tr = view.state.tr.setMeta(key, null);
    if (current?.type.spec.tableRole === "row" && current.attrs["height"] !== height) {
      tr.setNodeMarkup(rowPos, null, { ...current.attrs, height });
    }
    view.dispatch(tr);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", done);
}
