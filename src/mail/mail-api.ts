// Mail's API (decision 44), as the server's `/api/mail` has it.

import { api, send } from "../api.ts";
import { type Find, findParams } from "./finding.ts";

/** The mailboxes everyone has. */
export type Role = "inbox" | "snoozed" | "drafts" | "sent" | "archive" | "spam" | "trash";

/** A mailbox everyone has, or a label. */
export interface Mailbox {
  id: string;
  /** Null for a label. */
  role: Role | null;
  /** A label nested in another has both names, such as "House/Bills". */
  name: string;
  /** Unread conversations, or for Drafts, how many there are. */
  count: number;
  /** For the Inbox of an account elsewhere, its address. */
  account?: string;
}

/** An inbox tab. */
export type Tab = "primary" | "promotions" | "social" | "updates" | "forums";

/** Every tab, in the order they show. */
export const TABS: readonly Tab[] = ["primary", "promotions", "social", "updates", "forums"];

export interface Mailboxes {
  /** Inbox and the rest, then labels by name. With tabs, the Inbox counts
   * Primary's unread. */
  mailboxes: Mailbox[];
  /** How many days messages stay in Trash and Spam. */
  trash_days: number;
  tabs: {
    /** The tabs shown besides Primary. None: tabs are off. */
    shown: Tab[];
    /** How many conversations in each have unread mail. */
    unread: Partial<Record<Tab, number>>;
  };
  /** How many messages wait until a time their writer chose. */
  scheduled: number;
}

/** A list's name in the API: a role, "starred", "all" for everything but
 * Trash and Spam, "scheduled" for messages waiting to be sent, or a label's
 * ID. */
export type ListName = string;

/** Someone who wrote in a conversation. */
export interface Writer {
  name: string;
  address: string;
  me: boolean;
  unread: boolean;
}

/** A conversation, as a row in a list. */
export interface Conversation {
  /** The conversation's, or with each message on its own row, the
   * message's. */
  id: string;
  /** With each message on its own row, its conversation. */
  thread?: string;
  subject: string;
  /** Who wrote in it, in the order they first did. */
  people: Writer[];
  /** In Sent and Drafts, who the newest message there is to. */
  to: string[];
  messages: number;
  preview: string;
  at: string;
  unread: boolean;
  starred: boolean;
  attachments: boolean;
  draft: boolean;
  /** The draft, when that's all there is to it, unless it's waiting to be
   * sent. */
  draft_id: string | null;
  /** When its soonest message waiting to be sent goes. */
  scheduled?: string;
  /** While it's snoozed, when it comes back. */
  snoozed?: string;
  labels: string[];
  /** Whether any of it is in Inbox. */
  inbox: boolean;
  /** What a search found in it. */
  found?: {
    /** The newest message that has everything asked for. */
    message: string;
    /** Its text around the words, unless the row shows them anyway. */
    line?: { text: string; matched: boolean }[];
  };
}

export interface Person {
  name: string | null;
  address: string;
}

export interface Attachment {
  part: number;
  name: string | null;
  content_type: string;
  size: number;
}

/** A message in an open conversation. */
export interface Message {
  id: string;
  reading: "waiting" | "done" | "failed";
  from: Person | null;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  reply_to: Person[];
  /** When the sender says they sent it, in seconds since 1970. */
  sent_at: number | null;
  received_at: string;
  size: number;
  preview: string;
  attachments: Attachment[];
  me: boolean;
  unread: boolean;
  starred: boolean;
  draft: boolean;
  /** Who it hasn't reached yet, of the people it was sent to. */
  undelivered: Undelivered[];
  /** Whether it came from another server that failed the checks of where
   * mail comes from, so it may not be from who it says. */
  failed_checks: boolean;
  /** Whether the spam filter put it in Spam. */
  filtered: boolean;
  /** Whether its pictures from the internet show without asking, since the
   * reader always sees them from its sender. */
  pictures: boolean;
  version: number;
  /** The address of the account elsewhere it came through, which an answer
   * goes from. */
  account?: string;
  /** Another of the reader's addresses here that it came to, such as an
   * alias, which an answer goes from. */
  answer_from?: string;
  /** For a draft waiting until a time its writer chose, when it goes. */
  send_at?: string;
}

/** Someone a sent message hasn't reached. */
export interface Undelivered extends Person {
  /** Why: their storage here is full, this server has a problem, their
   * mail server can't be reached, or it answered something. */
  why: "full" | "problem" | "unreachable" | "said" | "insecure" | "relay";
  /** What their mail server answered. */
  said?: string;
  /** When Accordion stops trying. */
  until: string;
}

export interface OpenConversation {
  id: string;
  subject: string;
  labels: string[];
  inbox: boolean;
  /** While it's snoozed, when it comes back. */
  snoozed?: string;
  /** Oldest first. */
  messages: Message[];
}

