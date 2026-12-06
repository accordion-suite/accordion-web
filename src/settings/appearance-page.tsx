// Appearance: the style, color, and color vision, which follow the
// account, and light, dark, or the device's own setting, which stays with
// each device.

import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";
import { t } from "../i18n.ts";
import {
  type AccountAppearance,
  type Appearance,
  COLORS,
  type Color,
  STYLES,
  type Style,
  SWATCHES,
  VISIONS,
  type Vision,
  followAccount,
  onAccountAppearance,
  savedAccountAppearance,
  savedAppearance,
  setAppearance,
} from "../shell/appearance.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";

const CHOICES: readonly [Appearance, "appearance.light" | "appearance.dark" | "appearance.auto"][] = [
  ["light", "appearance.light"],
  ["dark", "appearance.dark"],
  ["auto", "appearance.auto"],
];

const STYLE_NAMES = {
  bubble: ["appearance.bubble", "appearance.bubbleHint"],
  slate: ["appearance.slate", "appearance.slateHint"],
} as const satisfies Record<Style, readonly [string, string]>;

const COLOR_NAMES = {
  blue: "appearance.blue",
  purple: "appearance.purple",
  teal: "appearance.teal",
  green: "appearance.green",
  orange: "appearance.orange",
  red: "appearance.red",
  pink: "appearance.pink",
  graphite: "appearance.graphite",
} as const satisfies Record<Color, string>;

const VISION_NAMES = {
  standard: ["appearance.standard", null],
  friendly: ["appearance.friendly", "appearance.friendlyHint"],
} as const satisfies Record<Vision, readonly [string, string | null]>;

export function AppearancePage() {
  const [chosen, setChosen] = useState(savedAppearance);
  const [account, setAccount] = useState(savedAccountAppearance);
  const [error, setError] = useState("");

  // A change on another device or tab shows here too.
  useEffect(() => onAccountAppearance(setAccount), []);

  async function choose(next: AccountAppearance) {
    const before = account;
    setError("");
    // Drawn at once; the server's answer follows.
    followAccount(next);
    try {
      followAccount(await api<AccountAppearance>("PUT", "/api/account/appearance", next));
    } catch (problem) {
      followAccount(before);
      setError(problemText(problem));
    }
  }

  return (
    <SettingsPage title={t("settings.appearance")}>
      <section class="settings-card">
        <h2 id="style-title">{t("appearance.style")}</h2>
        <p class="hint">{t("appearance.accountHint")}</p>
        <fieldset class="style-choices" aria-labelledby="style-title">
          {STYLES.map((style) => (
            <label key={style} class="style-choice">
              <StylePreview style={style} />
              <input
                type="radio"
                name="style"
                class="visually-hidden"
                checked={account.style === style}
                onChange={() => void choose({ ...account, style })}
              />
              <span class="choice-text">
                <strong>{t(STYLE_NAMES[style][0])}</strong>
                <span class="hint">{t(STYLE_NAMES[style][1])}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>
      <section class="settings-card">
        <h2 id="color-title">{t("appearance.color")}</h2>
        <fieldset class="color-choices" aria-labelledby="color-title">
          {COLORS.map((color) => (
            <label
              key={color}
              class="color-choice"
              style={{ "--swatch-light": SWATCHES[color][0], "--swatch-dark": SWATCHES[color][1] }}
            >
              <input
                type="radio"
                name="color"
                class="visually-hidden"
                checked={account.color === color}
                onChange={() => void choose({ ...account, color })}
              />
              <span class="color-dot" aria-hidden="true" />
              {t(COLOR_NAMES[color])}
            </label>
          ))}
        </fieldset>
      </section>
      <section class="settings-card">
        <h2 id="vision-title">{t("appearance.vision")}</h2>
        <fieldset class="choices" aria-labelledby="vision-title">
          {VISIONS.map((vision) => (
            <label key={vision} class="choice">
              <input
                type="radio"
                name="vision"
                checked={account.vision === vision}
                onChange={() => void choose({ ...account, vision })}
              />
              <span class="choice-text">
                <strong>{t(VISION_NAMES[vision][0])}</strong>
                {VISION_NAMES[vision][1] && <span class="hint">{t(VISION_NAMES[vision][1])}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      </section>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <section class="settings-card">
        <h2 id="theme-title">{t("appearance.theme")}</h2>
        <p class="hint">{t("appearance.intro")}</p>
        <fieldset class="choices" aria-labelledby="theme-title">
          {CHOICES.map(([value, label]) => (
            <label key={value} class="choice">
              <input
                type="radio"
                name="appearance"
                checked={chosen === value}
                onChange={() => {
                  setAppearance(value);
                  setChosen(value);
                }}
              />
              <span class="choice-text">
                <strong>{t(label)}</strong>
                {value === "auto" && <span class="hint">{t("appearance.autoHint")}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      </section>
    </SettingsPage>
  );
}

/** A small drawing of the style: a search box, the sidebar with its
 * chosen place, and a list with a selected row. */
function StylePreview({ style }: { style: Style }) {
  return (
    <span class="style-preview" data-preview={style} aria-hidden="true">
      <i class="sp-search" />
      <span class="sp-side">
        <i class="sp-place sp-current" />
        <i class="sp-place" />
        <i class="sp-place" />
      </span>
      <span class="sp-panel">
        <i class="sp-row" />
        <i class="sp-row sp-selected" />
        <i class="sp-row" />
        <i class="sp-row" />
      </span>
    </span>
  );
}
