// The server's General page: its name (decision 39), which everyone sees
// when they sign in and on the welcome.

import { useState } from "preact/hooks";

import { api, type Session } from "../api.ts";
import { t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { type Outcome, OutcomeLine } from "./parts.tsx";

export function GeneralPage({ session, onChanged }: { session: Session; onChanged: () => Promise<void> }) {
  const [name, setName] = useState(session.server_name ?? "");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setOutcome(null);
    try {
      const saved = await api<{ name: string }>("PUT", "/api/server/name", { name });
      setName(saved.name);
      await onChanged();
      setOutcome({ done: t("general.nameSaved") });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPage title={t("settings.serverGeneral")}>
      <section class="settings-card">
        <h2>{t("general.nameTitle")}</h2>
        <form onSubmit={submit} onInput={() => setOutcome(null)}>
          <label for="server-name">{t("general.name")}</label>
          <p class="hint">{t("general.nameHint")}</p>
          <input
            id="server-name"
            maxLength={50}
            autocomplete="off"
            placeholder={t("app.name")}
            required
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <OutcomeLine outcome={outcome} />
          <div class="form-buttons">
            <button type="submit" disabled={busy}>
              {t("general.saveName")}
            </button>
          </div>
        </form>
      </section>
    </SettingsPage>
  );
}