/** What can be done with conversations or messages. */
export type Change =
  | "read"
  | "unread"
  | "star"
  | "unstar"
  | "archive"
  | "inbox"
  | "trash"
  | "spam"
  | "restore"
  | "label"
  | "unlabel"
  | "move"
  | "tab"
  | "snooze"
  | "delete";

/** How messages were before a change, for undoing it. */
export interface Undoable {
  was: unknown[];
}

export function loadMailboxes(): Promise<Mailboxes> {
  return api("GET", "/api/mail/mailboxes");
}

/** A page of a list, newest first, after the page before's `next`, with
 * what's in `find`. */
export function loadConversations(
  list: ListName,
  find: Find,
  after: string | null = null,
  tab: Tab | null = null,
  single = false,
): Promise<{ conversations: Conversation[]; next: string | null; single: boolean }> {
  const query = new URLSearchParams([
    ["in", list],
    ...findParams(find),
    ...(after ? [["after", after]] : []),
    ...(tab ? [["tab", tab]] : []),
    ...(single ? [["single", "true"]] : []),
  ]);
  return api("GET", `/api/mail/conversations?${query}`);
}

/** An open conversation, or with `single`, the message `id` on its own. */
export function loadConversation(id: string, list: ListName, single = false): Promise<OpenConversation> {
  const query = new URLSearchParams([["in", list], ...(single ? [["single", "true"]] : [])]);
  return api("GET", `/api/mail/conversations/${encodeURIComponent(id)}?${query}`);
}

/** Changes whole conversations, or single messages, chosen in `list`. For
 * "tab", `label` is the tab they move to, and for "snooze", the time they
 * come back. */
export function makeChange(
  list: ListName,
  chosen: { conversations: readonly string[] } | { messages: readonly string[] },
  change: Change,
  label?: string,
): Promise<Undoable> {
  const target = change === "tab" ? { tab: label } : change === "snooze" ? { until: label } : { label };
  return api("POST", "/api/mail/changes", { in: list, ...chosen, change, ...target });
}

export function undoChange(undo: Undoable): Promise<void> {
  return api("POST", "/api/mail/changes/undo", undo);
}

export function emptyList(list: "trash" | "spam"): Promise<void> {
  return api("DELETE", `/api/mail/${list}`);
}

export function makeLabel(name: string): Promise<{ id: string }> {
  return api("POST", "/api/mail/labels", { name });
}

export function renameLabel(id: string, name: string): Promise<void> {
  return api("PATCH", `/api/mail/labels/${id}`, { name });
}

export function deleteLabel(id: string): Promise<void> {
  return api("DELETE", `/api/mail/labels/${id}`);
}

/** Where a message's text is, as a page for a frame, with its pictures from
 * the internet if `pictures`. The server fetches those. */
export function pagePath(message: Pick<Message, "id" | "version">, pictures = false): string {
  return `/api/mail/messages/${message.id}/page?v=${message.version}${pictures ? "&pictures=1" : ""}`;
}

/** Always shows pictures from `address`. */
export function addPictureSender(address: string): Promise<void> {
  return api("POST", "/api/mail/picture-senders", { address });
}

export function removePictureSender(address: string): Promise<void> {
  return api("DELETE", `/api/mail/picture-senders/${encodeURIComponent(address)}`);
}

/** How much the reader's spam filter has learned. */
export interface Filter {
  spam: number;
  good: number;
  /** Whether it moves messages yet. */
  ready: boolean;
  /** How many of each it needs first. */
  needs_spam: number;
  needs_good: number;
}

/** Each person's inbox tabs. */
export interface TabSettings {
  /** The tabs shown besides Primary. None: tabs are off. */
  shown: Tab[];
  /** Senders whose mail always goes to one tab. */
  senders: { address: string; tab: Tab }[];
  /** How many messages of each tab the sorter learned. */
  learned: Partial<Record<Tab, number>>;
  /** Whether it sorts yet, rather than the headers alone. */
  ready: boolean;
}

/** Where an account's mail is, and how to sign in. */
export interface Servers {
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  username: string;
}

/** A mail service Mail knows. */
export interface Provider {
  id: string;
  name: string;
  /** Where its app passwords are made, if Mail knows. */
  app_passwords: string | null;
}

/** One of the reader's accounts elsewhere. */
export interface Account {
  id: string;
  address: string;
  name: string | null;
  provider: Provider | null;
  servers: Servers;
  inbox: string;
  added_at: string;
  fetched_at: string | null;
  brought: number;
  /** Whether some of the mail that was already there is still to come. */
  catching_up: boolean;
  too_large: number;
  problem: string | null;
  /** Whether the problem is the password. */
  signed_out: boolean;
}

/** What Mail makes of an address before it's added. */
export interface Guess {
  provider: Provider | null;
  servers: Servers;
}

