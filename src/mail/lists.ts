// What Mail's lists are, and what their rows say, apart from how they're
// drawn.

import { getLocale } from "../i18n.ts";
import { type Find, findQuery, NOTHING, readFind } from "./finding.ts";
import {
  type Change,
  type Conversation,
  type ListName,
  type Mailbox,
  type Role,
  type Tab,
  TABS,
  type Writer,
} from "./mail-api.ts";

/** A page of Mail: one of its lists, and the conversation open in it. */
export interface MailView {
  /** For the search page, the list it looks in. */
  list: ListName;
  /** Whether the list is a label, whose name in the API is its ID. */
  label: boolean;
  /** Whether that label is the Inbox of an account elsewhere. */
  account?: boolean;
  /** For the Inbox, the tab it shows. Null in the address for Primary,
   * and while there are no tabs. */
  tab?: Tab | null;
  open: string | null;
  /** Whether it's the search page, and what the list is narrowed to. */
  search: boolean;
  find: Find;
}

/** A list, without what's open in it. */
export type ListView = Pick<MailView, "list" | "label"> & Partial<Pick<MailView, "search" | "find" | "tab">>;

const LISTS: readonly string[] = ["inbox", "starred", "snoozed", "sent", "drafts", "scheduled", "archive", "spam", "trash"];

/** The tabs with an address of their own: Primary's is the Inbox's. */
const TAB_PATHS: readonly string[] = TABS.filter((tab) => tab !== "primary");

/** The page at `path`, such as `/mail/archive/{conversation}`,
 * `/mail/label/{label}`, or `/mail/search`, with what the address's query
 * narrows it to, or null if it isn't one of Mail's. */
export function viewOf(path: string, query = ""): MailView | null {
  const parts = path.split("/").filter((part) => part !== "");
  if (parts[0] !== "mail") return null;
  const find = readFind(query, false);
  if (parts.length === 1) return { list: "inbox", label: false, open: null, search: false, find };
  if (parts[1] === "label" && parts[2]) {
    return parts.length <= 4 ? { list: parts[2], label: true, open: parts[3] ?? null, search: false, find } : null;
  }
  if (parts.length > 3) return null;
  if (TAB_PATHS.includes(parts[1]!)) {
    return { list: "inbox", label: false, tab: parts[1] as Tab, open: parts[2] ?? null, search: false, find };
  }
  if (parts[1] === "search") {
    const asked = readFind(query, true);
    return { list: asked.in || "all", label: false, open: parts[2] ?? null, search: true, find: asked };
  }
  if (!LISTS.includes(parts[1]!)) return null;
  return { list: parts[1]!, label: false, open: parts[2] ?? null, search: false, find };
}

/** The address of a list, or of a conversation open in it. */
export function viewPath(view: ListView, open: string | null = null): string {
  const list = view.search
    ? "/mail/search"
    : view.label
      ? `/mail/label/${view.list}`
      : view.list === "inbox" && view.tab && view.tab !== "primary"
        ? `/mail/${view.tab}`
        : view.list === "inbox" && !open
          ? "/mail/"
          : `/mail/${view.list}`;
  return `${open ? `${list}/${open}` : list}${findQuery(view.find ?? NOTHING)}`;
}

/** What tells a list from every other, narrowed as it is. */
export function listKey(view: ListView): string {
  return viewPath({ ...view, label: view.label && !view.search });
}

/** The search page for `find`. */
export function searchPath(find: Partial<Find>): string {
  return viewPath({ list: "all", label: false, search: true, find: { ...NOTHING, ...find } });
}

/** The list a mailbox opens. */
export function listOf(mailbox: Mailbox): Pick<MailView, "list" | "label"> {
  return mailbox.role ? { list: mailbox.role, label: false } : { list: mailbox.id, label: true };
}

/** Whether a change takes conversations out of the list they were chosen
 * in, so their rows can go before the server says so. For "tab", `label`
 * is the tab. Snoozing keeps labels and what the reader sent. */
export function leavesList(view: Pick<MailView, "list" | "label" | "tab" | "account">, change: Change, label?: string): boolean {
  const { list } = view;
  switch (change) {
    case "tab":
      return list === "inbox" && !!view.tab && view.tab !== label;
    case "archive":
      return list === "inbox" || list === "snoozed" || !!view.account;
    case "inbox":
      return list === "archive" || list === "snoozed" || list === "spam" || list === "trash";
    case "snooze":
      return list === "inbox" || list === "archive" || !!view.account;
    case "trash":
    case "delete":
      return true;
    // The reader's own messages stay in Sent and Drafts.
    case "spam":
      return list !== "sent" && list !== "drafts" && list !== "scheduled";
    case "restore":
      return list === "spam" || list === "trash";
    case "move":
      return list !== label && !["sent", "drafts", "starred", "scheduled"].includes(list);
    case "unlabel":
      return list === label;
    default:
      return false;
  }
}

/** The page as it shows with these tabs: the Inbox in its tab, Primary
 * unless the address names one that's shown, or with no tab while tabs
 * are off. */
