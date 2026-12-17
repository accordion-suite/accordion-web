// The times Schedule send offers, and how a time a message goes reads.

import { getLocale, t } from "../i18n.ts";

/** One of the times offered. */
export interface ScheduleChoice {
  label: string;
  at: Date;
}

/** A day `days` after `from`'s, at `hour` o'clock there. */
function dayAt(from: Date, days: number, hour: number): Date {
  const at = new Date(from);
  at.setDate(at.getDate() + days);
  at.setHours(hour, 0, 0, 0);
  return at;
}

/** Tomorrow morning and afternoon, and Monday morning unless that's
 * tomorrow. */
export function scheduleChoices(now: Date): ScheduleChoice[] {
  const choices = [
    { label: t("mail.tomorrowMorning"), at: dayAt(now, 1, 8) },
    { label: t("mail.tomorrowAfternoon"), at: dayAt(now, 1, 13) },
  ];
  // Monday is day 1.
  const toMonday = (8 - now.getDay()) % 7 || 7;
  if (toMonday > 1) choices.push({ label: t("mail.mondayMorning"), at: dayAt(now, toMonday, 8) });
  return choices;
}

/** A time a message goes, such as "Tue, Dec 18, 8:00 AM", with the year
 * when it isn't this one. */
export function sendDate(at: string | Date, now = new Date()): string {
  const when = new Date(at);
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  if (when.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(getLocale(), options).format(when);
}
