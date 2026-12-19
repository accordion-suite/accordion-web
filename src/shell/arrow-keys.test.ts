import assert from "node:assert/strict";
import { test } from "node:test";

import { arrowStep, type Box } from "./arrow-keys.ts";

const box = (left: number, top: number, width = 100, height = 100): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

// Three cards a row, five in all: the second row has two.
const grid = [box(0, 0), box(110, 0), box(220, 0), box(0, 110), box(110, 110)];

test("arrows go across and between rows of a grid", () => {
  assert.equal(arrowStep(grid, 0, "ArrowRight"), 1);
  assert.equal(arrowStep(grid, 2, "ArrowRight"), 3);
  assert.equal(arrowStep(grid, 4, "ArrowRight"), null);
  assert.equal(arrowStep(grid, 0, "ArrowLeft"), null);
  assert.equal(arrowStep(grid, 1, "ArrowDown"), 4);
  assert.equal(arrowStep(grid, 4, "ArrowUp"), 1);
  assert.equal(arrowStep(grid, 3, "ArrowDown"), null);
  // Nothing under the last card of the top row, so the nearest card below.
  assert.equal(arrowStep(grid, 2, "ArrowDown"), 4);
});

test("Home and End go to the ends, and the first arrow to the first card", () => {
  assert.equal(arrowStep(grid, 3, "Home"), 0);
  assert.equal(arrowStep(grid, 0, "End"), 4);
  assert.equal(arrowStep(grid, -1, "ArrowDown"), 0);
  assert.equal(arrowStep(grid, -1, "ArrowLeft"), 0);
  assert.equal(arrowStep(grid, -1, "Enter"), null);
  assert.equal(arrowStep([], -1, "ArrowDown"), null);
});

test("cards of different heights stay in their column", () => {
  // Two columns: a tall card on the left beside two short ones.
  const columns = [box(0, 0, 100, 300), box(110, 0, 100, 100), box(110, 110, 100, 100), box(0, 310), box(110, 220)];
  assert.equal(arrowStep(columns, 1, "ArrowDown"), 2);
  assert.equal(arrowStep(columns, 2, "ArrowDown"), 4);
  assert.equal(arrowStep(columns, 0, "ArrowDown"), 3);
  assert.equal(arrowStep(columns, 3, "ArrowUp"), 0);
  // The tall card beside isn't above or below.
  assert.equal(arrowStep(columns, 1, "ArrowUp"), null);
});

test("a list goes up and down", () => {
  const rows = [box(0, 0, 600, 40), box(0, 40, 600, 40), box(0, 80, 600, 40)];
  assert.equal(arrowStep(rows, 0, "ArrowDown"), 1);
  assert.equal(arrowStep(rows, 2, "ArrowUp"), 1);
  assert.equal(arrowStep(rows, 2, "ArrowDown"), null);
});
