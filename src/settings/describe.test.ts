import assert from "node:assert/strict";
import { test } from "node:test";

import { type NetworkStatus, type Target, connections, targetLines, updateLine } from "./describe.ts";

const target: Target = {
  id: "t1",
  name: "Blue USB disk",
  location: "/media/usb/backups",
  kind: "folder",
  paused: false,
  last_backup: null,
  last_good_backup: null,
  last_check: null,
  last_restore_test: null,
  append_only: false,
  stored_bytes: null,
  oldest_backup: null,
};

test("says when a new location's first backup starts", () => {
  assert.deepEqual(targetLines(target, 2), [
    "No backups yet. The first one starts at 2 AM.",
    "No restore test yet. One runs each month.",
  ]);
});

test("says a paused location waits, without a start time", () => {
  const lines = targetLines({ ...target, paused: true }, 2);
  assert.match(lines[0]!, /^Paused\./);
  assert.equal(lines[1], "No backups yet.");
});

test("warns about a REST server that lets backups be deleted", () => {
  const lines = targetLines({ ...target, kind: "rest" }, 2);
  assert.ok(lines.some((line) => line.includes("append-only mode")));
});

test("adds the reason a rolled-back update didn't work", () => {
  const line = updateLine({
    outcome: "rolled-back",
    finished_at: Date.UTC(2026, 9, 22, 3, 4),
    from: "0.1.0",
    version: "0.2.0",
    reason: "The new version didn't start",
  });
  assert.match(line, /0\.2\.0 didn't work, so Accordion went back to 0\.1\.0\. The new version didn't start\.$/);
});

test("lists every connection, with a switch where there is one", () => {
  const status: NetworkStatus = {
    updates: { host: "github.com", on: true, last: null },
    address: { host: "api.cloudflare.com", on: true, off_by_setting: true, last: null },
    certificate: {
      authority_host: "acme-v02.api.letsencrypt.org",
      provider_host: "api.cloudflare.com",
      last: null,
      expires_at: null,
    },
    backups: [{ id: "t1", name: "Blue USB disk", host: "nas.local", on: false, last: null }],
    backup_hour: 2,
    remote: {
      router: "192.168.1.1",
      router_last: null,
      record_host: "api.cloudflare.com",
      lookup_host: "1.1.1.1",
      uses_lookup: true,
      record_last: null,
    },
    links: null,
    mail: {
      name: "mail.home.example.com",
      record_host: "api.cloudflare.com",
      lookup_host: "1.1.1.1",
      record_last: null,
      sending_last: { at: 1_797_125_400_000, ok: true, problem: null },
      receiving: { port: 25, forwarded: true, problem: null, last_at: null },
    },
  };
  const all = connections(status);
  assert.deepEqual(
    all.map((entry) => entry.title),
    [
      "Update check",
      "Keeping your server's address pointed at it",
      "Certificate renewal",
      "Asking your router to forward remote access's port",
      "Keeping remote access's address current",
      "Sending mail",
      "Keeping the mail address current",
      "Receiving mail",
      "Mail encryption policies",
      "Pictures in mail",
      "Backups to Blue USB disk",
    ],
  );
  assert.equal(all[3]!.where, "Connects to your router at 192.168.1.1, on your home network.");
  assert.match(all[4]!.where, /and to 1\.1\.1\.1 to learn your public address, since the router doesn.t say\.$/);
  assert.ok(all[1]!.fixed && !all[1]!.toggle, "an address set by the server's setting has no switch");
  assert.equal(
    all[2]!.where,
    "Connects to acme-v02.api.letsencrypt.org, api.cloudflare.com, and your domain's nameservers, to prove the name is yours and see that the proof is live.",
  );
  assert.match(all[5]!.last, /It worked\.$/);
  assert.match(all[6]!.purpose, /^Points mail\.home\.example\.com,/);
  assert.match(all[7]!.where, /^Other mail servers connect to mail\.home\.example\.com on port 25\./);
  assert.match(all[8]!.where, /^Connects to mta-sts at the domain/);
  assert.equal(all[9]!.last, "It hasn't connected since the server started.");
  assert.equal(all[10]!.toggle?.on, false);
});
