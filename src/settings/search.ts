// Searching Settings: every page by its name, and the cards on them by
// their titles and hints, so "time zone" or "signature" leads to the card
// rather than to a page the reader has to guess. Cards whose titles change
// with what they show, such as a mail domain's state, aren't listed: the
// page's name finds them. `search.test.ts` checks this list against the
// pages, so a new card can't be left out.

import type { MessageKey } from "../i18n.ts";

/** A card on a Settings page: its page, its title, and any hint under it,
 * which the search reads too. */
export interface Card {
  section: string;
  title: MessageKey;
  also?: readonly MessageKey[];
}

export const CARDS: readonly Card[] = [
  { section: "account", title: "picture.title", also: ["picture.hint", "settingsSearch.picture"] },
  { section: "account", title: "account.nameTitle", also: ["settingsSearch.name"] },
  { section: "account", title: "account.passwordTitle", also: ["account.passwordIntro"] },
  { section: "account", title: "account.welcomeTitle", also: ["account.welcomeHint"] },
  { section: "appearance", title: "appearance.style", also: ["appearance.accountHint"] },
  { section: "appearance", title: "appearance.color", also: ["settingsSearch.color"] },
  { section: "appearance", title: "appearance.vision", also: ["settingsSearch.vision"] },
  { section: "appearance", title: "appearance.theme", also: ["appearance.intro", "settingsSearch.theme"] },
  { section: "devices", title: "devices.getTitle" },
  { section: "devices", title: "devices.title" },
  { section: "devices", title: "devices.appsTitle" },
  { section: "devices", title: "devices.setupsTitle" },
  { section: "devices", title: "devices.sessionsTitle", also: ["settingsSearch.sessions"] },
  { section: "devices", title: "devices.remoteTitle" },
  { section: "activity", title: "log.title" },
  { section: "import", title: "import.howTitle" },
  { section: "import", title: "import.archivesTitle" },
  { section: "import", title: "import.foundTitle" },
  { section: "import", title: "import.importsTitle" },
  { section: "drive", title: "driveSettings.startTitle", also: ["driveSettings.startIntro"] },
  { section: "drive", title: "driveSettings.clickTitle", also: ["driveSettings.clickIntro"] },
  { section: "drive", title: "driveSettings.thumbnailsTitle" },
  { section: "notes", title: "notesSettings.startTitle", also: ["notesSettings.startIntro"] },
  { section: "notes", title: "notesSettings.newItemsTitle", also: ["notesSettings.newItemsIntro"] },
  { section: "notes", title: "notesSettings.checkedTitle" },
  { section: "docs", title: "docsSettings.templatesTitle" },
  { section: "inbox", title: "mailTabs.title", also: ["mailTabs.hint"] },
  { section: "inbox", title: "mailTabs.sortingTitle" },
  { section: "inbox", title: "mailTabs.sendersTitle" },
  { section: "layout", title: "mailLayout.listTitle" },
  { section: "layout", title: "mailLayout.paneTitle", also: ["mailLayout.paneHint"] },
  { section: "layout", title: "mailLayout.writingTitle" },
  { section: "writing", title: "mailWriting.undoTitle", also: ["settingsSearch.undo"] },
  { section: "writing", title: "mailWriting.signaturesTitle", also: ["mailWriting.signaturesHint"] },
  { section: "rules", title: "mailRules.title", also: ["settingsSearch.rules"] },
  { section: "rules", title: "mailRules.forwardsTitle" },
  { section: "addresses", title: "mailAddresses.yours" },
  { section: "addresses", title: "mailAddresses.aliases", also: ["mailAddresses.aliasesHint"] },
  { section: "addresses", title: "mailAddresses.shared" },
  { section: "accounts", title: "mailAccounts.title", also: ["mailAccounts.hint"] },
  { section: "apps", title: "mailApps.title", also: ["mailApps.hint", "settingsSearch.mailApps"] },
  { section: "apps", title: "mailApps.settingsTitle", also: ["settingsSearch.mailSettings"] },
  { section: "spam", title: "mailFilter.title", also: ["settingsSearch.spam"] },
  { section: "spam", title: "mailFilter.sendersTitle" },
  { section: "general", title: "general.nameTitle" },
  { section: "general", title: "general.zoneTitle", also: ["settingsSearch.zone"] },
  { section: "people", title: "people.title" },
  { section: "people", title: "people.newPeople" },
  { section: "people", title: "groups.title" },
  { section: "backups", title: "backups.offTitle" },
  { section: "backups", title: "backups.statusTitle" },
  { section: "backups", title: "backups.whereTitle" },
  { section: "updates", title: "updates.scheduleTitle", also: ["settingsSearch.updates"] },
  { section: "updates", title: "updates.history" },
  { section: "network", title: "network.notCoveredTitle" },
  { section: "remote", title: "remote.devicesTitle" },
  { section: "remote", title: "remote.routerTitle" },
  { section: "remote", title: "remote.addressTitle" },
  { section: "remote", title: "linkSharing.allTitle" },
  { section: "retention", title: "retention.trashTitle", also: ["retention.trashHint", "settingsSearch.trash"] },
  { section: "retention", title: "retention.versionsTitle", also: ["retention.versionsHint"] },
  { section: "previews", title: "previews.videosTitle", also: ["previews.videosHint"] },
  { section: "previews", title: "previews.spaceTitle", also: ["previews.spaceHint"] },
  { section: "ocr", title: "ocr.switchTitle", also: ["ocr.switchHint"] },
  { section: "ocr", title: "ocr.languagesTitle", also: ["ocr.languagesHint"] },
  { section: "transcripts", title: "transcripts.switchTitle", also: ["transcripts.switchHint"] },
  { section: "transcripts", title: "transcripts.modelTitle", also: ["transcripts.modelHint"] },
  { section: "fonts", title: "fonts.switchTitle" },
  { section: "fonts", title: "fonts.partsTitle", also: ["fonts.partsHint"] },
  { section: "mail", title: "mailSettings.howTitle" },
  { section: "log", title: "log.keepTitle", also: ["log.keepHint"] },
];

