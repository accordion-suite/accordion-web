import assert from "node:assert/strict";
import { test } from "node:test";

import { Fragment, type Node, Slice } from "prosemirror-model";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";

import { schema } from "./schema.ts";
import { addColumnLike, addRowLike, borderFromCss, fitTables } from "./tables.ts";

test("reads borders as Google Docs and Word write them", () => {
  assert.deepEqual(borderFromCss("solid #000000 1pt"), { width: 1, color: "#000000" });
  assert.deepEqual(borderFromCss("1.0pt solid windowtext"), { width: 1, color: "#000000" });
  assert.deepEqual(borderFromCss("dashed #2F5496 1.5pt"), { width: 1.5, color: "#2f5496" });
  assert.deepEqual(borderFromCss("none"), { width: 0, color: null });
  assert.deepEqual(borderFromCss("solid red"), { width: 2.25, color: "#ff0000" });
  assert.deepEqual(borderFromCss("thin solid"), { width: 0.75, color: null });
  // Nothing thicker than 12 points.
  assert.equal(borderFromCss("solid 40pt").width, 12);
});

test("pasted tables wider than the page fit it", () => {
  const { table, table_row, table_cell, paragraph } = schema.nodes;
  const cell = (width: number) => table_cell!.create({ colwidth: [width] }, paragraph!.create());
  const wide = table!.create(null, [table_row!.create({ height: 90 }, [cell(235), cell(437)])]);
  const fitted = fitTables(new Slice(Fragment.from(wide), 0, 0), 624).content.firstChild!;
  const widths: number[] = [];
  fitted.firstChild!.forEach((each) => widths.push(...(each.attrs["colwidth"] as number[])));
  assert.deepEqual(widths, [218, 405]);
  // The row keeps its height, and a table that fits stays as it is.
  assert.equal(fitted.firstChild!.attrs["height"], 90);
  const slice = new Slice(Fragment.from(wide), 0, 0);
  assert.equal(fitTables(slice, 800), slice);
});

/** A table styled as Docs' Timeline template is: a green heading row with a
 * line under it, then rows with only a thin line under each, bold names in
 * the first column, and the last column centered. */
function timeline(): Node {
  const { table, table_row, table_cell, table_header, paragraph } = schema.nodes;
  const look = { border_top: 0, border_left: 0, border_right: 0, border_bottom: 0.75, border_color: "#d9d9d9", padding: 5 };
  const widths = [150, 300, 150];
  const row = (type: typeof table_cell, extra: object, height: number | null) =>
    table_row!.create(
      { height },
      widths.map((width, col) =>
        type!.create(
          { ...look, ...extra, colwidth: [width] },
          paragraph!.create(col === 2 ? { align: "center" } : null, schema.text(`${col}`)),
        ),
      ),
    );
  return schema.node("doc", null, [
    table!.create(null, [
      row(table_header, { background: "#e6f4ea", border_bottom: 1.5 }, null),
      row(table_cell, {}, 24),
      row(table_cell, {}, 24),
    ]),
  ]);
}

/** The state with the caret in a cell, counted from the table's start. */
function inCell(doc: Node, row: number, col: number): EditorState {
  let pos = 1;
  const table = doc.firstChild!;
  for (let i = 0; i < row; i++) pos += table.child(i).nodeSize;
  pos += 1;
  for (let i = 0; i < col; i++) pos += table.child(row).child(i).nodeSize;
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos + 2) });
}

function run(state: EditorState, command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean): Node {
  let done: Transaction | null = null;
  assert.ok(command(state, (tr) => (done = tr)));
  return (done as Transaction | null)!.doc.firstChild!;
}

const lookOf = (cell: Node) => {
  const { background, border_top, border_right, border_bottom, border_left, border_color, padding, colwidth } = cell.attrs;
  return { background, border_top, border_right, border_bottom, border_left, border_color, padding, colwidth };
};

test("a new row looks like the row it's added beside", () => {
  const doc = timeline();
  const table = run(inCell(doc, 1, 1), addRowLike(true));
  assert.equal(table.childCount, 4);
  const added = table.child(2);
  assert.equal(added.attrs["height"], 24);
  for (let col = 0; col < 3; col++) {
    assert.deepEqual(lookOf(added.child(col)), lookOf(doc.firstChild!.child(1).child(col)));
    assert.equal(added.child(col).textContent, "");
  }
  assert.equal(added.child(2).firstChild!.attrs["align"], "center");
  // Above works the same way.
  const above = run(inCell(doc, 2, 0), addRowLike(false));
  assert.deepEqual(lookOf(above.child(2).child(0)), lookOf(doc.firstChild!.child(2).child(0)));
});

test("a row added under the heading row looks like the rows under it", () => {
  const doc = timeline();
  const added = run(inCell(doc, 0, 0), addRowLike(true)).child(1);
  assert.equal(added.child(0).type, schema.nodes.table_cell);
  assert.equal(added.child(0).attrs["background"], null);
  assert.equal(added.child(0).attrs["border_bottom"], 0.75);
});

test("a new column looks like the column it's added beside", () => {
  const doc = timeline();
  const table = run(inCell(doc, 1, 2), addColumnLike(true));
  for (let row = 0; row < 3; row++) {
    const cell = table.child(row).child(3);
    assert.deepEqual({ ...lookOf(cell), colwidth: null }, { ...lookOf(doc.firstChild!.child(row).child(2)), colwidth: null });
    assert.equal(cell.attrs["colwidth"], null);
    assert.equal(cell.firstChild!.attrs["align"], "center");
  }
});

test("a cell spanning rows grows into a new row and keeps its look", () => {
  const doc = timeline();
  // Merge the first column's two lower cells.
  const merged = doc
    .firstChild!.child(1)
    .child(0)
    .type.create({ ...doc.firstChild!.child(1).child(0).attrs, rowspan: 2 }, doc.firstChild!.child(1).child(0).content);
  const rows = [
    doc.firstChild!.child(0),
    doc.firstChild!.child(1).replace(0, doc.firstChild!.child(1).child(0).nodeSize, new Slice(Fragment.from(merged), 0, 0)),
  ];
  const last = doc.firstChild!.child(2);
  rows.push(last.copy(last.content.cut(last.child(0).nodeSize)));
  const spanned = schema.node("doc", null, [doc.firstChild!.copy(Fragment.from(rows))]);
  const table = run(inCell(spanned, 1, 1), addRowLike(true));
  assert.equal(table.child(1).child(0).attrs["rowspan"], 3);
  assert.equal(table.child(2).childCount, 2);
  assert.deepEqual(lookOf(table.child(2).child(0)), lookOf(spanned.firstChild!.child(1).child(1)));
});
