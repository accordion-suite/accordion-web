// Answering a message, as Gmail does: who a reply goes to, what it's
// called, and the line over the message it quotes.

import { formatMoment, t } from "../i18n.ts";
import type { Message, Person } from "./mail-api.ts";
import { type Directory, localPerson, withoutRepeats } from "./people.ts";

export type Answer = "reply" | "replyAll" | "forward";

/** `subject` with `prefix` in front, unless it has it already. */
export function answerSubject(subject: string, prefix: "Re" | "Fwd"): string {
  const has = prefix === "Re" ? /^re\s*:/i : /^(fwd?|fw)\s*:/i;
  return has.test(subject) ? subject : `${prefix}: ${subject}`.trim();
}

/** Who a reply to `message` goes to. The reader's own address is left out,
 * at whichever of the server's names, unless there's nobody else. */
export function answerPeople(message: Message, all: boolean, directory: Directory): { to: Person[]; cc: Person[] } {
  // The account it came through is the reader's too.
  const mine = (person: Person) =>
    (localPerson(person.address, directory)?.me ?? false) || person.address.toLowerCase() === message.account;
  const others = (people: readonly Person[]) => withoutRepeats(people).filter((person) => !mine(person));
  // Answering yourself goes on writing to the same people.
  const own = message.me || (message.from !== null && mine(message.from));
  const sender = message.reply_to.length > 0 ? message.reply_to : message.from ? [message.from] : [];
  const first = own ? (others(message.to).length > 0 ? others(message.to) : message.to) : sender;
  if (!all) return { to: withoutRepeats(own ? first : first.slice()), cc: [] };
  const to = withoutRepeats([...first, ...others(message.to)]);
  const there = new Set(to.map((person) => person.address.toLowerCase()));
  return { to, cc: others(message.cc).filter((person) => !there.has(person.address.toLowerCase())) };
}

/** Whether Reply all would reach anyone Reply wouldn't. */
export function hasOthers(message: Message, directory: Directory): boolean {
  const all = answerPeople(message, true, directory);
  return all.to.length + all.cc.length > answerPeople(message, false, directory).to.length;
}

function written(person: Person): string {
  return person.name ? `${person.name} <${person.address}>` : person.address;
}

/** What stands over the quoted message. */
export function introOf(message: Message, subject: string, how: "reply" | "forward"): string {
  const sent = message.sent_at === null ? Date.parse(message.received_at) : message.sent_at * 1000;
  const from = message.from ? written(message.from) : t("mail.unknown");
  if (how === "reply") return t("mail.wrote", { date: formatMoment(sent), name: from });
  const lines = [
    // Every mail program writes this line the same, and looks for it.
    "---------- Forwarded message ---------",
    `${t("mail.from")}: ${from}`,
    `${t("mail.date")}: ${formatMoment(sent)}`,
    `${t("mail.subject")}: ${subject}`,
  ];
  if (message.to.length > 0) lines.push(`${t("mail.toField")}: ${message.to.map(written).join(", ")}`);
  if (message.cc.length > 0) lines.push(`${t("mail.cc")}: ${message.cc.map(written).join(", ")}`);
  return lines.join("\n");
}
