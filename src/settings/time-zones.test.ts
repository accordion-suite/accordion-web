import assert from "node:assert/strict";
import { test } from "node:test";

import { groupZones, sameClock, zoneLabel, zoneName, zoneOffset, zonePlace } from "./time-zones.ts";

const SUMMER = new Date("2026-07-01T12:00:00Z");
const WINTER = new Date("2026-12-08T12:00:00Z");

test("a zone is named for its place, nearest first", () => {
  assert.equal(zonePlace("Australia/Perth"), "Perth");
  assert.equal(zonePlace("America/New_York"), "New York");
  assert.equal(zonePlace("America/Argentina/Buenos_Aires"), "Buenos Aires, Argentina");
  assert.equal(zonePlace("UTC"), "UTC");
});

test("a zone's offset follows daylight saving", () => {
  assert.equal(zoneOffset("Australia/Perth", WINTER), "GMT+8");
  assert.equal(zoneOffset("America/New_York", WINTER), "GMT-5");
  assert.equal(zoneOffset("America/New_York", SUMMER), "GMT-4");
  assert.equal(zoneOffset("Asia/Kolkata", WINTER), "GMT+5:30");
  assert.equal(zoneOffset("Mars/Olympus_Mons", WINTER), "");
  assert.equal(zoneLabel("Australia/Perth", WINTER), "Perth (GMT+8)");
  assert.equal(zoneName("America/New_York", SUMMER), "America/New York (GMT-4)");
  // A zone the browser doesn't know still shows, without an offset.
  assert.equal(zoneLabel("Mars/Olympus_Mons", WINTER), "Olympus Mons");
});

test("zones are grouped by region, with the one in use always listed", () => {
  const { top, groups } = groupZones(
    ["Europe/Lisbon", "Australia/Perth", "Australia/Adelaide"],
    ["Etc/UTC", "Australia/Perth", ""],
  );
  assert.deepEqual(top, ["UTC"]);
  assert.deepEqual(groups, [
    { region: "Australia", zones: ["Australia/Adelaide", "Australia/Perth"] },
    { region: "Etc", zones: ["Etc/UTC"] },
    { region: "Europe", zones: ["Europe/Lisbon"] },
  ]);
  // An older browser lists none.
  assert.deepEqual(groupZones([], ["Asia/Tokyo"]), { top: ["UTC"], groups: [{ region: "Asia", zones: ["Asia/Tokyo"] }] });
});

test("two zones are told apart by what their clocks read", () => {
  assert.equal(sameClock("Etc/UTC", "UTC", WINTER), true);
  assert.equal(sameClock("Asia/Calcutta", "Asia/Kolkata", WINTER), true);
  assert.equal(sameClock("Etc/UTC", "Australia/Perth", WINTER), false);
  // Lisbon is on UTC in winter and an hour ahead in summer.
  assert.equal(sameClock("Europe/Lisbon", "UTC", WINTER), true);
  assert.equal(sameClock("Europe/Lisbon", "UTC", SUMMER), false);
  // Nothing is said about a zone the browser doesn't know.
  assert.equal(sameClock("Mars/Olympus_Mons", "UTC", WINTER), true);
});
