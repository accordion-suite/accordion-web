import assert from "node:assert/strict";
import { test } from "node:test";

import { groupEvents, sentence } from "../drive/activity.tsx";
import "../settings/messages.ts";
import { logText } from "../settings/log-text.ts";
import type { LoggedEvent } from "./events.ts";
import { notificationLink, notificationText, when } from "./events.ts";

const ME = "me";
const SAM = { id: "sam", name: "Sam Rivera" };

function event(id: number, action: string, more: Partial<LoggedEvent> = {}): LoggedEvent {
  return {
    id,
    at: "2026-11-02T10:00:00.000Z",
    action,
    actor: SAM,
    via: "web",
    item: { id: `item-${id}`, name: `file ${id}.txt` },
    other: null,
    details: {},
    ...more,
  };
}

test("events in a row by the same person, doing the same thing, read as one", () => {
  const groups = groupEvents([
    event(5, "added", { details: { how: "uploaded" } }),
    event(4, "added", { details: { how: "uploaded" } }),
    event(3, "added", { details: { how: "created" }, item: { id: "f", name: "Album", folder: true } }),
    event(2, "added", { details: { how: "uploaded" }, actor: { id: ME, name: "Alex" } }),
    event(1, "shared", { other: { id: "kim", name: "Kim" } }),
  ]);
  assert.deepEqual(
    groups.map((group) => sentence(group, ME)),
    ["Sam Rivera uploaded 2 items", "Sam Rivera created a folder", "You uploaded an item", "Sam Rivera shared an item"],
  );
});

test("each share stays its own line", () => {
  const groups = groupEvents([
    event(2, "shared", { other: { id: "kim", name: "Kim" } }),
    event(1, "shared", { other: { id: "lee", name: "Lee" } }),
  ]);
  assert.equal(groups.length, 2);
});

test("a deleted account and Accordion itself have names", () => {
  const [deleted] = groupEvents([event(1, "edited", { actor: { id: "gone", name: null } })]);
  assert.equal(sentence(deleted!, ME), "Deleted account edited an item");
  const [server] = groupEvents([event(1, "deleted", { actor: null })]);
  assert.equal(sentence(server!, ME), "Accordion deleted an item for good");
});

test("notifications say what happened and lead to it", () => {
  const added = {
    id: 9,
    ids: [9, 8, 7],
    at: "2026-11-02T10:00:00.000Z",
    action: "added",
    actor: SAM,
    seen: false,
    read: false,
    item: { id: "one", name: "one.jpg" },
    count: 3,
    folder: { id: "holiday", name: "Holiday", folder: true },
    details: {},
  };
  assert.equal(notificationText(added, ME), "Sam Rivera added 3 items to Holiday");
  assert.equal(notificationLink(added), "/drive/folder/holiday");
  assert.equal(notificationText({ ...added, count: 1 }, ME), "Sam Rivera added one.jpg to Holiday");
  assert.equal(notificationLink({ ...added, count: 1 }), "/drive/folder/holiday?file=one");

  const shared = { ...added, action: "shared", count: 1, folder: null, item: { id: "h", name: "Holiday", folder: true } };
  assert.equal(notificationText(shared, ME), "Sam Rivera shared Holiday with you");
  assert.equal(notificationLink(shared), "/drive/folder/h");
  assert.equal(notificationLink({ ...shared, item: { id: "p", name: "plan.pdf" } }), "/drive/shared?file=p");

  const imported = { ...added, action: "import_finished", actor: null, count: 1, folder: null, details: { state: "done" } };
  assert.equal(notificationText(imported, ME), "Your import from Google finished");
  assert.equal(notificationText({ ...imported, details: { state: "canceled" } }, ME), "Your import from Google was canceled");
  assert.equal(
    notificationText({ ...imported, details: { state: "failed" } }, ME),
    "Your import from Google stopped before it finished",
  );
  assert.equal(notificationLink(imported), "/settings/import");

  const mentioned = {
    ...added,
    action: "mentioned",
    count: 1,
    folder: null,
    item: { id: "d", name: "Plan.html" },
    details: { thread: "t1", comment: "c1", text: "@Alex can you look?" },
  };
  assert.equal(notificationText(mentioned, ME), "Sam Rivera mentioned you in a comment on Plan.html");
  assert.equal(notificationLink(mentioned), "/docs/d/d?comment=t1");
  const replied = { ...mentioned, action: "replied" };
  assert.equal(notificationText(replied, ME), "Sam Rivera replied to a comment on Plan.html");
  assert.equal(notificationLink({ ...replied, item: null }), "/docs/");
});

