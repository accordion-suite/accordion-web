// The rulers, as in Google Docs: one across the top under the toolbar and
// one down the left edge of the window beside the sheet with the caret, each marked in the
// reader's unit from the margins, which are gray. Editors drag a margin's
// edge to change the page's margins, and the markers on the top ruler to
// change the paragraph's left, first line, and right indents. The rulers
// are for the mouse: **Page setup** and **Spacing and indents** do the same
// from the keyboard, so screen readers skip them.

import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { EditorView } from "prosemirror-view";

import { t } from "../i18n.ts";
import type { Layout } from "./layout.ts";
import { type PageSetup, fromPoints, pagePoints } from "./page-setup.ts";
import { sheetAt } from "./pages.ts";
import type { Indents } from "./paragraph.ts";
import { PX, rulerTicks, snapped } from "./ruler-scale.ts";

const KEY = "accordion.docs.ruler";

/** Whether this browser shows the rulers. They're shown unless someone
 * turned them off. */
export function readShowRuler(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveShowRuler(show: boolean) {
  try {
    if (show) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    // Private windows may refuse; the choice lasts until the page closes.
  }
}

/** The least room, in points, that indents leave for text, as the
 * paragraph dialog's limits leave in practice. */
const LEAST_TEXT = 18;
/** The least room the margins leave, as page-setup.ts keeps it. */
const LEAST_PAGE = 72;
const MOST_MARGIN = 288;

/** The thickness of the rulers, in pixels. */
const THICKNESS = 20;

type Margins = PageSetup["margins"];

interface RulerProps {
  page: PageSetup;
  /** The element the page is drawn in. */
  pageElement: HTMLElement;
  inches: boolean;
  editable: boolean;
  onMargins: (margins: Margins) => void;
}

interface TopRulerProps extends RulerProps {
  /** The editor the indents are for: an open header's, footer's, or note's,
   * or the document's. */
  editor: () => EditorView | null;
  /** The paragraph's layout, or null where it has no indents to drag,
   * such as in code or a list. */
  layout: Layout | null;
  onIndents: (indents: Indents) => void;
}

/** The ruler across the top, lined up with the page under it. */
export function TopRuler({ page, pageElement, inches, editable, onMargins, editor, layout, onIndents }: TopRulerProps) {
  const row = useRef<HTMLDivElement>(null);
  const [width] = pagePoints(page);
  const [, right, , left] = page.margins;
  const [place, setPlace] = useState<{ offset: number; box: [number, number] | null }>({ offset: 0, box: null });
  useMeasure(() => {
    const strip = row.current;
    if (!strip) return;
    const pageBox = pageElement.getBoundingClientRect();
    const offset = Math.round(pageBox.left - strip.getBoundingClientRect().left);
    const box = layout ? paragraphBox(editor(), pageBox.left) : null;
    if (offset !== place.offset || box?.[0] !== place.box?.[0] || box?.[1] !== place.box?.[1]) setPlace({ offset, box });
  }, pageElement);

  const unit = inches ? t("docs.unitInches") : t("docs.unitCentimeters");
  const value = (name: string, points: number) => t("docs.rulerValue", { name, value: fromPoints(points, inches), unit });
  const pageLeft = () => pageElement.getBoundingClientRect().left;

  function dragMargin(event: PointerEvent, side: "left" | "right") {
    const name = t(side === "left" ? "docs.rulerLeftMargin" : "docs.rulerRightMargin");
    const other = side === "left" ? right : left;
    const most = Math.min(MOST_MARGIN, width - other - LEAST_PAGE);
    drag(
      event,
      "x",
      pageElement,
      pageLeft(),
      (points) => {
        const margin = clamp(snapped(side === "left" ? points : width - points, inches), 0, most);
        return { value: margin, at: side === "left" ? margin : width - margin, label: value(name, margin) };
      },
      (margin) => {
        const margins = [...page.margins] as Margins;
        margins[side === "left" ? 3 : 1] = margin;
        onMargins(margins);
      },
    );
  }

  const box = place.box;
  const markers: ComponentChildren[] = [];
  if (editable && layout && box) {
    const [boxLeft, boxRight] = box;
    const room = boxRight - boxLeft;
    const { indent, firstLine, indentRight } = layout;
    const dragIndent = (event: PointerEvent, kind: "left" | "first" | "right") => {
      const names = { left: "docs.rulerLeftIndent", first: "docs.rulerFirstLine", right: "docs.rulerRightIndent" } as const;
      const name = t(names[kind]);
      drag(
        event,
        "x",
        pageElement,
        pageLeft(),
        (points) => {
          if (kind === "right") {
            const most = room - Math.max(indent, indent + firstLine) - LEAST_TEXT;
            const next = clamp(snapped(boxRight - points, inches), 0, most);
            return { value: next, at: boxRight - next, label: value(name, next) };
          }
          if (kind === "left") {
            // The first line keeps its place from the indent, as in Google
            // Docs, so a hanging indent stays hanging.
            const most = room - indentRight - LEAST_TEXT - Math.max(0, firstLine);
            const next = clamp(snapped(points - boxLeft, inches), Math.max(0, -firstLine), most);
            return { value: next, at: boxLeft + next, label: value(name, next) };
          }
          const most = room - indentRight - LEAST_TEXT;
          const line = clamp(snapped(points - boxLeft, inches), 0, most);
          return { value: line - indent, at: boxLeft + line, label: value(name, line) };
        },
        (next) => onIndents(kind === "right" ? { indentRight: next } : kind === "left" ? { indent: next } : { firstLine: next }),
      );
    };
    const marker = (kind: "left" | "first" | "right", at: number, title: string) => (
      <div
        key={kind}
        class={`docs-ruler-indent ${kind}`}
        style={{ left: `${at * PX}px` }}
        title={title}
        onPointerDown={(event) => dragIndent(event, kind)}
      />
    );
    markers.push(
      marker("first", boxLeft + indent + firstLine, t("docs.rulerFirstLine")),
      marker("left", boxLeft + indent, t("docs.rulerLeftIndent")),
      marker("right", boxRight - indentRight, t("docs.rulerRightIndent")),
    );
  }

  return (
    <div class="docs-ruler top" aria-hidden="true" ref={row}>
      <div class="docs-ruler-strip" style={{ left: `${place.offset}px`, width: `${width * PX}px` }}>
        <div class="docs-ruler-text" style={{ left: `${left * PX}px`, right: `${right * PX}px` }} />
        <Ticks length={width} origin={left} inches={inches} across />
        {editable && (
          <>
            <div
              class="docs-ruler-margin"
              style={{ left: `${left * PX}px` }}
              title={t("docs.rulerLeftMargin")}
              onPointerDown={(event) => dragMargin(event, "left")}
            />
            <div
              class="docs-ruler-margin"
              style={{ left: `${(width - right) * PX}px` }}
              title={t("docs.rulerRightMargin")}
              onPointerDown={(event) => dragMargin(event, "right")}
            />
          </>
        )}
        {markers}
      </div>
    </div>
  );
}

interface SideRulerProps extends RulerProps {
  view: EditorView;
}

/** A bar down the left edge of the window, as in Google Docs, the whole
 * length of the document, with the ruler in it beside the sheet with the
 * caret. It's left out where the page would cover it. */
export function SideRuler({ page, pageElement, inches, editable, onMargins, view }: SideRulerProps) {
  const [, height] = pagePoints(page);
  const [top, , bottom] = page.margins;
  // The sheet's top in the canvas, or null without room.
  const [sheetTop, setSheetTop] = useState<number | null>(null);
  useMeasure(() => {
    let next: number | null = null;
    if (pageElement.offsetLeft >= THICKNESS + 4) {
      const band = parseFloat(getComputedStyle(pageElement).getPropertyValue("--docs-band")) || 0;
      next = pageElement.offsetTop + sheetAt(view, view.state.selection.head) * (height * PX + band);
    }
    if (next !== sheetTop) setSheetTop(next);
  }, pageElement);
  if (sheetTop === null) return null;

  const unit = inches ? t("docs.unitInches") : t("docs.unitCentimeters");
  function dragMargin(event: PointerEvent, side: "top" | "bottom") {
    const name = t(side === "top" ? "docs.rulerTopMargin" : "docs.rulerBottomMargin");
    const other = side === "top" ? bottom : top;
    const most = Math.min(MOST_MARGIN, height - other - LEAST_PAGE);
    const origin = (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().top;
    drag(
      event,
      "y",
      pageElement,
      origin,
      (points) => {
        const margin = clamp(snapped(side === "top" ? points : height - points, inches), 0, most);
        return {
          value: margin,
          at: side === "top" ? margin : height - margin,
          label: t("docs.rulerValue", { name, value: fromPoints(margin, inches), unit }),
        };
      },
      (margin) => {
        const margins = [...page.margins] as Margins;
        margins[side === "top" ? 0 : 2] = margin;
        onMargins(margins);
      },
    );
  }

  return (
    <div class="docs-ruler-bar" aria-hidden="true">
      <div class="docs-ruler side" style={{ top: `${sheetTop}px`, height: `${height * PX}px` }}>
        <div class="docs-ruler-text" style={{ top: `${top * PX}px`, bottom: `${bottom * PX}px` }} />
        <Ticks length={height} origin={top} inches={inches} across={false} />
        {editable && (
          <>
            <div
              class="docs-ruler-margin"
              style={{ top: `${top * PX}px` }}
              title={t("docs.rulerTopMargin")}
              onPointerDown={(event) => dragMargin(event, "top")}
            />
            <div
              class="docs-ruler-margin"
              style={{ top: `${(height - bottom) * PX}px` }}
              title={t("docs.rulerBottomMargin")}
              onPointerDown={(event) => dragMargin(event, "bottom")}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** The marks and numbers, drawn along the ruler. */
function Ticks({ length, origin, inches, across }: { length: number; origin: number; inches: boolean; across: boolean }) {
  const size = length * PX;
  const lengths = { major: 9, mid: 6, minor: 3 };
  return (
    <svg
      class="docs-ruler-ticks"
      width={across ? size : THICKNESS}
      height={across ? THICKNESS : size}
      viewBox={across ? `0 0 ${size} ${THICKNESS}` : `0 0 ${THICKNESS} ${size}`}
    >
      {rulerTicks(length, origin, inches).map((tick) => {
        const at = Math.round(tick.at * PX) + 0.5;
        if (tick.label !== null) {
          return across ? (
            <text key={tick.at} x={at} y={THICKNESS / 2} text-anchor="middle" dominant-baseline="central">
              {tick.label}
            </text>
          ) : (
            <text key={tick.at} x={THICKNESS / 2} y={at} text-anchor="middle" dominant-baseline="central">
              {tick.label}
            </text>
          );
        }
        const reach = lengths[tick.size];
        return across ? (
          <line key={tick.at} x1={at} x2={at} y1={THICKNESS - reach} y2={THICKNESS} />
        ) : (
          <line key={tick.at} y1={at} y2={at} x1={THICKNESS - reach} x2={THICKNESS} />
        );
      })}
    </svg>
  );
}

/** Runs `measure` after every render, when the window or the page changes
 * size, and when the page's box moves inside the canvas, such as when the
 * outline or comments open. */
function useMeasure(measure: () => void, pageElement: HTMLElement) {
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => latest.current());
  useEffect(() => {
    const again = () => latest.current();
    const watcher = new ResizeObserver(again);
    watcher.observe(pageElement);
    if (pageElement.parentElement) watcher.observe(pageElement.parentElement);
    addEventListener("resize", again);
    return () => {
      watcher.disconnect();
      removeEventListener("resize", again);
    };
  }, [pageElement]);
}

/** The left and right of the box the paragraph's indents count from, in
 * points from the paper's left edge: the page's text, or a table cell, a
 * quote, or a header. */
function paragraphBox(view: EditorView | null, pageLeft: number): [number, number] | null {
  if (!view) return null;
  const $from = view.state.selection.$from;
  if (!$from.parent.isTextblock || $from.depth === 0) return null;
  const dom = view.nodeDOM($from.before());
  if (!(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  const style = getComputedStyle(dom);
  const boxLeft = rect.left - (parseFloat(style.marginLeft) || 0) - pageLeft;
  const boxRight = rect.right + (parseFloat(style.marginRight) || 0) - pageLeft;
  // To a hundredth of a point, so the box doesn't shift by rounding.
  return [Math.round((boxLeft / PX) * 100) / 100, Math.round((boxRight / PX) * 100) / 100];
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), Math.max(least, most));
}

/** Where a drag would put something: its value, its place along the
 * ruler in points, and what the tip says. */
interface Spot {
  value: number;
  at: number;
  label: string;
}

/** Follows the pointer from `event` along one axis, `origin` being the
 * paper's edge in the window, with a guide line over the page and a tip
 * saying the length, and hands `done` the last value unless Escape
 * canceled it or nothing moved. */
function drag(
  event: PointerEvent,
  axis: "x" | "y",
  pageElement: HTMLElement,
  origin: number,
  spot: (points: number) => Spot,
  done: (value: number) => void,
) {
  if (event.button !== 0) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  const guide = document.createElement("div");
  guide.className = `docs-ruler-guide ${axis}`;
  const tip = document.createElement("div");
  tip.className = "docs-ruler-tip";
  document.body.append(guide, tip);
  document.documentElement.classList.add(axis === "x" ? "docs-ruler-dragging-x" : "docs-ruler-dragging-y");
  const where = (moved: PointerEvent) => spot(((axis === "x" ? moved.clientX : moved.clientY) - origin) / PX);
  const start = where(event);
  let last = start;
  const show = (at: Spot, moved: PointerEvent) => {
    last = at;
    const client = origin + at.at * PX;
    tip.textContent = at.label;
    if (axis === "x") {
      const bottom = handle.closest(".docs-ruler")!.getBoundingClientRect().bottom;
      guide.style.left = `${client}px`;
      guide.style.top = `${bottom}px`;
      tip.style.left = `${client}px`;
      tip.style.top = `${bottom + 6}px`;
    } else {
      const page = pageElement.getBoundingClientRect();
      guide.style.top = `${client}px`;
      guide.style.left = `${page.left}px`;
      guide.style.width = `${page.width}px`;
      tip.style.top = `${client + 8}px`;
      tip.style.left = `${moved.clientX + 16}px`;
    }
  };
  show(start, event);
  let canceled = false;
  const move = (moved: PointerEvent) => show(where(moved), moved);
  const key = (pressed: KeyboardEvent) => {
    if (pressed.key !== "Escape") return;
    pressed.preventDefault();
    pressed.stopPropagation();
    canceled = true;
    finish();
  };
  const finish = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", finish);
    handle.removeEventListener("pointercancel", cancel);
    removeEventListener("keydown", key, true);
    guide.remove();
    tip.remove();
    document.documentElement.classList.remove("docs-ruler-dragging-x", "docs-ruler-dragging-y");
    if (!canceled && Math.abs(last.value - start.value) > 0.01) done(last.value);
  };
  const cancel = () => {
    canceled = true;
    finish();
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", cancel);
  addEventListener("keydown", key, true);
}
