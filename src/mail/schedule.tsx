// Choosing a time to send a message at or to snooze conversations until:
// the choices Gmail offers, or a date and time of the reader's own.

import { useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { Dialog, problemText } from "../shell/dialog.tsx";
import { type ScheduleChoice, sendDate } from "./schedule-times.ts";

/** The value of a date box for `at`, in the browser's time zone. */
function dateValue(at: Date): string {
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The latest a message or conversation can wait until, as the server
 * allows. */
function latest(now: Date): Date {
  return new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
}

/** Asks for a time, offering `offers`' choices first. `onSchedule` does
 * what it's for, named `confirm`; a problem it throws shows in the
 * dialog. */
export function ScheduleDialog({
  title,
  confirm,
  offers,
  onSchedule,
  onClose,
}: {
  title: string;
  confirm: string;
  offers: (now: Date) => ScheduleChoice[];
  onSchedule: (at: Date) => Promise<void>;
  onClose: () => void;
}) {
  const [now] = useState(() => new Date());
  const choices = offers(now);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState(() => dateValue(choices[0]!.at));
  const [time, setTime] = useState("08:00");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function schedule(at: Date) {
    if (!(at.getTime() > Date.now()) || at > latest(new Date())) {
      setProblem(t("mail.scheduleWhen"));
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await onSchedule(at);
    } catch (failed) {
      setBusy(false);
      setProblem(problemText(failed));
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      {picking ? (
        <form
          class="mail-schedule-pick"
          onSubmit={(event) => {
            event.preventDefault();
            void schedule(new Date(`${date}T${time}`));
          }}
        >
          <label>
            {t("mail.scheduleDate")}
            <input
              type="date"
              value={date}
              min={dateValue(now)}
              max={dateValue(latest(now))}
              required
              onInput={(event) => setDate(event.currentTarget.value)}
            />
          </label>
          <label>
            {t("mail.scheduleTime")}
            <input type="time" value={time} required onInput={(event) => setTime(event.currentTarget.value)} />
          </label>
          <p class="error" role="alert">
            {problem}
          </p>
          <div class="dialog-buttons">
            <button type="submit" disabled={busy}>
              {confirm}
            </button>
            <button type="button" class="secondary" onClick={() => setPicking(false)}>
              {t("mail.backToChoices")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <ul class="mail-schedule-choices">
            {choices.map((choice) => (
              <li key={choice.label}>
                <button type="button" class="mail-schedule-choice" disabled={busy} onClick={() => void schedule(choice.at)}>
                  <span>{choice.label}</span>
                  <small>{sendDate(choice.at, now)}</small>
                </button>
              </li>
            ))}
            <li>
              <button type="button" class="mail-schedule-choice" disabled={busy} onClick={() => setPicking(true)}>
                <span>{t("mail.pickDateTime")}</span>
              </button>
            </li>
          </ul>
          <p class="error" role="alert">
            {problem}
          </p>
          <div class="dialog-buttons">
            <button type="button" class="secondary" autofocus onClick={onClose}>
              {t("dialog.cancel")}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