test("offers of ownership and requests for access lead to where they're answered", () => {
  const offered = {
    id: 3,
    ids: [3],
    at: "2026-12-09T10:00:00.000Z",
    action: "ownership_offered",
    actor: SAM,
    seen: false,
    read: false,
    item: { id: "h", name: "Holiday", folder: true },
    count: 1,
    folder: null,
    details: {},
  };
  assert.equal(notificationText(offered, ME), "Sam Rivera wants to make you the owner of Holiday");
  assert.equal(notificationLink(offered), "/drive/shared?offer=h");
  const asked = { ...offered, action: "access_requested", details: { message: null } };
  assert.equal(notificationText(asked, ME), "Sam Rivera asked for access to Holiday");
  assert.equal(notificationLink(asked), "/drive/item/h?share");
  const declined = { ...offered, action: "ownership_declined" };
  assert.equal(notificationText(declined, ME), "Sam Rivera declined to become the owner of Holiday");
  assert.equal(notificationLink(declined), "/drive/item/h");
  const transferred = { ...offered, action: "ownership_transferred" };
  assert.equal(notificationText(transferred, ME), "Sam Rivera is now the owner of Holiday");
  assert.equal(notificationLink(transferred), "/drive/item/h");
  // Once the item is gone from the reader's reach.
  assert.equal(notificationLink({ ...offered, item: null }), "/drive/shared");
});

test("logs say what happened from the reader's side", () => {
  const out = event(1, "shared", { actor: { id: ME, name: "Alex" }, other: SAM, item: { id: "h", name: "Holiday" } });
  assert.equal(logText(out, ME), "Shared Holiday with Sam Rivera");
  const into = event(2, "shared", { other: { id: ME, name: "Alex" }, item: null });
  assert.equal(logText(into, ME), "Sam Rivera shared an item with you");
  const failed = event(3, "sign_in_failed", { actor: null, other: { id: ME, name: "Alex" } });
  assert.equal(logText(failed, ME), "Wrong password entered");
  assert.equal(logText({ ...failed, other: SAM }, ME), "Wrong password entered for Sam Rivera");
  // Events with nothing more to say come with no details.
  assert.equal(logText(event(5, "signed_out", { actor: { id: ME, name: "Alex" }, details: null }), ME), "Signed out");
  assert.equal(groupEvents([event(6, "moved", { details: null })]).length, 1);
  const role = event(4, "account_changed", { other: SAM, details: { change: "role", role: "admin" } });
  assert.equal(logText(role, ME), "Made Sam Rivera an admin");
  const limit = event(7, "account_changed", { item: null, details: { change: "default_quota", bytes: 50e9 } });
  assert.equal(logText(limit, ME), "Set the storage limit for new people to 50 GB");
  assert.equal(
    logText({ ...limit, details: { change: "default_quota", bytes: null } }, ME),
    "Removed the storage limit for new people",
  );
});

test("recent times read as how long ago", () => {
  const now = Date.parse("2026-11-02T10:00:00.000Z");
  assert.equal(when("2026-11-02T09:59:30.000Z", now), "Just now");
  assert.equal(when("2026-11-02T09:55:00.000Z", now), "5 minutes ago");
  assert.equal(when("2026-11-02T09:00:00.000Z", now), "1 hour ago");
});

