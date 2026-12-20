// The button at the bottom right of every app's sidebar that folds it down
// to a strip of icons, as Proton Drive's does, and opens it again
// (sidebar.ts keeps the choice). Phones slide the sidebar in instead, so
// it doesn't show there.

import { useEffect, useRef } from "preact/hooks";

import { CollapseIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { setSidebarCollapsed, useSidebarCollapsed } from "./sidebar.ts";

/** What gets a name on hover while only its icon shows. */
const NAMED = ".place, .new-button";

export function SidebarToggle() {
  const collapsed = useSidebarCollapsed();
  const foot = useRef<HTMLDivElement>(null);
  const label = t(collapsed ? "shell.expandSidebar" : "shell.collapseSidebar");

  // With only icons showing, each says its name on hover. Their text stays
  // in the page, so screen readers still hear it.
  useEffect(() => {
    const sidebar = foot.current?.closest(".sidebar");
    if (!sidebar) return;
    if (!collapsed) {
      for (const named of sidebar.querySelectorAll<HTMLElement>("[data-rail-title]")) {
        named.removeAttribute("title");
        delete named.dataset.railTitle;
      }
      return;
    }
    const name = (event: Event) => {
      const named = (event.target as Element).closest<HTMLElement>(NAMED);
      if (!named || (named.title && !named.dataset.railTitle)) return;
      // Leaves out counts, which have their own words for screen readers.
      const shown = [...named.childNodes]
        .filter((node) => !(node instanceof Element && node.matches(".place-count, .visually-hidden")))
        .map((node) => node.textContent ?? "")
        .join("")
        .trim();
      named.title = shown;
      named.dataset.railTitle = "";
    };
    sidebar.addEventListener("mouseover", name);
    return () => sidebar.removeEventListener("mouseover", name);
  }, [collapsed]);

  return (
    <div class="sidebar-foot" ref={foot}>
      <button
        type="button"
        class="icon-button sidebar-toggle"
        title={label}
        aria-label={label}
        aria-expanded={!collapsed}
        onClick={() => setSidebarCollapsed(!collapsed)}
      >
        <CollapseIcon />
      </button>
    </div>
  );
}
