// Each person's own spam filter and pictures: how much the filter has
// learned from what they marked, starting it over, and the senders whose
// pictures from the internet they always see.

import { useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { type Filter, removePictureSender, startFilterOver } from "../mail/mail-api.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

export function MailFilterPage() {
  const filter = useLoad<Filter>("/api/mail/filter");
  const senders = useLoad<string[]>("/api/mail/picture-senders");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [startingOver, setStartingOver] = useState(false);

  async function remove(sender: string) {
    setOutcome(null);
    try {
      await removePictureSender(sender);
      await senders.reload();
      setOutcome({ done: t("mailFilter.removed", { address: sender }) });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  return (
    <SettingsPage title={t("settings.mailFilter")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailFilter.title")}</h2>
        {filter.data === null ? (
          <LoadState error={filter.error} />
        ) : (
          <>
            <p>{t("mailFilter.learned", { spam: filter.data.spam, good: filter.data.good })}</p>
            <p class="hint">
              {filter.data.ready
                ? t("mailFilter.ready")
                : t("mailFilter.notReady", { spam: filter.data.needs_spam, good: filter.data.needs_good })}
            </p>
            {(filter.data.spam > 0 || filter.data.good > 0) && (
              <div class="form-buttons">
                <button type="button" class="secondary" onClick={() => setStartingOver(true)}>
                  {t("mailFilter.startOver")}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <section class="settings-card">
        <h2>{t("mailFilter.sendersTitle")}</h2>
        {senders.data === null ? (
          <LoadState error={senders.error} />
        ) : senders.data.length === 0 ? (
          <p class="hint">{t("mailFilter.noSenders")}</p>
        ) : (
          <ul class="rows">
            {senders.data.map((sender) => (
              <li key={sender} class="row">
                <div class="row-text">
                  <strong>{sender}</strong>
                </div>
                <button
                  type="button"
                  class="secondary"
                  aria-label={t("mailFilter.removeSender", { address: sender })}
                  onClick={() => void remove(sender)}
                >
                  {t("mailFilter.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {startingOver && (
        <ConfirmDialog
          title={t("mailFilter.startOverTitle")}
          body={t("mailFilter.startOverBody")}
          confirm={t("mailFilter.startOver")}
          onConfirm={async () => {
            await startFilterOver();
            setStartingOver(false);
            await filter.reload();
            setOutcome({ done: t("mailFilter.startedOver") });
          }}
          onClose={() => setStartingOver(false)}
        />
      )}
    </SettingsPage>
  );
}