export function guessAccount(address: string): Promise<Guess> {
  return api("GET", `/api/mail/accounts/guess?address=${encodeURIComponent(address)}`);
}

export function addAccount(address: string, password: string, servers: Servers | null): Promise<{ id: string }> {
  return api("POST", "/api/mail/accounts", { address, password, servers });
}

export function changeAccountPassword(id: string, password: string): Promise<void> {
  return api("PATCH", `/api/mail/accounts/${id}`, { password });
}

export function removeAccount(id: string): Promise<void> {
  return api("DELETE", `/api/mail/accounts/${id}`);
}

/** The reader's own addresses here. */
export interface Aliases {
  /** What their messages come from. */
  address: string;
  aliases: string[];
  /** The domains an alias can be at, the main one first. */
  domains: string[];
  /** Groups' addresses that reach them. */
  groups: { address: string; name: string }[];
  /** The domains whose mail for addresses nobody has reaches them. */
  catch_all: string[];
  limit: number;
}

export function addAlias(address: string): Promise<void> {
  return api("POST", "/api/mail/aliases", { address });
}

export function removeAlias(address: string): Promise<void> {
  return api("DELETE", `/api/mail/aliases/${encodeURIComponent(address)}`);
}

// Rules.

/** Which messages a rule is for. Each part that's filled in has to match,
 * the words as search takes them. */
export interface RuleConditions {
  /** Names or addresses, separated by commas, any of which will do. */
  from: string;
  to: string;
  subject: string;
  words: string;
  /** Words it doesn't have anywhere. */
  without: string;
  /** Only with files attached. */
  files: boolean;
}

/** What a rule does with a message. */
export interface RuleActions {
  archive: boolean;
  read: boolean;
  star: boolean;
  label: string | null;
  tab: Tab | null;
  trash: boolean;
  /** Out of Spam, when the filter put it there. */
  not_spam: boolean;
  forward: string | null;
}

export interface Rule {
  id: string;
  name: string;
  on: boolean;
  when: RuleConditions;
  then: RuleActions;
  /** Whether the rules after it leave its messages alone. */
  stop: boolean;
}

export type NewRule = Omit<Rule, "id">;

/** An address rules can forward to. */
export interface Forward {
  address: string;
  /** One on another server confirms with a code first. */
  confirmed: boolean;
  /** When the code was sent, while it hasn't confirmed. */
  asked_at: string | null;
}

export interface Rules {
  /** In the order they run. */
  rules: Rule[];
  forwards: Forward[];
  limit: number;
  forward_limit: number;
}

export function addRule(rule: NewRule): Promise<Rule> {
  return api("POST", "/api/mail/rules", rule);
}

export function saveRule(id: string, rule: NewRule): Promise<Rule> {
  return api("PUT", `/api/mail/rules/${id}`, rule);
}

export function removeRule(id: string): Promise<void> {
  return api("DELETE", `/api/mail/rules/${id}`);
}

/** Puts every rule in a new order. */
export function orderRules(ids: readonly string[]): Promise<void> {
  return api("PUT", "/api/mail/rules/order", { rules: ids });
}

/** Does what a rule says to the mail already here. `was` is null when too
 * many messages changed to undo. */
export function runRule(id: string): Promise<{ matched: number; was: unknown[] | null }> {
  return api("POST", `/api/mail/rules/${id}/run`);
}

export function addForward(address: string): Promise<Forward> {
  return api("POST", "/api/mail/forwards", { address });
}

export function confirmForward(address: string, code: string): Promise<void> {
  return api("POST", `/api/mail/forwards/${encodeURIComponent(address)}/confirm`, { code });
}

export function removeForward(address: string): Promise<void> {
  return api("DELETE", `/api/mail/forwards/${encodeURIComponent(address)}`);
}

/** Has an account looked at now, rather than in a few minutes. */
export function fetchAccount(id: string): Promise<void> {
  return api("POST", `/api/mail/accounts/${id}/fetch`);
}

export function showTabs(shown: readonly Tab[]): Promise<void> {
  return api("PUT", "/api/mail/tabs", { shown });
}

/** Sends mail from `address` to `tab` from now on. */
export function setSenderTab(address: string, tab: Tab): Promise<void> {
  return api("PUT", `/api/mail/tabs/senders/${encodeURIComponent(address)}`, { tab });
}

export function removeSenderTab(address: string): Promise<void> {
  return api("DELETE", `/api/mail/tabs/senders/${encodeURIComponent(address)}`);
}

/** Forgets what the inbox's sorter learned. */
export function startTabsOver(): Promise<void> {
  return api("DELETE", "/api/mail/tabs/learned");
}

/** Forgets what the spam filter learned. */
export function startFilterOver(): Promise<void> {
  return api("DELETE", "/api/mail/filter");
}

