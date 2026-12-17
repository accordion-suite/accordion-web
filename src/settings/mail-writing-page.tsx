// How each person writes: how long Send can be undone, and a signature for
// each address they send from. Undo and answers save as they change; a
// signature saves with its button.

import { useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { type Account, loadWriting, saveSignature, saveWriting, type Writing } from "../mail/mail-api.ts";
import type { Directory } from "../mail/people.ts";
import { wroteSettings } from "../mail/writing.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

export function MailWritingPage() {
  const writing = useLoad<Writing>("/api/mail/writing");
  const people = useLoad<Directory>("/api/mail/people");
  const accounts = useLoad<{ accounts: Account[] }>("/api/mail/accounts");
  const [outcome, setOutcome] = useState<Outcome>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setOutcome(null);
    try {
      await work();
      const now = await loadWriting();
      writing.replace(now);
      wroteSettings(now);
      setOutcome({ done });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  const data = writing.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailWriting")}>
        <LoadState error={writing.error} />
      </SettingsPage>
    );
  }
  const own = people.data?.people.find((person) => person.me)?.address ?? "";
  const addresses: { key: string; address: string | null; shown: string }[] = [
    { key: "", address: null, shown: own },
    ...(accounts.data?.accounts ?? []).map((account) => ({
      key: account.address,
      address: account.address,
      shown: account.address,
    })),
  ];

  return (
    <SettingsPage title={t("settings.mailWriting")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailWriting.undoTitle")}</h2>
        <label for="undo-seconds">{t("mailWriting.undoLabel")}</label>
        <select
          id="undo-seconds"
          class="short"
          value={String(data.undo_seconds)}
          onChange={(event) =>
            void run(
              () => saveWriting({ undo_seconds: Number(event.currentTarget.value), sign_answers: data.sign_answers }),
              t("mailWriting.saved"),
            )
          }
        >
          {data.undo_choices.map((seconds) => (
            <option key={seconds} value={String(seconds)}>
              {seconds === 0 ? t("mailWriting.undoOff") : t("mailWriting.seconds", { count: seconds })}
            </option>
          ))}
        </select>
      </section>
      <section class="settings-card">
        <h2>{t("mailWriting.signaturesTitle")}</h2>
        <p class="hint">{t("mailWriting.signaturesHint")}</p>
        {addresses.map((one) => (
          <SignatureEditor
            key={one.key}
            label={one.shown || t("mailWriting.yourAddress")}
            saved={data.signatures[one.key] ?? ""}
            onSave={(text) => run(() => saveSignature(one.address, text), t("mailWriting.signatureSaved"))}
          />
        ))}
        <div class="switch-row">
          <label for="sign-answers">{t("mailWriting.signAnswers")}</label>
          <input
            id="sign-answers"
            type="checkbox"
            role="switch"
            class="switch"
            checked={data.sign_answers}
            onChange={() =>
              void run(
                () => saveWriting({ undo_seconds: data.undo_seconds, sign_answers: !data.sign_answers }),
                t("mailWriting.saved"),
              )
            }
          />
        </div>
      </section>
    </SettingsPage>
  );
}

/** The signature for one address, saved with its button. */
function SignatureEditor({ label, saved, onSave }: { label: string; saved: string; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const id = `signature-${label}`;
  const changed = text.trim() !== saved.trim();
  return (
    <form
      class="mail-signature-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        await onSave(text);
        setBusy(false);
      }}
    >
      <label for={id}>{label}</label>
      <textarea id={id} rows={4} maxLength={10000} value={text} onInput={(event) => setText(event.currentTarget.value)} />
      <div class="form-buttons">
        <button type="submit" disabled={busy || !changed}>
          {t("mailWriting.saveSignature")}
        </button>
      </div>
    </form>
  );
}
