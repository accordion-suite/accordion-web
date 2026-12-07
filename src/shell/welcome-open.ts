// Opens the welcome again from Settings > Account, while the signed-in
// shell decides when it shows.

type Listener = () => void;

const listeners = new Set<Listener>();

/** Shows the welcome, as on the first sign-in. */
export function showWelcome(): void {
  for (const listener of listeners) listener();
}

/** Calls `listener` when someone asks to see the welcome. Returns a way to
 * stop. */
export function onShowWelcome(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
