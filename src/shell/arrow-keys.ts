// Arrow keys over cards laid out on a page, such as Docs' documents in a
// grid or Notes' cards in columns of different heights: left and right go
// to the card before or after, and up and down to the nearest card above or
// below, in the same column where there is one.

/** Where a card is on the page, as `getBoundingClientRect` gives it. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The card an arrow key, Home, or End goes to from the `from`th of
 * `boxes`, which are in reading order, or null if there's none that way.
 * With nothing chosen yet (`from` is -1), any of them starts at the first. */
export function arrowStep(boxes: readonly Box[], from: number, key: string): number | null {
  if (boxes.length === 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return boxes.length - 1;
  const here = boxes[from];
  if (!here) return ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(key) ? 0 : null;
  if (key === "ArrowLeft") return from > 0 ? from - 1 : null;
  if (key === "ArrowRight") return from < boxes.length - 1 ? from + 1 : null;
  if (key !== "ArrowUp" && key !== "ArrowDown") return null;
  const down = key === "ArrowDown";
  // A card counts as below once its middle is past this one's bottom, so a
  // taller card beside this one doesn't.
  const middle = (box: Box) => (box.top + box.bottom) / 2;
  const across = (box: Box) => (box.left + box.right) / 2;
  const ahead = boxes
    .map((box, at) => ({ box, at }))
    .filter(({ box, at }) => at !== from && (down ? middle(box) > here.bottom : middle(box) < here.top));
  if (ahead.length === 0) return null;
  const gap = (box: Box) => (down ? box.top - here.bottom : here.top - box.bottom);
  const overlaps = (box: Box) => box.left < here.right && box.right > here.left;
  const column = ahead.filter(({ box }) => overlaps(box));
  if (column.length > 0) {
    column.sort(
      (a, b) => gap(a.box) - gap(b.box) || Math.abs(across(a.box) - across(here)) - Math.abs(across(b.box) - across(here)),
    );
    return column[0]!.at;
  }
  // No card in the same column, such as under the last row's end: the
  // nearest row, then the card in it nearest across.
  const nearest = Math.min(...ahead.map(({ box }) => gap(box)));
  const row = ahead.filter(({ box }) => gap(box) - nearest < 1);
  row.sort((a, b) => Math.abs(across(a.box) - across(here)) - Math.abs(across(b.box) - across(here)));
  return row[0]!.at;
}

/** Moves the focus among `items` for an arrow key, Home, or End, and says
 * whether it did. */
export function stepFocus(items: readonly HTMLElement[], key: string): boolean {
  const from = items.findIndex((item) => item === document.activeElement || item.contains(document.activeElement));
  const to = arrowStep(
    items.map((item) => item.getBoundingClientRect()),
    from,
    key,
  );
  if (to === null || to === from) return to !== null;
  items[to]!.focus();
  items[to]!.scrollIntoView({ block: "nearest" });
  return true;
}