/** A page the search can lead to, as the reader sees it in the sidebar. */
export interface Page {
  id: string;
  /** Its name, and its group's, such as "Writing" in "Mail". */
  name: string;
  group: string;
}

/** What the search found: a page, or a card on it. */
export interface Found {
  section: string;
  /** The card's title, or nothing for the page itself. */
  card?: string;
  /** Where it is, such as "Mail › Writing". */
  place: string;
}

/** The pages and cards whose names, groups, or hints have every one of
 * `words`, best first: names that start with the words, then names with
 * them, then the rest. Only `pages` count, the ones the reader can open. */
export function findSettings(
  words: string,
  pages: readonly Page[],
  text: (key: MessageKey) => string,
  cards: readonly Card[] = CARDS,
  most = 8,
): Found[] {
  const wanted = plain(words).split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [];
  const has = (haystack: string) => wanted.every((word) => haystack.includes(word));
  const ranked: { found: Found; rank: number; order: number }[] = [];
  let order = 0;
  for (const page of pages) {
    const place = `${page.group} › ${page.name}`;
    const name = plain(page.name);
    if (has(`${name} ${plain(page.group)}`)) {
      ranked.push({ found: { section: page.id, place }, rank: rank(name, wanted, 0), order: order++ });
    }
    for (const card of cards.filter((each) => each.section === page.id)) {
      const title = text(card.title);
      const named = plain(title);
      const hints = (card.also ?? []).map((key) => plain(text(key))).join(" ");
      if (!has(`${named} ${name} ${plain(page.group)} ${hints}`)) continue;
      // A card found by its title beats one found by its page or hint.
      const byTitle = has(named);
      ranked.push({
        found: { section: page.id, card: title, place },
        rank: rank(named, wanted, byTitle ? 0 : 2),
        order: order++,
      });
    }
  }
  return ranked
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, most)
    .map(({ found }) => found);
}

/** 0 for a name starting with the first word, 1 for one with every word,
 * plus `worse`. */
function rank(name: string, wanted: readonly string[], worse: number): number {
  if (name.startsWith(wanted[0]!)) return worse;
  return worse + (wanted.every((word) => name.includes(word)) ? 1 : 2);
}

/** Lower case without accents, so "resume" finds "Résumé". */
function plain(words: string): string {
  return words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}
