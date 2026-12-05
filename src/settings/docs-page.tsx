// Docs' settings: whether Docs' home shows Start a new document, as Google
// Docs' Display recent templates on home screens. It saves as soon as it
// changes, and follows the reader to every device.

import { useEffect, useState } from "preact/hooks";

import { changeSettings, type DocsSettings, loadSettings } from "../docs/docs-api.ts";
import { rememberShown } from "../docs/templates.tsx";
import { t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine } from "./parts.tsx";

export function DocsPage() {
  const [settings, setSettings] = useState<DocsSettings | null>(null);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    loadSettings().then(setSettings, (problem: unknown) => setError(problemText(problem)));
  }, []);

  async function showTemplates(show: boolean) {
    setOutcome(null);
    try {
      const saved = await changeSettings({ show_templates: show });
      rememberShown(saved.show_templates);
      setSettings(saved);
      setOutcome({ done: t("docsSettings.saved") });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  if (!settings) {
    return (
      <SettingsPage title={t("settings.docsGeneral")}>
        <LoadState error={error} />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title={t("settings.docsGeneral")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <div class="switch-row">
          <div>
            <h2 id="templates-title">{t("docsSettings.templatesTitle")}</h2>
            <p class="hint" id="templates-hint">
              {t("docsSettings.templatesHint")}
            </p>
          </div>
          <input
            type="checkbox"
            role="switch"
            class="switch"
            aria-labelledby="templates-title"
            aria-describedby="templates-hint"
            checked={settings.show_templates}
            onChange={(event) => void showTemplates(event.currentTarget.checked)}
          />
        </div>
      </section>
    </SettingsPage>
  );
}
