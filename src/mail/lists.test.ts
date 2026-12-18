import assert from "node:assert/strict";
import { test } from "node:test";

import { NOTHING } from "./finding.ts";
import {
  accountInboxes,
  afterChange,
  depthOf,
  inTab,
  labelTree,
  leavesList,
  listDate,
  senderOf,
  shortName,
  viewOf,
  viewPath,
  withNested,
  writerNames,
} from "./lists.ts";
import type { Conversation, Mailbox, Writer } from "./mail-api.ts";

const label = (name: string): Mailbox => ({ id: `id-${name}`, role: null, name, count: 0 });
const writer = (name: string, me = false, unread = false): Writer => ({ name, address: `${name}@example.com`, me, unread });

test("pages and addresses lead to each other", () => {
  for (const path of ["/mail/", "/mail/starred", "/mail/archive/c1", "/mail/inbox/c1", "/mail/label/l1", "/mail/label/l1/c1"]) {
    const view = viewOf(path);
    assert.ok(view, path);
    assert.equal(viewPath(view, view.open), path);
  }
  assert.deepEqual(viewOf("/mail"), { list: "inbox", label: false, open: null, search: false, find: NOTHING });
  for (const path of ["/mail/nowhere", "/mail/inbox/a/b", "/mail/label", "/mail/label/a/b/c", "/mailbox"]) {
    assert.equal(viewOf(path), null, path);
  }
});

test("rows leave the lists a change takes them out of", () => {
  const at = (list: string) => ({ list, label: list === "l1" });
  assert.ok(leavesList(at("inbox"), "archive"));
  assert.ok(!leavesList(at("l1"), "archive"));
  // An account's Inbox is a label, but archiving takes mail out of it.
  assert.ok(leavesList({ list: "a1", label: true, account: true }, "archive"));
  // What waits to be sent stays there unless it's deleted.
  assert.ok(!leavesList(at("scheduled"), "spam"));
  assert.ok(!leavesList(at("scheduled"), "move", "l1"));
  assert.ok(leavesList(at("scheduled"), "trash"));
  assert.ok(leavesList(at("l1"), "unlabel", "l1"));
  assert.ok(!leavesList(at("l1"), "unlabel", "l2"));
  assert.ok(leavesList(at("inbox"), "move", "l1"));
  // Their own messages stay in Sent.
  assert.ok(!leavesList(at("sent"), "move", "l1"));
  assert.ok(!leavesList(at("sent"), "spam"));
  assert.ok(leavesList(at("sent"), "trash"));
  assert.ok(!leavesList(at("inbox"), "star"));
  // Snoozing takes conversations out of Inbox and Archive, but not out of
  // labels, Sent, or Snoozed, where it changes the time.
  assert.ok(leavesList(at("inbox"), "snooze"));
  assert.ok(leavesList(at("archive"), "snooze"));
  assert.ok(leavesList({ list: "a1", label: true, account: true }, "snooze"));
  assert.ok(!leavesList(at("l1"), "snooze"));
  assert.ok(!leavesList(at("sent"), "snooze"));
  assert.ok(!leavesList(at("snoozed"), "snooze"));
  assert.ok(leavesList(at("snoozed"), "inbox"));
  assert.ok(leavesList(at("snoozed"), "archive"));
});

test("a row follows a change that leaves it where it is", () => {
  const row: Conversation = {
    id: "c1",
    subject: "Trip",
    people: [writer("Kim", false, true)],
    to: [],
    messages: 1,
    preview: "",
    at: "",
    unread: true,
    starred: false,
    attachments: false,
    draft: false,
    draft_id: null,
    labels: ["l1"],
    inbox: true,
  };
  const read = afterChange(row, "read");
  assert.equal(read.unread, false);
  assert.equal(read.people[0]!.unread, false);
  assert.equal(afterChange(row, "star").starred, true);
  assert.deepEqual(afterChange(row, "label", "l2").labels, ["l1", "l2"]);
  assert.deepEqual(afterChange(row, "label", "l1").labels, ["l1"]);
  assert.deepEqual(afterChange(row, "unlabel", "l1").labels, []);
  const snoozed = afterChange(row, "snooze", "2026-12-19T00:00:00.000Z");
  assert.equal(snoozed.snoozed, "2026-12-19T00:00:00.000Z");
  assert.equal(snoozed.inbox, false);
  const back = afterChange(snoozed, "inbox");
  assert.equal(back.inbox, true);
  assert.ok(!("snoozed" in back));
  assert.ok(!("snoozed" in afterChange(snoozed, "archive")));
});

