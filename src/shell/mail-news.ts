// New mail, for the bell (decision 44). Mail says itself what's new, since
// it knows what's been read, so reading a message anywhere takes it out of
// the bell.

import { api, ApiError } from "../api.ts";
import { t } from "../i18n.ts";

/** A conversation with new messages in Inbox. */
export interface MailNews {
  conversation: string;
  /** Its new messages, newest first. */
  messages: string[];
  from: { name: string | null; address: string } | null;
  subject: string;
  preview: string;
  at: string;
  /** Whether the bell has been opened since the newest came. */
  seen: boolean;
}

/** What's new, newest first, or null when Mail is off. */
export async function loadMailNews(): Promise<MailNews[] | null> {
  try {
    return await api<MailNews[]>("GET", "/api/mail/bell");
  } catch (problem) {
    if (problem instanceof ApiError && problem.status === 404) return null;
    throw problem;
  }
}

const messagesOf = (news: readonly MailNews[]) => ({ messages: news.flatMap((one) => one.messages) });

export function mailSeen(news: readonly MailNews[]): Promise<void> {
  return api("POST", "/api/mail/bell/seen", messagesOf(news));
}

/** Takes conversations out of the bell. Their messages stay unread. */
export function removeMailNews(news: readonly MailNews[]): Promise<void> {
  return api("POST", "/api/mail/bell/remove", messagesOf(news));
}

export function mailNewsLink(news: MailNews): string {
  return `/mail/inbox/${news.conversation}`;
}

/** Who new mail is from, and how many messages there are. */
export function mailNewsText(news: MailNews): string {
  const name = news.from?.name || news.from?.address || t("events.someone");
  return news.messages.length > 1 ? t("notify.mailFrom", { name, count: news.messages.length }) : name;
}
