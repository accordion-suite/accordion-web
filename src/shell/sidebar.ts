// Whether the sidebar is folded down to its icons on screens wide enough
// to show it (sidebar-toggle.tsx), kept on this device. One choice for
// every app, so moving from Drive to Mail keeps the page as wide. Phones
// slide the sidebar in over the page instead, which each frame handles.

import { useEffect, useState } from "preact/hooks";

const KEY = "accordion.sidebar";

const listeners = new Set<(collapsed: boolean) => void>();

export function savedSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(KEY) === "collapsed";
  } catch {
    return false;
  }
}

/** Sets the root's `data-sidebar`, which app.css reads. */
export function applySidebarCollapsed(collapsed: boolean): void {
  if (collapsed) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  for (const listener of listeners) listener(collapsed);
}

export function setSidebarCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(KEY, "collapsed");
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
  applySidebarCollapsed(collapsed);
}

/** Opens a folded sidebar, such as before a shortcut moves focus to a
 * folder in it. */
export function expandSidebar(): void {
  if (document.documentElement.dataset.sidebar) setSidebarCollapsed(false);
}

/** Whether the sidebar is folded away, kept up to date, also when another
 * tab changes it. */
export function useSidebarCollapsed(): boolean {
  const [collapsed, setCollapsed] = useState(() => document.documentElement.dataset.sidebar === "collapsed");
  useEffect(() => {
    listeners.add(setCollapsed);
    return () => {
      listeners.delete(setCollapsed);
    };
  }, []);
  return collapsed;
}

/** Follows a choice made in another tab. */
export function followOtherTabs(): void {
  addEventListener("storage", (event) => {
    if (event.key === KEY) applySidebarCollapsed(event.newValue === "collapsed");
  });
}
