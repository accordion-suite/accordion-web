/** Whether a key pressed at `target` is being typed, so it isn't a
 * shortcut. */
export function typing(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input:not([type=checkbox]), textarea, [contenteditable]") !== null;
}