test("labels are a tree, in the order people read names", () => {
  const all = ["School", "House 10", "house/Garden", "House 2", "House", "House/Bills", "House/Bills/Old"].map(label);
  const inbox: Mailbox = { id: "i", role: "inbox", name: "Inbox", count: 1 };
  assert.deepEqual(
    labelTree([inbox, ...all]).map((one) => one.name),
    ["House", "House/Bills", "House/Bills/Old", "house/Garden", "House 2", "House 10", "School"],
  );
  assert.equal(withNested([inbox, ...all], label("House")).length, 4);
  assert.equal(shortName("House/Bills/Old"), "Old");
  assert.equal(depthOf("House/Bills/Old"), 2);
});

test("a row names who wrote, in the room it has", () => {
  const names = (people: Writer[]) => writerNames(people, "me", "(unknown)").map((one) => one && one.name);
  assert.deepEqual(names([writer("Kim Ito")]), ["Kim Ito"]);
  assert.deepEqual(names([writer("Kim Ito"), writer("Alex", true), writer("Park, Lee")]), ["Kim", "me", "Lee"]);
  assert.deepEqual(names([writer("news@example.com"), writer("")]), ["news", "(unknown)"]);
  assert.deepEqual(names(["A", "B", "C", "D", "E"].map((name) => writer(name))), ["A", null, "D", "E"]);
});

test("dates are as short as they can be", () => {
  const now = new Date(2026, 11, 14, 12, 0);
  // Some browsers put a narrow space before PM.
  const plain = (at: Date) => listDate(at, now).replace(/\s/g, " ");
  assert.equal(plain(new Date(2026, 11, 14, 8, 5)), "8:05 AM");
  assert.equal(plain(new Date(2026, 11, 13, 23, 59)), "Dec 13");
  assert.equal(plain(new Date(2025, 11, 14, 12, 0)), "Dec 14, 2025");
});

test("the Inbox shows a tab while there are tabs", () => {
  for (const path of ["/mail/promotions", "/mail/forums/c1"]) {
    const view = viewOf(path)!;
    assert.equal(view.list, "inbox");
    assert.equal(viewPath(view, view.open), path);
  }
  const inbox = viewOf("/mail/")!;
  const all = ["promotions", "social", "updates", "forums"] as const;
  assert.equal(inTab(inbox, all).tab, "primary");
  assert.equal(viewPath(inTab(inbox, all)), "/mail/");
  assert.equal(viewPath(inTab(inbox, all), "c1"), "/mail/inbox/c1");
  // A tab that's off, or no tabs at all.
  const social = viewOf("/mail/social")!;
  assert.equal(inTab(social, ["promotions"]).tab, "primary");
  assert.equal(inTab(social, []).tab, null);
  assert.equal(inTab(viewOf("/mail/sent")!, all).tab, undefined);
  // Moving to another tab takes rows out of this one.
  const promotions = inTab(viewOf("/mail/promotions")!, all);
  assert.equal(leavesList(promotions, "tab", "primary"), true);
  assert.equal(leavesList(promotions, "tab", "promotions"), false);
  assert.equal(leavesList(inTab(inbox, []), "tab", "social"), false);
});

test("a conversation is from the last one in it who isn't the reader", () => {
  assert.equal(senderOf({ people: [writer("lee"), writer("me", true), writer("kim"), writer("me", true)] }), "kim@example.com");
  assert.equal(senderOf({ people: [writer("me", true)] }), null);
});

test("accounts' Inboxes aren't labels", () => {
  const inbox = (address: string): Mailbox => ({ id: `id-${address}`, role: null, name: address, count: 2, account: address });
  const mailboxes = [label("Work"), inbox("sam@yahoo.com"), inbox("sam@gmail.com"), label("Bills")];
  assert.deepEqual(
    labelTree(mailboxes).map((one) => one.name),
    ["Bills", "Work"],
  );
  assert.deepEqual(
    accountInboxes(mailboxes).map((one) => one.account),
    ["sam@gmail.com", "sam@yahoo.com"],
  );
});
