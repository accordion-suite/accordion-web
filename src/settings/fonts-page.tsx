// The font pack (decision 43): about 2,100 more fonts for Docs, in parts by
// script, downloaded from Accordion's release. Latin comes whenever it's
// on. Admins only.

import { useState } from "preact/hooks";

import { api } from "../api.ts";
import { partName } from "../docs/font-parts.ts";
import { formatNumber, formatSize, t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, useLoad } from "./parts.tsx";

interface Pack {
  /** The parts chosen, with Latin, or none while it's off. */
  chosen: string[];
  ready: string[];
  state: "off" | "preparing" | "ready" | "failed";
  done: number;
  total: number;
  problem: string | null;
  parts: { id: string; always: boolean; size: number; fonts: number }[];
  /** How many fonts the pack has in all. */
  fonts: number;
}

/** How often the page looks again while parts download. */
const WHILE_WORKING = 2000;

export function FontsPage() {
  const setting = useLoad<Pack>("/api/docs/font-pack", WHILE_WORKING, (data) => data.state === "preparing");
  const [error, setError] = useState("");
  const data = setting.data;

  async function choose(parts: string[] | null) {
    setError("");
    try {
      setting.replace(await api<Pack>("PUT", "/api/docs/font-pack", { parts }));
      // Follows the download.
      void setting.reload();
    } catch (problem) {
      setError(problemText(problem));
    }
  }

  const on = (data?.chosen.length ?? 0) > 0;
  const always = data?.parts.filter((part) => part.always).map((part) => part.id) ?? [];
  const fonts = data?.fonts ?? 0;
  const total = data?.parts.filter((part) => data.chosen.includes(part.id)).reduce((sum, part) => sum + part.size, 0) ?? 0;

  return (
    <SettingsPage title={t("settings.fonts")} intro={t("fonts.intro")}>
      <section class="settings-card">
        {data === null ? (
          <LoadState error={setting.error} />
        ) : (
          <>
            <div class="switch-row">
              <div>
                <h2 id="fonts-title">{t("fonts.switchTitle")}</h2>
                <p class="hint" id="fonts-hint">
                  {t("fonts.switchHint", { count: formatNumber(fonts) })}
                </p>
              </div>
              <input
                type="checkbox"
                role="switch"
                class="switch"
                aria-labelledby="fonts-title"
                aria-describedby="fonts-hint"
                checked={on}
                onChange={(event) => void choose(event.currentTarget.checked ? always : null)}
              />
            </div>
            {on && <Progress data={data} total={total} onRetry={() => void choose(data.chosen)} />}
          </>
        )}
      </section>
      {data !== null && on && (
        <section class="settings-card">
          <h2 id="fonts-parts-title">{t("fonts.partsTitle")}</h2>
          <p class="hint">{t("fonts.partsHint")}</p>
          <ul class="fonts-parts" aria-labelledby="fonts-parts-title">
            {data.parts.map((part) => {
              const chosen = data.chosen.includes(part.id);
              return (
                <li key={part.id}>
                  <label class="choice">
                    <input
                      type="checkbox"
                      checked={chosen}
                      disabled={part.always}
                      onChange={(event) =>
                        void choose(
                          event.currentTarget.checked
                            ? [...data.chosen, part.id]
                            : data.chosen.filter((each) => each !== part.id),
                        )
                      }
                    />
                    <span class="choice-text">
                      <strong>{partName(part.id)}</strong>
                      <span class="hint">
                        {part.always
                          ? t("fonts.always", { count: formatNumber(part.fonts), size: formatSize(part.size) })
                          : t("fonts.part", { count: formatNumber(part.fonts), size: formatSize(part.size) })}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p class="hint">{t("fonts.total", { size: formatSize(total) })}</p>
        </section>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </SettingsPage>
  );
}

/** Where the chosen parts are. */
function Progress({ data, total, onRetry }: { data: Pack; total: number; onRetry: () => void }) {
  if (data.state === "preparing") {
    if (data.total === 0 || data.done === 0) {
      return (
        <p class="hint" role="status">
          {t("fonts.checking")}
        </p>
      );
    }
    return (
      <div class="transcripts-progress" role="status">
        <progress max={data.total} value={data.done} aria-labelledby="fonts-downloading" />
        <p class="hint" id="fonts-downloading">
          {t("fonts.downloading", { done: formatSize(data.done), total: formatSize(data.total) })}
        </p>
      </div>
    );
  }
  if (data.state === "failed") {
    return (
      <div role="alert">
        <p class="error">{t("fonts.failed", { problem: data.problem ?? "" })}</p>
        <button type="button" class="secondary" onClick={onRetry}>
          {t("fonts.tryAgain")}
        </button>
      </div>
    );
  }
  return (
    <p class="hint" role="status">
      {t("fonts.ready", { size: formatSize(total) })}
    </p>
  );
}