test("groups read plainly in the admin log and the bell", () => {
  const kim = { id: "kim", name: "Kim" };
  const noItem = { item: null, details: { group: "g", name: "Kids" } };
  assert.equal(logText(event(1, "group_created", noItem), ME), "Made the group Kids");
  assert.equal(
    logText(event(2, "group_renamed", { item: null, details: { group: "g", from: "Kids", to: "Children" } }), ME),
    "Renamed the group Kids to Children",
  );
  assert.equal(logText(event(3, "group_joined", { ...noItem, other: kim }), ME), "Added Kim to the group Kids");
  assert.equal(logText(event(4, "group_left", { ...noItem, other: kim }), ME), "Removed Kim from the group Kids");
  assert.equal(logText(event(5, "group_deleted", noItem), ME), "Deleted the group Kids");
  assert.equal(
    logText(event(7, "server_renamed", { item: null, details: { from: null, to: "Riverside" } }), ME),
    "Named the server Riverside",
  );
  assert.equal(
    logText(event(8, "server_renamed", { item: null, details: { from: "Riverside", to: "Acme Design" } }), ME),
    "Renamed the server Riverside to Acme Design",
  );
  assert.equal(
    logText(event(9, "time_zone_changed", { item: null, details: { from: null, to: "Australia/Perth" } }), ME),
    "Set the time zone to Australia/Perth",
  );
  assert.equal(
    logText(event(10, "time_zone_changed", { item: null, details: { from: "Australia/Perth", to: "Europe/Lisbon" } }), ME),
    "Changed the time zone from Australia/Perth to Europe/Lisbon",
  );
  assert.equal(
    logText(event(11, "ocr_changed", { item: null, details: { on: true, languages: ["eng", "fra", "chi_sim"] } }), ME),
    "Set text in pictures to read English, French, and Chinese (Simplified)",
  );
  assert.equal(
    logText(event(12, "ocr_changed", { item: null, details: { on: false, languages: ["eng"] } }), ME),
    "Turned off text in pictures",
  );

  const joined = {
    id: 6,
    ids: [6],
    at: "2026-11-02T10:00:00.000Z",
    action: "group_joined",
    actor: SAM,
    seen: false,
    read: false,
    item: null,
    count: 1,
    folder: null,
    details: { group: "g", name: "Kids" },
  };
  assert.equal(notificationText(joined, ME), "Sam Rivera added you to the group Kids");
  assert.equal(notificationLink(joined), "/drive/shared");
});

test("sharing with a group names the group", () => {
  const kids = { group: "g", name: "Kids", level: "editor" };
  const shared = event(1, "shared", { actor: { id: ME, name: "Me" }, item: { id: "h", name: "Holiday" }, details: kids });
  assert.equal(logText(shared, ME), "Shared Holiday with Kids");
  assert.equal(
    logText(
      event(2, "unshared", {
        actor: { id: ME, name: "Me" },
        item: { id: "h", name: "Holiday" },
        details: { group: "g", name: "Kids" },
      }),
      ME,
    ),
    "Stopped sharing Holiday with Kids",
  );

  const notice = {
    id: 3,
    ids: [3],
    at: "2026-11-02T10:00:00.000Z",
    action: "shared",
    actor: SAM,
    seen: false,
    read: false,
    item: { id: "h", name: "Holiday", folder: true },
    count: 1,
    folder: null,
    details: kids,
  };
  assert.equal(notificationText(notice, ME), "Sam Rivera shared Holiday with Kids");
  assert.equal(notificationText({ ...notice, action: "share_changed" }, ME), "Sam Rivera changed Kids's access to Holiday");
  assert.equal(notificationLink(notice), "/drive/folder/h");
  // A share with a person reads as before.
  assert.equal(notificationText({ ...notice, details: { level: "viewer" } }, ME), "Sam Rivera shared Holiday with you");
});
