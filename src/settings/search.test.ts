import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { CARDS, findSettings, type Page } from "./search.ts";

const folder = join(process.cwd(), "src", "settings");

/** Cards whose titles change with what they show, which the page's name
 * finds instead. */
const CHANGING = new Set([
  "mailSettings.startTitle",
  "mailSettings.recordsNowTitle",
  "mailSettings.inTestTitle",
  "mailSettings.testTitle",
]);

test("every card with a title of its own can be found", () => {
  const listed = new Set(CARDS.map((card) => card.title));
  const missing: string[] = [];
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".tsx"))) {
    const source = readFileSync(join(folder, file), "utf8");
    // A card's title is the first heading after it starts.
    for (const card of source.matchAll(/class="settings-card"[^>]*>([\s\S]{0,400}?)<\/h2>/g)) {
      const title = /<h2[^>]*>\{t\("([\w.]+)"\)\}$/.exec(card[1]!.trim())?.[1];
      if (title && !listed.has(title as never) && !CHANGING.has(title)) missing.push(`${file}: ${title}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("every card is on a page that exists, with words that exist", () => {
  const layout = readFileSync(join(folder, "layout.tsx"), "utf8");
  const sections = new Set([...layout.matchAll(/\{ id: "(\w+)", label:/g)].map((match) => match[1]));
  const messages = readdirSync(join(process.cwd(), "src", "messages"))
    .map((file) => readFileSync(join(process.cwd(), "src", "messages", file), "utf8"))
    .join("\n");
  for (const card of CARDS) {
    assert.ok(sections.has(card.section), `${card.title} is on ${card.section}, which isn't a page`);
    for (const key of [card.title, ...(card.also ?? [])]) assert.ok(messages.includes(`"${key}":`), `${key} isn't a message`);
  }
});

const PAGES: Page[] = [
  { id: "account", name: "Account", group: "You" },
  { id: "appearance", name: "Appearance", group: "You" },
  { id: "writing", name: "Writing", group: "Mail" },
  { id: "layout", name: "Layout", group: "Mail" },
  { id: "general", name: "General", group: "Server" },
];

const TEXT: Record<string, string> = {
  "account.nameTitle": "Name and username",
  "account.passwordTitle": "Password",
  "account.passwordIntro": "Use at least 12 characters.",
  "appearance.theme": "Light or dark",
  "appearance.style": "Style",
  "mailWriting.undoTitle": "Undo send",
  "mailWriting.signaturesTitle": "Signatures",
  "mailLayout.writingTitle": "Writing",
  "general.nameTitle": "Server name",
  "general.zoneTitle": "Time zone",
};
const text = (key: string) => TEXT[key] ?? key;
const cards = CARDS.filter((card) => card.title in TEXT);
const find = (words: string) => findSettings(words, PAGES, text as never, cards);

test("a card's title finds it, with where it is", () => {
  assert.deepEqual(find("time zone")[0], { section: "general", card: "Time zone", place: "Server › General" });
  assert.deepEqual(find("ZONE")[0]?.card, "Time zone");
  assert.deepEqual(find("dark")[0]?.card, "Light or dark");
  assert.deepEqual(find("sig")[0]?.card, "Signatures");
});

test("a page's name finds the page first, then its cards", () => {
  const found = find("writing");
  assert.deepEqual(found[0], { section: "writing", place: "Mail › Writing" });
  // Layout's Writing card has the word in its title, so it comes before
  // the cards found only by their page's name.
  assert.equal(found[1]?.card, "Writing");
  assert.ok(found.slice(2).every((one) => one.section === "writing"));
});

test("hints count, after titles", () => {
  const found = find("characters");
  assert.deepEqual(
    found.map((one) => one.card),
    ["Password"],
  );
  assert.deepEqual(find("name")[0]?.card, "Name and username");
});

test("every word has to match, and pages the reader can't open don't count", () => {
  assert.deepEqual(
    find("server zone").map((one) => one.card),
    ["Time zone"],
  );
  assert.deepEqual(find("zone pizza"), []);
  assert.deepEqual(find("   "), []);
  assert.deepEqual(findSettings("zone", PAGES.slice(0, 4), text as never, cards), []);
});
