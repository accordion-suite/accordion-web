// Files sent through a link that wait for review (decision 41). People who
// can add files to a folder see how many wait, at the top of its page, and
// review them in a dialog: download one to look at it, accept it into the
// folder, or delete it.

import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatMoment, formatSize, t } from "../i18n.ts";
import { Dialog, problemText } from "../shell/dialog.tsx";
import type { Item } from "./item.ts";
import { useDrive } from "./layout.tsx";
import { announceChange, useChanges } from "./store.ts";

export interface Held {
  id: string;
  name: string;
  size: number;
  /** The name they gave. */
  sender: string;
  created_at: string;
}

/** The line at the top of a folder's page when files wait for review in
 * it, with the dialog to review them. */
export function HeldLine({ folder }: { folder: Item }) {
  const [held, setHeld] = useState<Held[]>([]);
  const [reviewing, setReviewing] = useState(false);

  function load() {
    api<Held[]>("GET", `/api/drive/items/${folder.id}/held`).then(setHeld, () => setHeld([]));
  }

  useEffect(load, [folder.id]);
  useChanges(load, { folder: folder.id });

  if (held.length === 0 && !reviewing) return null;
  return (
    <>
      {held.length > 0 && (
        <div class="banner action-banner held-line">
          <p>{t("held.waiting", { count: held.length })}</p>
          <button type="button" class="secondary" onClick={() => setReviewing(true)}>
            {t("held.review")}
          </button>
        </div>
      )}
      {reviewing && (
        <ReviewDialog
          held={held}
          onChanged={load}
          onClose={() => {
            setReviewing(false);
            load();
          }}
        />
      )}
    </>
  );
}

function ReviewDialog({ held, onChanged, onClose }: { held: Held[]; onChanged: () => void; onClose: () => void }) {
  const drive = useDrive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function each(files: readonly Held[], accept: boolean) {
    setBusy(true);
    setError("");
    let done = 0;
    try {
      for (const file of files) {
        if (accept) await api("POST", `/api/drive/held/${file.id}/accept`);
        else await api("DELETE", `/api/drive/held/${file.id}`);
        done += 1;
      }
    } catch (problem) {
      setError(problemText(problem));
    }
    setBusy(false);
    if (done > 0) {
      announceChange();
      onChanged();
      drive.notify({
        message: accept ? t("held.accepted", { count: done }) : t("held.deleted", { count: done }),
      });
    }
    if (done === held.length) onClose();
  }

  return (
    <Dialog title={t("held.title")} class="held-dialog" onClose={onClose}>
      {held.length === 0 ? (
        <p class="hint">{t("held.none")}</p>
      ) : (
        <ul class="held-list">
          {held.map((file) => (
            <li key={file.id}>
              <span class="held-name">
                <a
                  href={`/api/drive/held/${file.id}/content`}
                  download={file.name}
                  title={t("held.download", { name: file.name })}
                >
                  {file.name}
                </a>
                <span class="hint">
                  {t("held.from", { name: file.sender, size: formatSize(file.size), when: formatMoment(file.created_at) })}
                </span>
              </span>
              <span class="held-buttons">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void each([file], true)}
                  aria-label={t("held.acceptNamed", { name: file.name })}
                >
                  {t("held.accept")}
                </button>
                <button
                  type="button"
                  class="secondary"
                  disabled={busy}
                  onClick={() => void each([file], false)}
                  aria-label={t("held.deleteNamed", { name: file.name })}
                >
                  {t("held.delete")}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        {held.length > 1 && (
          <>
            <button type="button" class="secondary" disabled={busy} onClick={() => void each(held, false)}>
              {t("held.deleteAll")}
            </button>
            <button type="button" disabled={busy} onClick={() => void each(held, true)}>
              {t("held.acceptAll")}
            </button>
          </>
        )}
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.close")}
        </button>
      </div>
    </Dialog>
  );
}