/** Where the whole message downloads from, as it arrived. */
export function originalPath(message: string): string {
  return `/api/mail/messages/${message}/original`;
}

export function partPath(message: string, part: number, show = false): string {
  return `/api/mail/messages/${message}/parts/${part}${show ? "?show=1" : ""}`;
}

/** Keeps an attachment in My Drive. */
export function saveToDrive(message: string, part: number): Promise<{ id: string; name: string }> {
  return api("POST", `/api/mail/messages/${message}/parts/${part}/save`);
}

// Writing.

/** What someone wrote so far. */
export interface DraftText {
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  /** The text as a page, and on its own. */
  html: string;
  text: string;
  answers: Answers | null;
  /** The address it goes from, when it's one of the reader's accounts
   * elsewhere. */
  from?: string | null;
  /** Whether the signature for its address goes under the text when it's
   * sent. */
  sign?: boolean;
}

/** The message a draft answers. */
export interface Answers {
  message: string;
  how: "reply" | "forward";
  /** What stands over the quoted message. */
  intro: string;
  /** Whether it's quoted under the text. */
  quote: boolean;
}

export interface DraftFile {
  number: number;
  name: string;
  content_type: string;
  size: number;
  /** Whether it's a picture in the text, which shows it by its ID. */
  inline: boolean;
  content_id: string;
}

export interface Draft extends DraftText {
  id: string;
  conversation: string;
  version: number;
  files: DraftFile[];
  /** Why it wasn't sent when it was due, until it's changed. */
  problem?: string;
}

export function makeDraft(text: DraftText): Promise<Draft> {
  return api("POST", "/api/mail/drafts", text);
}

export function loadDraft(id: string): Promise<Draft> {
  return api("GET", `/api/mail/drafts/${id}`);
}

export function saveDraft(id: string, version: number, text: DraftText): Promise<{ version: number }> {
  return api("PUT", `/api/mail/drafts/${id}`, { version, ...text });
}

/** Deletes a draft for good, for one that's empty again. */
export function dropDraft(id: string): Promise<void> {
  return api("DELETE", `/api/mail/drafts/${id}`);
}

/** What sending a draft did. */
export interface Sent {
  conversation: string;
  /** When it goes, for one that waits: while it can be undone, or until
   * the time chosen. */
  send_at?: string;
}

/** Sends a draft, or with `at`, has it wait until then. */
export function sendDraft(id: string, version: number, at?: Date): Promise<Sent> {
  return api("POST", `/api/mail/drafts/${id}/send`, at ? { version, at: at.toISOString() } : { version });
}

/** Makes a message that's waiting to be sent a draft again. */
export function cancelSend(id: string): Promise<Draft> {
  return api("POST", `/api/mail/drafts/${id}/cancel`);
}

/** How someone writes. */
export interface Writing {
  /** How long a sent message waits in case it's undone. 0 sends at once. */
  undo_seconds: number;
  /** Whether answers get the signature, as new messages do. */
  sign_answers: boolean;
  undo_choices: number[];
  /** By address: "" for the reader's own here. */
  signatures: Record<string, string>;
}

/** How the reader's Mail looks, in every browser they use. */
export interface Look {
  /** Each message on its own row, rather than conversations. */
  single: boolean;
  /** Where an open conversation shows on a wide screen: in place of the
   * list, beside it, or under it. */
  pane: "off" | "right" | "below";
  /** How big the window for writing starts. */
  writing: "window" | "full";
}

export function loadLook(): Promise<Look> {
  return api("GET", "/api/mail/view");
}

export function saveLook(look: Look): Promise<void> {
  return api("PUT", "/api/mail/view", look);
}

export function loadWriting(): Promise<Writing> {
  return api("GET", "/api/mail/writing");
}

export function saveWriting(writing: { undo_seconds: number; sign_answers: boolean }): Promise<void> {
  return api("PUT", "/api/mail/writing", writing);
}

/** Sets the signature for the reader's own address, or with `address`, an
 * account elsewhere's. Empty takes it away. */
export function saveSignature(address: string | null, text: string): Promise<void> {
  return api("PUT", "/api/mail/writing/signature", { address, text });
}

/** Adds a file to a draft: an attachment, or a picture for the text. */
export function addFile(draft: string, file: File, inline: boolean): Promise<DraftFile> {
  const name = encodeURIComponent(file.name || "Picture");
  return send("POST", `/api/mail/drafts/${draft}/files?name=${name}${inline ? "&inline=1" : ""}`, {
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
}

export function addFromDrive(draft: string, items: readonly string[]): Promise<DraftFile[]> {
  return api("POST", `/api/mail/drafts/${draft}/files/drive`, { items });
}

export function removeFile(draft: string, number: number): Promise<void> {
  return api("DELETE", `/api/mail/drafts/${draft}/files/${number}`);
}
