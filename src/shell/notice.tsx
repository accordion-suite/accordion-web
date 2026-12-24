// Notices with Undo along the bottom of an app's pages, which Docs, Mail, and
// Settings use, and where a right-click menu opens.

import { useEffect, useState } from "preact/hooks";

import { CloseIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import type { MenuPlace } from "./menu.tsx";
import { followLink } from "./router.ts";

/** Where a right-click menu opens: at the pointer, or under what has focus
 * for the context menu key, which gives no position. */
export function menuAt(event: MouseEvent, holder: Element): { place: MenuPlace; byKeyboard: boolean } {
  const byKeyboard = !event.clientX && !event.clientY;
  return { place: byKeyboard ? { under: holder } : { x: event.clientX, y: event.clientY }, byKeyboard };
}

/** Something that just happened, such as a document moved to the trash,
 * with a way to undo it. */
export interface HomeNotice {
  text: string;
  problem?: boolean;
  undo?: () => Promise<unknown>;
  /** Where the notice leads, such as to a message that was sent. */
  link?: { label: string; href: string };
  /** Something more to do, such as doing the same from now on. */
  action?: { label: string; run: () => void };
  /** Stays until closed, or until whoever showed it takes it away. */
  lasting?: boolean;
}

export function HomeNoticeView({ notice, onClose }: { notice: HomeNotice; onClose: () => void }) {
  // Notices go after a while, as Drive's do.
  useEffect(() => {
    if (notice.lasting) return;
    const timer = window.setTimeout(onClose, 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div class={notice.problem ? "notice problem" : "notice"}>
      <span>{notice.text}</span>
      {notice.undo && (
        <button
          type="button"
          class="link notice-undo"
          onClick={() => {
            const undo = notice.undo!;
            onClose();
            void undo();
          }}
        >
          {t("drive.undo")}
        </button>
      )}
      {notice.action && (
        <button
          type="button"
          class="link notice-undo"
          onClick={() => {
            const action = notice.action!;
            onClose();
            action.run();
          }}
        >
          {notice.action.label}
        </button>
      )}
      {notice.link && (
        <a
          class="link notice-undo"
          href={notice.link.href}
          onClick={(event) => {
            followLink(event);
            onClose();
          }}
        >
          {notice.link.label}
        </a>
      )}
      <button type="button" class="icon-button" aria-label={t("dialog.close")} onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

// One notice at a time for pages that show them through `showNotice`, such
// as Settings' "Saved.", drawn by the frame's `NoticeArea` so the notice
// stays when the page that showed it goes.
let shown: HomeNotice | null = null;
const listeners = new Set<(notice: HomeNotice | null) => void>();

/** Shows a notice in the bubble at the bottom left, or takes it away. */
export function showNotice(notice: HomeNotice | null) {
  shown = notice;
  for (const listener of listeners) listener(notice);
}

/** Where `showNotice`'s notices appear. A frame draws one. */
export function NoticeArea() {
  const [notice, setNotice] = useState(shown);
  useEffect(() => {
    listeners.add(setNotice);
    return () => {
      listeners.delete(setNotice);
      // Leaving the frame leaves its notice behind.
      if (!listeners.size) shown = null;
    };
  }, []);
  return (
    <>
      <div class="notice-area" role="status">
        {notice && !notice.problem && <HomeNoticeView notice={notice} onClose={() => showNotice(null)} />}
      </div>
      <div class="notice-area" role="alert">
        {notice?.problem && <HomeNoticeView notice={notice} onClose={() => showNotice(null)} />}
      </div>
    </>
  );
}
