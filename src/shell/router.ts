// Moves between pages without reloading, using the address bar's path. The
// server answers every page's address with the same app (decision 13), so a
// reload or a shared link opens the same page.

import { useEffect, useState } from "preact/hooks";

const CHANGED = "accordion:navigate";

/** Goes to `path`, which can end in a query, such as "/drive/?file=abc".
 * `state` is kept with the new history entry, as `history.state`. */
export function navigate(path: string, options: { replace?: boolean; state?: unknown } = {}): void {
  const state = options.state ?? null;
  if (options.replace) {
    history.replaceState(state, "", path);
  } else {
    history.pushState(state, "", path);
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Calls `changed` whenever the address changes, by a link in the app or by
 * the browser's Back and Forward. Returns what stops it. */
export function onAddressChange(changed: () => void): () => void {
  window.addEventListener("popstate", changed);
  window.addEventListener(CHANGED, changed);
  return () => {
    window.removeEventListener("popstate", changed);
    window.removeEventListener(CHANGED, changed);
  };
}

/** The current path, such as "/drive/", updated as it changes. */
export function usePath(): string {
  return useAddress(() => location.pathname);
}

/** A value from the address's query, such as the file Drive is showing,
 * updated as it changes. */
export function useQuery(name: string): string | null {
  return useAddress(() => new URLSearchParams(location.search).get(name));
}

/** The address's whole query, such as "?q=tax", for pages that read many
 * parts of it. */
export function useQueryString(): string {
  return useAddress(() => location.search);
}

function useAddress<T>(read: () => T): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const update = () => setValue(read);
    const stop = onAddressChange(update);
    // The address may have changed before this listened: a page's effects
    // run before the app's, so a redirect as the first page appears, such
    // as /settings/ to its first section, would go unseen.
    update();
    return stop;
  }, []);
  return value;
}

/** Handles a link's click inside the app, unless the reader asked for a new
 * tab or window. Use it as a link's onClick. */
export function followLink(event: MouseEvent): void {
  const link = event.currentTarget as HTMLAnchorElement;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  navigate(link.pathname + link.search);
}
