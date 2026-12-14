// The bell in the top bar: what the reader should hear about, such as a
// folder shared with them, or someone adding files to one they shared
// (decision 18). It loads again when the server says the reader's
// notifications changed (decision 19), and when the page comes back into
// view. Opening it clears the count, and each notification stays
// highlighted until it's selected. Each can be removed, or all of them at
// once. A reminder from Notes can be snoozed or finished from here, and
// shows as the device's own notification too, once the person allows it.
// New mail comes from Mail itself, in among the rest, and is shown by the
// device the same way.

import { useEffect, useRef, useState } from "preact/hooks";

import { ApiError, api } from "../api.ts";
import { CloseIcon, Icon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { detail, noteName, type Notification, notificationLink, notificationText, type Notifications, when } from "./events.ts";
import { finishReminder, snoozeReminder } from "../notes/notes-api.ts";
import { useLive } from "./live.ts";
import { loadMailNews, type MailNews, mailNewsLink, mailNewsText, mailSeen, removeMailNews } from "./mail-news.ts";
import { followLink, navigate } from "./router.ts";

/** Reminders this tab already showed as the device's notifications. */
const announced = new Set<number>();

/** How recently a reminder must have rung to show as the device's
 * notification, so opening the app later doesn't bring up old ones. */
const ANNOUNCE_WITHIN_MS = 10 * 60 * 1000;

/** Shows reminders that just rang as the device's own notifications, if
 * the person allowed them. Every open tab tries, and the shared tag means
 * the device shows each once. */
function announce(notifications: Notification[], me: string) {
  if (typeof window.Notification === "undefined" || window.Notification.permission !== "granted") return;
  for (const notification of notifications) {
    if (notification.action !== "reminder_due" || notification.seen || announced.has(notification.id)) continue;
    announced.add(notification.id);
    if (Date.now() - Date.parse(notification.at) > ANNOUNCE_WITHIN_MS) continue;
    const shown = new window.Notification(notificationText(notification, me), {
      tag: `accordion-reminder-${notification.id}`,
    });
    shown.onclick = () => {
      window.focus();
      navigate(notificationLink(notification));
      shown.close();
    };
  }
}

/** Mail this tab already showed as the device's notifications. */
const announcedMail = new Set<string>();

/** The same for new mail, unless Mail is in front of the reader, which
 * shows it as it comes. */
function announceMail(news: readonly MailNews[]) {
  if (typeof window.Notification === "undefined" || window.Notification.permission !== "granted") return;
  const reading = document.visibilityState === "visible" && location.pathname.startsWith("/mail");
  for (const one of news) {
    const newest = one.messages[0];
    if (!newest || one.seen || announcedMail.has(newest)) continue;
    announcedMail.add(newest);
    if (reading || Date.now() - Date.parse(one.at) > ANNOUNCE_WITHIN_MS) continue;
    const shown = new window.Notification(mailNewsText(one), {
      body: one.subject || t("notify.mailNoSubject"),
      tag: `accordion-mail-${newest}`,
    });
    shown.onclick = () => {
      window.focus();
      navigate(mailNewsLink(one));
      shown.close();
    };
  }
}

const BellIcon = () => (
  <Icon>
    <path
      d="M12 2.5a1.5 1.5 0 0 0-1.5 1.5v.7A6.5 6.5 0 0 0 5.5 11v4.3l-1.8 2.2a.9.9 0 0 0 .7 1.5h15.2a.9.9 0 0 0 .7-1.5l-1.8-2.2V11a6.5 6.5 0 0 0-5-6.3V4A1.5 1.5 0 0 0 12 2.5m0 4.1a4.5 4.5 0 0 1 4.5 4.4v5h-9v-5A4.5 4.5 0 0 1 12 6.6M9.6 20a2.4 2.4 0 0 0 4.8 0z"
      fill="currentColor"
      fill-rule="evenodd"
    />
  </Icon>
);

export function NotificationsButton({ me }: { me: string }) {
  const [data, setData] = useState<Notifications | null>(null);
  const [mail, setMail] = useState<MailNews[] | null>(null);
  // Without Drive and Mail, there's nothing to hear about, so the bell
  // goes.
  const [driveOn, setDriveOn] = useState(true);
  const [mailOn, setMailOn] = useState(true);
  const [canAsk, setCanAsk] = useState(
    () => typeof window.Notification !== "undefined" && window.Notification.permission === "default",
  );
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const holder = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  async function load(): Promise<Notifications | null> {
    try {
      const loaded = await api<Notifications>("GET", "/api/drive/notifications");
      setData(loaded);
      announce(loaded.notifications, me);
      setError("");
      return loaded;
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 404) setDriveOn(false);
      else setError(problem instanceof Error ? problem.message : t("error.problem"));
      return null;
    }
  }

  async function loadMail(): Promise<MailNews[] | null> {
    try {
      const loaded = await loadMailNews();
      setMail(loaded);
      setMailOn(loaded !== null);
      if (loaded) announceMail(loaded);
      return loaded;
    } catch {
      // What it showed stays, until the next time.
      return null;
    }
  }

  useEffect(() => {
    void load();
    void loadMail();
    const shown = () => {
      if (document.visibilityState !== "visible") return;
      void load();
      void loadMail();
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, []);
  useLive("notifications", () => {
    void load();
    void loadMail();
  });
  // Reading or moving mail takes it out of the bell.
  useLive("mail", () => void loadMail());

  // Closes on Escape, or a press outside the list.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!holder.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  /** Opening the list sees everything in it, which clears the count. Each
   * one stays highlighted until it's selected. */
  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    void loadMail().then((loaded) => {
      const fresh = (loaded ?? mail ?? []).filter((one) => !one.seen);
      if (fresh.length === 0) return;
      void mailSeen(fresh).catch(() => undefined);
      setMail((now) => now && now.map((one) => ({ ...one, seen: true })));
    });
    const loaded = (await load()) ?? data;
    const newest = loaded?.notifications[0];
    if (loaded && newest && loaded.new > 0) {
      await api("POST", "/api/drive/notifications/seen", { up_to: newest.id }).catch(() => undefined);
      setData({ ...loaded, new: 0, notifications: loaded.notifications.map((each) => ({ ...each, seen: true })) });
    }
  }

  function select(chosen: Notification) {
    setOpen(false);
    if (chosen.read || !data) return;
    // Sent without waiting, so going to what it's about isn't held up.
    void api("POST", "/api/drive/notifications/read", { ids: chosen.ids }).catch(() => undefined);
    setData({
      ...data,
      notifications: data.notifications.map((each) => (each.id === chosen.id ? { ...each, read: true } : each)),
    });
  }

  async function remove(chosen: Notification) {
    if (!data) return;
    const before = data;
    setData({ ...data, notifications: data.notifications.filter((each) => each.id !== chosen.id) });
    try {
      await api("POST", "/api/drive/notifications/remove", { ids: chosen.ids });
    } catch (problem) {
      setData(before);
      setError(problem instanceof Error ? problem.message : t("error.problem"));
    }
  }

  /** Snoozes or finishes a reminder, then takes its notification away,
   * since it rings again when it's due. */
  async function remind(chosen: Notification, action: "snooze" | "done") {
    const id = chosen.item?.id;
    if (!id) return;
    try {
      if (action === "snooze") await snoozeReminder(id, new Date(Date.now() + 60 * 60 * 1000));
      else await finishReminder(id);
      await remove(chosen);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : t("error.problem"));
    }
  }

  async function removeMail(chosen: readonly MailNews[]) {
    if (!mail || chosen.length === 0) return;
    const before = mail;
    setMail(mail.filter((one) => !chosen.includes(one)));
    try {
      await removeMailNews(chosen);
    } catch (problem) {
      setMail(before);
      setError(problem instanceof Error ? problem.message : t("error.problem"));
    }
  }

  async function clearAll() {
    void removeMail(mail ?? []);
    button.current?.focus();
    const newest = data?.notifications[0];
    if (!data || !newest) return;
    const before = data;
    setData({ ...data, notifications: [] });
    try {
      await api("DELETE", `/api/drive/notifications?up_to=${newest.id}`);
    } catch (problem) {
      setData(before);
      setError(problem instanceof Error ? problem.message : t("error.problem"));
    }
  }

  if (!driveOn && !mailOn) return null;
  const unseen = (data?.new ?? 0) + (mail ?? []).filter((one) => !one.seen).length;
  const entries: ({ at: string } & ({ mail: MailNews } | { notification: Notification }))[] = [
    ...(data?.notifications ?? []).map((notification) => ({ at: notification.at, notification })),
    ...(mail ?? []).map((one) => ({ at: one.at, mail: one })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const label = unseen > 0 ? t("notify.buttonUnread", { count: unseen }) : t("notify.button");
  return (
    <div class="notifications" ref={holder}>
      <button
        ref={button}
        type="button"
        class="icon-button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        aria-controls="notifications-panel"
        onClick={() => void toggle()}
      >
        <BellIcon />
        {unseen > 0 && (
          <span class="notifications-count" aria-hidden="true">
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </button>
      {open && (
        <section id="notifications-panel" class="notifications-panel" aria-labelledby="notifications-title">
          <div class="notifications-head">
            <h2 id="notifications-title">{t("notify.title")}</h2>
            {entries.length > 0 && (
              <button type="button" class="link" onClick={() => void clearAll()}>
                {t("notify.clearAll")}
              </button>
            )}
          </div>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          {entries.length === 0 && driveOn && data === null ? (
            !error && <p class="hint">{t("shell.loading")}</p>
          ) : entries.length === 0 ? (
            <p class="hint">{t("notify.none")}</p>
          ) : (
            <ul>
              {entries.map((entry) => {
                if ("mail" in entry) {
                  return (
                    <MailNewsItem
                      key={entry.mail.conversation}
                      news={entry.mail}
                      onFollow={() => setOpen(false)}
                      onRemove={() => void removeMail([entry.mail])}
                    />
                  );
                }
                const { notification } = entry;
                const level = detail(notification, "level");
                const name = notification.item ? noteName(notification.item.name) : "";
                const reminder = notification.action === "reminder_due" && notification.item !== null;
                // What a comment someone was told about says.
                const quote =
                  notification.action === "mentioned" || notification.action === "replied" ? detail(notification, "text") : null;
                return (
                  <li key={notification.id} class={notification.read ? undefined : "unread"}>
                    <a
                      href={notificationLink(notification)}
                      onClick={(event) => {
                        select(notification);
                        followLink(event);
                      }}
                    >
                      <span class="notification-text">{notificationText(notification, me)}</span>
                      {quote && <span class="notification-quote">{quote}</span>}
                      <span class="hint">
                        <time dateTime={notification.at}>{when(notification.at)}</time>
                        {level &&
                          ` · ${t(level === "manager" ? "notify.youCanManage" : level === "editor" ? "notify.youCanEdit" : level === "commenter" ? "notify.youCanComment" : "notify.youCanView")}`}
                      </span>
                    </a>
                    {reminder && (
                      <div class="notification-actions">
                        <button
                          type="button"
                          class="link"
                          aria-label={t("notify.snoozeHourFor", { name })}
                          onClick={() => void remind(notification, "snooze")}
                        >
                          {t("notify.snoozeHour")}
                        </button>
                        <button
                          type="button"
                          class="link"
                          aria-label={t("notify.reminderDoneFor", { name })}
                          onClick={() => void remind(notification, "done")}
                        >
                          {t("notify.reminderDone")}
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      class="icon-button"
                      aria-label={t("notify.remove", { text: notificationText(notification, me) })}
                      title={t("notify.removeShort")}
                      onClick={() => void remove(notification)}
                    >
                      <CloseIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {mailOn && mail && canAsk && (
            <button
              type="button"
              class="link notifications-ask"
              onClick={() => void window.Notification.requestPermission().then((answer) => setCanAsk(answer === "default"))}
            >
              {t("notify.mailOnDevice")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** New mail in one conversation. It goes once it's read. */
function MailNewsItem({ news, onFollow, onRemove }: { news: MailNews; onFollow: () => void; onRemove: () => void }) {
  const text = mailNewsText(news);
  return (
    <li class="unread">
      <a
        href={mailNewsLink(news)}
        onClick={(event) => {
          onFollow();
          followLink(event);
        }}
      >
        <span class="notification-text">{text}</span>
        <span class="notification-subject">{news.subject || t("notify.mailNoSubject")}</span>
        <span class="notification-quote">{news.preview}</span>
        <span class="hint">
          <time dateTime={news.at}>{when(news.at)}</time>
        </span>
      </a>
      <button
        type="button"
        class="icon-button"
        aria-label={t("notify.remove", { text })}
        title={t("notify.removeShort")}
        onClick={onRemove}
      >
        <CloseIcon />
      </button>
    </li>
  );
}
