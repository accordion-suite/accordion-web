import assert from "node:assert/strict";
import { test } from "node:test";

import { EditorState, TextSelection } from "prosemirror-state";

import { setIndents } from "./paragraph.ts";
import { rulerTicks, snapped } from "./ruler-scale.ts";
import { schema } from "./schema.ts";

test("marks count out from the margin both ways", () => {
  // Letter paper with inch margins: eighths of an inch, numbered each inch.
  const ticks = rulerTicks(612, 72, true);
  assert.equal(
    ticks.find((tick) => tick.at === 72),
    undefined,
  );
  const labels = ticks.filter((tick) => tick.label).map((tick) => [tick.at, tick.label]);
  assert.deepEqual(labels, [
    [144, "1"],
    [216, "2"],
    [288, "3"],
    [360, "4"],
    [432, "5"],
    [504, "6"],
    [576, "7"],
  ]);
  // The paper's edge is an inch out, but a number there would be cut off.
  assert.deepEqual(ticks[0], { at: 0, size: "major", label: null });
  assert.equal(ticks.find((tick) => tick.at === 108)?.size, "mid");
  assert.equal(ticks.find((tick) => tick.at === 81)?.size, "minor");
  // Centimeters: quarters, numbered each centimeter, the ends included.
  const cm = 72 / 2.54;
  const metric = rulerTicks(10 * cm, 2 * cm, false);
  assert.equal(metric.length, 40);
  assert.deepEqual(
    metric.filter((tick) => tick.label).map((tick) => tick.label),
    ["1", "1", "2", "3", "4", "5", "6", "7"],
  );
});

test("dragged lengths snap to the marks", () => {
  assert.equal(snapped(40, true), 36);
  assert.equal(snapped(41, true), 45);
  assert.equal(snapped(-5, true), -9);
  assert.equal(snapped(30, false), 28.35);
});

test("indents from the ruler change only what was dragged", () => {
  const { paragraph } = schema.nodes;
  const doc = schema.node("doc", null, [
    paragraph!.create({ indent: 36, first_line: -18, indent_right: 9 }, schema.text("One")),
    paragraph!.create(null, schema.text("Two")),
  ]);
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, 2, 8) });
  let next = state;
  assert.ok(setIndents({ indent: 72 })(state, (tr) => (next = state.apply(tr))));
  const attrs = (index: number) => {
    const { indent, first_line, indent_right } = next.doc.child(index).attrs;
    return { indent, first_line, indent_right };
  };
  assert.deepEqual(attrs(0), { indent: 72, first_line: -18, indent_right: 9 });
  assert.deepEqual(attrs(1), { indent: 72, first_line: null, indent_right: null });
  // Zero is no indent, and the furthest is kept as the server keeps it.
  setIndents({ indentRight: 0, firstLine: -2000 })(next, (tr) => (next = next.apply(tr)));
  assert.deepEqual(attrs(0), { indent: 72, first_line: -720, indent_right: null });
});
