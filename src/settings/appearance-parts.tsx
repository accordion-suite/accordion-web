// Pieces of Appearance that the welcome shows too (decision 39): each
// style's drawing and name, and each color's name.

import type { Color, Style } from "../shell/appearance.ts";

export const STYLE_NAMES = {
  bubble: ["appearance.bubble", "appearance.bubbleHint"],
  slate: ["appearance.slate", "appearance.slateHint"],
} as const satisfies Record<Style, readonly [string, string]>;

export const COLOR_NAMES = {
  blue: "appearance.blue",
  purple: "appearance.purple",
  teal: "appearance.teal",
  green: "appearance.green",
  orange: "appearance.orange",
  red: "appearance.red",
  pink: "appearance.pink",
  graphite: "appearance.graphite",
} as const satisfies Record<Color, string>;

/** A small drawing of the style: a search box, the sidebar with its
 * chosen place, and a list with a selected row. */
export function StylePreview({ style }: { style: Style }) {
  return (
    <span class="style-preview" data-preview={style} aria-hidden="true">
      <i class="sp-search" />
      <span class="sp-side">
        <i class="sp-place sp-current" />
        <i class="sp-place" />
        <i class="sp-place" />
      </span>
      <span class="sp-panel">
        <i class="sp-row" />
        <i class="sp-row sp-selected" />
        <i class="sp-row" />
        <i class="sp-row" />
      </span>
    </span>
  );
}
