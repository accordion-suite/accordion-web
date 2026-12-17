// Each person's inbox tabs: which show besides Primary, how much the
// sorter has learned, and the senders whose mail always goes to one tab.
// Changes save as soon as they're made.

import { useState } from "preact/hooks";

import { t, type MessageKey } from "../i18n.ts";
import { removeSenderTab, showTabs, startTabsOver, type Tab, TABS, type TabSettings } from "../mail/mail-api.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

const NAMES: Readonly<Record<Tab, MessageKey>> = {
  primary: "mailTabs.primary",
  promotions: "mailTabs.promotions",
  social: "mailTabs.social",
  updates: "mailTabs.updates",
  forums: "mailTabs.forums",
};

const HINTS: Readonly<Record<Exclude<Tab, "primary">, MessageKey>> = {
  promotions: "mailTabs.promotionsHint",
  social: "mailTabs.socialHint",
  updates: "mailTabs.updatesHint",
  forums: "mailTabs.forumsHint",
};

export function MailTabsPage() {
  const tabs = useLoad<TabSettings>("/api/mail/tabs");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [startingOver, setStartingOver] = useState(false);

  async function run(work: () => Promise<unknown>, done: string) {
    setOutcome(null);
    try {
      await work();
      await tabs.reload();
      setOutcome({ done });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  const data = tabs.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailTabs")}>
        <LoadState error={tabs.error} />
      </SettingsPage>
    );
  }
  const learned = Object.values(data.learned).reduce((sum, count) => sum + (count ?? 0), 0);

  return (
    <SettingsPage title={t("settings.mailTabs")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailTabs.title")}</h2>
        <p class="hint">{t("mailTabs.hint")}</p>
        {TABS.filter((tab) => tab !== "primary").map((tab) => {
          const on = data.shown.includes(tab);
          return (
            <div class="switch-row mail-tab-switch" key={tab}>
              <div>
                <p class="mail-tab-switch-name" id={`tab-${tab}`}>
                  {t(NAMES[tab])}
                </p>
                <p class="hint" id={`tab-${tab}-hint`}>
                  {t(HINTS[tab as Exclude<Tab, "primary">])}
                </p>
              </div>
              <input
                type="checkbox"
                role="switch"
                class="switch"
                aria-labelledby={`tab-${tab}`}
                aria-describedby={`tab-${tab}-hint`}
                checked={on}
                onChange={() =>
                  void run(
                    () => showTabs(on ? data.shown.filter((other) => other !== tab) : [...data.shown, tab]),
                    t("mailTabs.saved"),
                  )
                }
              />
            </div>
          );
        })}
      </section>
      <section class="settings-card">
        <h2>{t("mailTabs.sortingTitle")}</h2>
        <p>{t("mailTabs.learned", { count: learned })}</p>
        <p class="hint">{data.ready ? t("mailTabs.ready") : t("mailTabs.notReady")}</p>
        {learned > 0 && (
          <div class="form-buttons">
            <button type="button" class="secondary" onClick={() => setStartingOver(true)}>
              {t("mailTabs.startOver")}
            </button>
          </div>
        )}
      </section>
      <section class="settings-card">
        <h2>{t("mailTabs.sendersTitle")}</h2>
        {data.senders.length === 0 ? (
          <p class="hint">{t("mailTabs.noSenders")}</p>
        ) : (
          <ul class="rows">
            {data.senders.map((sender) => (
              <li key={sender.address} class="row">
                <div class="row-text">
                  <strong>{sender.address}</strong>
                  <span class="hint">{t(NAMES[sender.tab])}</span>
                </div>
                <button
                  type="button"
                  class="secondary"
                  aria-label={t("mailTabs.removeSender", { address: sender.address })}
                  onClick={() =>
                    void run(() => removeSenderTab(sender.address), t("mailTabs.removed", { address: sender.address }))
                  }
                >
                  {t("mailTabs.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {startingOver && (
        <ConfirmDialog
          title={t("mailTabs.startOverTitle")}
          body={t("mailTabs.startOverBody")}
          confirm={t("mailTabs.startOver")}
          onConfirm={async () => {
            await startTabsOver();
            setStartingOver(false);
            await tabs.reload();
            setOutcome({ done: t("mailTabs.startedOver") });
          }}
          onClose={() => setStartingOver(false)}
        />
      )}
    </SettingsPage>
  );
}
