// What a rule says, in a line each for which messages it's for and what it
// does, for the list of rules.

import "./messages.ts";

import { t, type MessageKey } from "../i18n.ts";
import type { NewRule, RuleActions, RuleConditions, Tab } from "../mail/mail-api.ts";

export const TAB_NAMES: Readonly<Record<Tab, MessageKey>> = {
  primary: "mailTabs.primary",
  promotions: "mailTabs.promotions",
  social: "mailTabs.social",
  updates: "mailTabs.updates",
  forums: "mailTabs.forums",
};

/** A rule with nothing in it yet, or for mail from `from`. */
export function emptyRule(from = ""): NewRule {
  return {
    name: from,
    on: true,
    when: { from, to: "", subject: "", words: "", without: "", files: false },
    then: {
      archive: false,
      read: false,
      star: false,
      label: null,
      tab: null,
      trash: false,
      not_spam: false,
      forward: null,
    },
    stop: false,
  };
}

/** Which messages a rule is for, such as "From alex, has an attachment". */
export function describeWhen(when: RuleConditions): string {
  const parts: string[] = [];
  if (when.from.trim()) parts.push(t("mailRules.whenFrom", { who: when.from.trim() }));
  if (when.to.trim()) parts.push(t("mailRules.whenTo", { who: when.to.trim() }));
  if (when.subject.trim()) parts.push(t("mailRules.whenSubject", { words: when.subject.trim() }));
  if (when.words.trim()) parts.push(t("mailRules.whenWords", { words: when.words.trim() }));
  if (when.without.trim()) parts.push(t("mailRules.whenWithout", { words: when.without.trim() }));
  if (when.files) parts.push(t("mailRules.whenFiles"));
  return sentence(parts);
}

/** What a rule does, such as "Label Bills, archive". `label` names a label
 * by its ID, or gives null for one that's gone. */
export function describeThen(then: RuleActions, stop: boolean, label: (id: string) => string | null): string {
  const parts: string[] = [];
  if (then.not_spam) parts.push(t("mailRules.doNotSpam"));
  if (then.label) {
    const name = label(then.label);
    if (name !== null) parts.push(t("mailRules.doLabel", { name }));
  }
  if (then.tab) parts.push(t("mailRules.doTab", { tab: t(TAB_NAMES[then.tab]) }));
  if (then.archive) parts.push(t("mailRules.doArchive"));
  if (then.read) parts.push(t("mailRules.doRead"));
  if (then.star) parts.push(t("mailRules.doStar"));
  if (then.trash) parts.push(t("mailRules.doTrash"));
  if (then.forward) parts.push(t("mailRules.doForward", { address: then.forward }));
  if (parts.length === 0) parts.push(t("mailRules.doNothing"));
  if (stop) parts.push(t("mailRules.doStop"));
  return sentence(parts);
}

/** Parts joined with commas, the first with a capital letter. */
function sentence(parts: readonly string[]): string {
  const joined = parts.join(", ");
  return joined.charAt(0).toLocaleUpperCase() + joined.slice(1);
}
