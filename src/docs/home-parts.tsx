// What Docs' home and a document's page share: making a copy, notices with
// Undo, and a document trashed from its page, which the home then tells of.
// Where a right-click menu opens is here too, for the home's parts.

import { useEffect, useState } from "preact/hooks";

import { NameDialog } from "../drive/dialogs.tsx";
import { CloseIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import type { MenuPlace } from "../shell/menu.tsx";
import { navigate } from "../shell/router.ts";
import { copyDocument, type DocumentInfo, documentPath } from "./docs-api.ts";

/** Where a right-click menu opens: at the pointer, or under what has focus
 * for the context menu key, which gives no position. */
export function menuAt(event: MouseEvent, holder: Element): { place: MenuPlace; byKeyboard: boolean } {
  const byKeyboard = !event.clientX && !event.clientY;
  return { place: byKeyboard ? { under: holder } : { x: event.clientX, y: event.clientY }, byKeyboard };
}

/** Makes a copy and opens it in a new tab, as Google Docs does. The tab
 * opens at once, while the press still lets a page open one, so `id` can
 * still be on its way, such as a draft's file being made. */
export async function copyAndOpen(id: string | Promise<string>, name: string, comments: boolean) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const made = await copyDocument(await id, name, comments);
    if (tab) tab.location.href = documentPath(made.id);
    else navigate(documentPath(made.id));
  } catch (problem) {
    tab?.close();
    throw problem;
  }
}

/** **Make a copy**: the copy's name, and whether its comments come too.
 * They're left out unless asked for, as in Google Docs. */
export function CopyDialog({
  name,
  onCopy,
  onClose,
}: {
  name: string;
  onCopy: (name: string, comments: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [comments, setComments] = useState(false);
  return (
    <NameDialog
      title={t("docs.copyTitle")}
      submit={t("docs.copySubmit")}
      initial={t("docs.copyName", { name })}
      file
      onSubmit={(copyName) => onCopy(copyName, comments)}
      onClose={onClose}
    >
      <label class="choice">
        <input type="checkbox" checked={comments} onChange={(event) => setComments(event.currentTarget.checked)} />
        {t("docs.copyComments")}
      </label>
    </NameDialog>
  );
}

/** A document just moved to the trash from its own page, which Docs' home
 * then tells of, with **Undo**. */
let trashedFromPage: DocumentInfo | null = null;

/** Notes that `document` went to the trash from its own page. */
export function trashedOnPage(document: DocumentInfo) {
  trashedFromPage = document;
}

/** The document trashed from its page, once. */
export function takeTrashedOnPage(): DocumentInfo | null {
  const document = trashedFromPage;
  trashedFromPage = null;
  return document;
}

/** Something that just happened, such as a document moved to the trash,
 * with a way to undo it. */
export interface HomeNotice {
  text: string;
  problem?: boolean;
  undo?: () => Promise<unknown>;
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
      <button type="button" class="icon-button" aria-label={t("dialog.close")} onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}
