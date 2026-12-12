// The rulers' scale (ruler.tsx): marks every eighth of an inch or quarter
// of a centimeter, counted out from the margin both ways, as Google Docs
// counts them, and lengths dragged on it snapped to those marks.

/** CSS pixels to a point, as the page is drawn on computers. */
export const PX = 96 / 72;

const CM = 72 / 2.54;

/** The points between two marks. */
export function rulerStep(inches: boolean): number {
  return inches ? 9 : CM / 4;
}

export interface Tick {
  /** From the paper's edge, in points. */
  at: number;
  size: "major" | "mid" | "minor";
  /** Whole inches or centimeters from the margin, on major marks that
   * aren't at an end. */
  label: string | null;
}

/** How near an end, in points, a number doesn't fit. */
const EDGE = 4;

/** The marks along a ruler `length` points long whose margin is `origin`
 * points in. The margin itself has none. */
export function rulerTicks(length: number, origin: number, inches: boolean): Tick[] {
  const step = rulerStep(inches);
  const perUnit = inches ? 8 : 4;
  const ticks: Tick[] = [];
  const first = -Math.floor(origin / step + 1e-6);
  const last = Math.floor((length - origin) / step + 1e-6);
  for (let index = first; index <= last; index++) {
    if (index === 0) continue;
    const count = Math.abs(index);
    const size = count % perUnit === 0 ? "major" : count % (perUnit / 2) === 0 ? "mid" : "minor";
    const at = origin + index * step;
    // A number at either end would be cut in half there.
    const room = at >= EDGE && at <= length - EDGE;
    ticks.push({ at, size, label: size === "major" && room ? String(count / perUnit) : null });
  }
  return ticks;
}

/** `points` at the nearest mark, to a twentieth of a point, as the server
 * keeps lengths. */
export function snapped(points: number, inches: boolean): number {
  const step = rulerStep(inches);
  return Math.round(Math.round(points / step) * step * 20) / 20;
}
