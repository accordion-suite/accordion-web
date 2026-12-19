// How each person's Mail looks, as Outlook lets them choose: conversations
// or single messages, the reading pane, and how big writing starts. Kept
// on their account, so every browser follows. Changes save at once.

import { useState } from "preact/hooks";

import { t, type MessageKey } from "../i18n.ts";
import { changedLook, useLook } from "../mail/look.ts";
import { type Look, saveLook } from "../mail/mail-api.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { type Outcome, OutcomeLine } from "./parts.tsx";

type Choice<K extends keyof Look> = { value: Look[K]; label: MessageKey; hint: MessageKey };

const LISTS: Choice<"single">[] = [
  { value: false, label: "mailLayout.conversations", hint: "mailLayout.conversationsHint" },
  { value: true, label: "mailLayout.single", hint: "mailLayout.singleHint" },
];

const PANES: Choice<"pane">[] = [
  { value: "off", label: "mailLayout.paneOff", hint: "mailLayout.paneOffHint" },
  { value: "right", label: "mailLayout.paneRight", hint: "mailLayout.paneRightHint" },
  { value: "below", label: "mailLayout.paneBelow", hint: "mailLayout.paneBelowHint" },
];

const WRITING: Choice<"writing">[] = [
  { value: "window", label: "mailLayout.window", hint: "mailLayout.windowHint" },
  { value: "full", label: "mailLayout.full", hint: "mailLayout.fullHint" },
];

export function MailLayoutPage() {
  const look = useLook();
  const [outcome, setOutcome] = useState<Outcome>(null);

  async function choose(next: Look) {
    setOutcome(null);
    const before = look;
    // Shown at once, and put back if the server says no.
    changedLook(next);
    try {
      await saveLook(next);
      setOutcome({ done: t("mailLayout.saved") });
    } catch (problem) {
      if (before) changedLook(before);
      setOutcome({ problem: problemText(problem) });
    }
  }

  function group<K extends keyof Look>(key: K, title: MessageKey, choices: Choice<K>[], hint?: MessageKey) {
    if (!look) return null;
    return (
      <section class="settings-card">
        <fieldset class="choices">
          <legend>
            <h2>{t(title)}</h2>
          </legend>
          {hint && <p class="hint">{t(hint)}</p>}
          {choices.map((choice) => (
            <label class="choice" key={String(choice.value)}>
              <input
                type="radio"
                name={`mail-look-${key}`}
                checked={look[key] === choice.value}
                onChange={() => void choose({ ...look, [key]: choice.value })}
              />
              <span class="choice-text">
                {t(choice.label)}
                <span class="hint">{t(choice.hint)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>
    );
  }

  return (
    <SettingsPage title={t("settings.mailLayout")}>
      <OutcomeLine outcome={outcome} />
      {look === null ? (
        <p class="loading">{t("shell.loading")}</p>
      ) : (
        <>
          {group("single", "mailLayout.listTitle", LISTS)}
          {group("pane", "mailLayout.paneTitle", PANES, "mailLayout.paneHint")}
          {group("writing", "mailLayout.writingTitle", WRITING)}
        </>
      )}
    </SettingsPage>
  );
}