export function inTab(view: MailView, shown: readonly Tab[]): MailView {
  if (view.list !== "inbox" || view.label || view.search) return view;
  if (shown.length === 0) return { ...view, tab: null };
  return { ...view, tab: view.tab && shown.includes(view.tab) ? view.tab : "primary" };
}

/** Who a conversation is from, for choosing a tab for their mail: the
 * last one in it who isn't the reader. */
export function senderOf(row: Pick<Conversation, "people">): string | null {
  return row.people.findLast((person) => !person.me && person.address !== "")?.address ?? null;
}

/** A row as it'll be after a change that leaves it where it is. For
 * "snooze", `label` is when it comes back. */
export function afterChange(row: Conversation, change: Change, label?: string): Conversation {
  switch (change) {
    case "read":
    case "unread":
      return {
        ...row,
        unread: change === "unread",
        people: change === "read" ? row.people.map((person) => ({ ...person, unread: false })) : row.people,
      };
    case "star":
    case "unstar":
      return { ...row, starred: change === "star" };
    case "archive":
    case "inbox": {
      const { snoozed: _, ...rest } = row;
      return { ...rest, inbox: change === "inbox" };
    }
    case "snooze":
      return label ? { ...row, inbox: false, snoozed: label } : row;
    case "label":
    case "move":
      return label && !row.labels.includes(label) ? { ...row, labels: [...row.labels, label] } : row;
    case "unlabel":
      return { ...row, labels: row.labels.filter((other) => other !== label) };
    default:
      return row;
  }
}

/** The last part of a label's name, such as "Bills" of "House/Bills". */
export function shortName(name: string): string {
  return name.slice(name.lastIndexOf("/") + 1);
}

/** How many labels a label is nested in. */
export function depthOf(name: string): number {
  return name.split("/").length - 1;
}

/** What a label inside `parent` is called, or one at the top. */
export function nestedName(parent: string | null, name: string): string {
  return parent === null ? name : `${parent}/${name}`;
}

/** Labels in the order a tree shows them: each before the ones inside it,
 * and by name as people read them. */
export function labelTree(mailboxes: readonly Mailbox[]): Mailbox[] {
  const compare = new Intl.Collator(getLocale(), { numeric: true, sensitivity: "base" }).compare;
  return mailboxes
    .filter((mailbox) => mailbox.role === null && !mailbox.account)
    .sort((a, b) => {
      const [left, right] = [a.name.split("/"), b.name.split("/")];
      for (let at = 0; at < Math.min(left.length, right.length); at += 1) {
        const order = compare(left[at]!, right[at]!);
        if (order !== 0) return order;
      }
      return left.length - right.length;
    });
}

/** The Inboxes of the reader's accounts elsewhere, by address. */
export function accountInboxes(mailboxes: readonly Mailbox[]): Mailbox[] {
  return mailboxes.filter((mailbox) => mailbox.account).sort((a, b) => a.account!.localeCompare(b.account!));
}

/** The label and the ones nested in it. */
export function withNested(mailboxes: readonly Mailbox[], label: Mailbox): Mailbox[] {
  const inside = `${label.name.toLowerCase()}/`;
  return mailboxes.filter(
    (other) => other.id === label.id || (other.role === null && other.name.toLowerCase().startsWith(inside)),
  );
}

export function mailboxOf(mailboxes: readonly Mailbox[], role: Role): Mailbox | undefined {
  return mailboxes.find((mailbox) => mailbox.role === role);
}

/** A name for a list row, where several share the room: just the first
 * one, unless it's an address. */
function firstName(name: string): string {
  if (name.includes("@")) return name.slice(0, name.indexOf("@"));
  // "Park, Lee" is written last name first.
  const [last, first] = name.split(", ", 2);
  return (first ?? last!).split(/\s+/)[0]!;
}

/** Who wrote in a conversation, for its row: everyone while they're few,
 * then the first and the last two, with null for the ones between. Someone
 * on their own has their whole name. */
export function writerNames(
  people: readonly Writer[],
  me: string,
  unknown: string,
): ({ name: string; unread: boolean } | null)[] {
  const alone = people.length === 1;
  const shown = people.map((person) => ({
    name: person.me ? me : person.name === "" ? unknown : alone ? person.name : firstName(person.name),
    unread: person.unread,
  }));
  return shown.length > 3 ? [shown[0]!, null, ...shown.slice(-2)] : shown;
}

/** When a message arrived, as a list shows it: a time today, a day this
 * year, and a whole date before that. */
export function listDate(at: string | Date, now: Date): string {
  const when = new Date(at);
  const options: Intl.DateTimeFormatOptions =
    when.toDateString() === now.toDateString()
      ? { timeStyle: "short" }
      : when.getFullYear() === now.getFullYear()
        ? { month: "short", day: "numeric" }
        : { dateStyle: "medium" };
  return new Intl.DateTimeFormat(getLocale(), options).format(when);
}

/** One of the eight caret colors, always the same for an address, for the
 * circle around someone's initial. */
export function colorOf(address: string): number {
  // FNV-1a, whose top bits differ even for names at one server.
  let hash = 0x811c9dc5;
  for (const char of address.toLowerCase()) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  return hash >>> 29;
}
