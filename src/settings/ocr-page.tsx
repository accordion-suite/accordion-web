// Reading the words in scans and pictures so search finds them (decision
// 42), for everyone on the server. English comes with Tesseract; other
// languages download from Accordion's release. Admins only.

import { useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatSize, t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { languageName } from "./ocr-languages.ts";
import { LoadState, useLoad } from "./parts.tsx";

interface Ocr {
  on: boolean;
  /** The chosen languages' codes, the first tried first. */
  languages: string[];
  state: "off" | "preparing" | "ready" | "failed";
  done: number;
  total: number;
  problem: string | null;
  /** Why this server can't read pictures whatever the setting. */
  unavailable: string | null;
  /** Scans and pictures waiting to be read. */
  waiting: number;
  available: { code: string; size: number }[];
  max_languages: number;
}

/** English comes with Tesseract, so it downloads nothing. */
const BUILT_IN = "eng";

/** How often the page looks again while languages download or files wait. */
const WHILE_WORKING = 2000;

export function OcrPage() {
  const setting = useLoad<Ocr>(
    "/api/admin/ocr",
    WHILE_WORKING,
    (data) => data.on && (data.state === "preparing" || data.waiting > 0),
  );
  const [error, setError] = useState("");
  const data = setting.data;

  async function choose(on: boolean, languages: string[]) {
    setError("");
    try {
      setting.replace(await api<Ocr>("PUT", "/api/admin/ocr", { on, languages }));
      // Follows the download and the reading.
      void setting.reload();
    } catch (problem) {
      setError(problemText(problem));
    }
  }

  const sizeOf = (code: string) => data?.available.find((language) => language.code === code)?.size ?? 0;
  const byName = (a: string, b: string) => languageName(a).localeCompare(languageName(b));

  return (
    <SettingsPage title={t("settings.ocr")} intro={t("ocr.intro")}>
      <section class="settings-card">
        {data === null ? (
          <LoadState error={setting.error} />
        ) : (
          <>
            <div class="switch-row">
              <div>
                <h2 id="ocr-title">{t("ocr.switchTitle")}</h2>
                <p class="hint" id="ocr-hint">
                  {t("ocr.switchHint")}
                </p>
              </div>
              <input
                type="checkbox"
                role="switch"
                class="switch"
                aria-labelledby="ocr-title"
                aria-describedby="ocr-hint"
                checked={data.on}
                onChange={(event) => void choose(event.currentTarget.checked, data.languages)}
              />
            </div>
            {data.unavailable ? (
              <p class="hint" role="status">
                {t("ocr.unavailable", { reason: data.unavailable })}
              </p>
            ) : (
              data.on && <Progress data={data} onRetry={() => void choose(true, data.languages)} />
            )}
          </>
        )}
      </section>
      {data !== null && data.on && (
        <section class="settings-card">
          <h2 id="ocr-languages-title">{t("ocr.languagesTitle")}</h2>
          <p class="hint">{t("ocr.languagesHint")}</p>
          <ul class="ocr-languages" aria-labelledby="ocr-languages-title">
            {data.languages.map((code) => (
              <li key={code}>
                <span class="ocr-language-name">
                  {languageName(code)}
                  <span class="hint">
                    {code === BUILT_IN ? t("ocr.builtIn") : t("ocr.downloads", { size: formatSize(sizeOf(code)) })}
                  </span>
                </span>
                {data.languages.length > 1 && (
                  <button
                    type="button"
                    class="secondary"
                    aria-label={t("ocr.removeLanguage", { language: languageName(code) })}
                    onClick={() =>
                      void choose(
                        true,
                        data.languages.filter((chosen) => chosen !== code),
                      )
                    }
                  >
                    {t("ocr.remove")}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {data.languages.length < data.max_languages ? (
            <label class="ocr-add">
              <span>{t("ocr.addLanguage")}</span>
              <select
                value=""
                onChange={(event) => {
                  const code = event.currentTarget.value;
                  if (code) void choose(true, [...data.languages, code]);
                }}
              >
                <option value="">{t("ocr.chooseLanguage")}</option>
                {data.available
                  .map((language) => language.code)
                  .filter((code) => !data.languages.includes(code))
                  .sort(byName)
                  .map((code) => (
                    <option key={code} value={code}>
                      {languageName(code)}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <p class="hint">{t("ocr.atMost", { count: data.max_languages })}</p>
          )}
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

/** Where the languages are, and how many files wait. */
function Progress({ data, onRetry }: { data: Ocr; onRetry: () => void }) {
  if (data.state === "preparing") {
    // Copying English or checking languages already here has nothing to
    // count.
    if (data.total === 0 || data.done === 0) {
      return (
        <p class="hint" role="status">
          {t("ocr.checking")}
        </p>
      );
    }
    return (
      <div class="transcripts-progress" role="status">
        <progress max={data.total} value={data.done} aria-labelledby="ocr-downloading" />
        <p class="hint" id="ocr-downloading">
          {t("ocr.downloading", { done: formatSize(data.done), total: formatSize(data.total) })}
        </p>
      </div>
    );
  }
  if (data.state === "failed") {
    return (
      <div role="alert">
        <p class="error">{t("ocr.failed", { problem: data.problem ?? "" })}</p>
        <button type="button" class="secondary" onClick={onRetry}>
          {t("ocr.tryAgain")}
        </button>
      </div>
    );
  }
  return (
    <p class="hint" role="status">
      {data.waiting > 0 ? t("ocr.waiting", { count: data.waiting }) : t("ocr.ready")}
    </p>
  );
}
