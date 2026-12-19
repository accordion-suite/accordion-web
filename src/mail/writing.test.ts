import assert from "node:assert/strict";
import { test } from "node:test";

import "./messages.ts";
import { ApiError } from "../api.ts";
import { answerPeople, answerSubject, hasOthers, introOf } from "./answering.ts";
import { DraftKeeper, type DraftServer, PAUSE } from "./draft-keeper.ts";
import { isBlank, letterHtml, letterSchema, letterText, marks, nodes, pictureAddress } from "./letter.ts";
import type { Draft, DraftText, Message, Person } from "./mail-api.ts";
import { addressProblem, type Directory, localPerson, peopleIn, suggestions } from "./people.ts";

const PICTURE = `f2.${"0123456789abcdef".repeat(2)}@accordion`;
const line = (...content: Parameters<typeof nodes.paragraph.create>[1][]) =>
  nodes.paragraph.create(null, content.flat() as never);
const words = (text: string, ...with_: ("strong" | "em" | { href: string })[]) =>
  letterSchema.text(
    text,
    with_.map((one) => (typeof one === "string" ? marks[one].create() : marks.link.create(one))),
  );

test("writes a message as a page and as text", () => {
  const doc = nodes.doc.create(null, [
    line(words("Hi  <all> "), words("bold ", "strong"), words("both", "strong", "em"), words(" & on")),
    line(),
    line(words("See "), words("the map", { href: "https://example.com/?a=1&b=2" }), words(".")),
    line(words("https://example.com", { href: "https://example.com" })),
    nodes.bullet_list.create(null, [
      nodes.list_item.create(null, [
        line(words("One")),
        nodes.ordered_list.create({ order: 3 }, nodes.list_item.create(null, line(words("Inside")))),
      ]),
    ]),
    nodes.blockquote.create(null, [line(words("Said")), line(), nodes.blockquote.create(null, line(words("Before")))]),
    line(nodes.picture.create({ id: PICTURE, name: 'A "map"' })),
    line(words("a"), nodes.hard_break.create(), words("b")),
  ]);
  const quote = 'style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex"';
  assert.equal(
    letterHtml(doc),
    "<div>Hi&nbsp; &lt;all&gt;&nbsp;<b>bold&nbsp;<i>both</i></b>&nbsp;&amp; on</div>" +
      "<div><br></div>" +
      '<div>See&nbsp;<a href="https://example.com/?a=1&amp;b=2">the map</a>.</div>' +
      '<div><a href="https://example.com">https://example.com</a></div>' +
      '<ul style="margin:0"><li>One<ol start="3" style="margin:0"><li>Inside</li></ol></li></ul>' +
      `<blockquote ${quote}><div>Said</div><div><br></div><blockquote ${quote}><div>Before</div></blockquote></blockquote>` +
      `<div><img src="cid:${PICTURE}" alt="A &quot;map&quot;" style="max-width:100%"></div>` +
      "<div>a<br>b</div>",
  );
  assert.equal(
    letterText(doc),
    [
      "Hi  <all> bold both & on",
      "",
      "See the map <https://example.com/?a=1&b=2>.",
      "https://example.com",
      "- One",
      "  3. Inside",
      "> Said",
      ">",
      ">> Before",
      '[A "map"]',
      "a",
      "b",
    ].join("\n"),
  );
  assert.equal(isBlank(doc), false);
  assert.equal(isBlank(nodes.doc.create(null, [line(words("  ")), line()])), true);
});

test("shows only a draft's own pictures", () => {
  assert.equal(pictureAddress(PICTURE), `/api/mail/messages/${"0123456789abcdef".repeat(2)}/parts/2?show=1`);
  for (const other of ["x@example.com", `f2.${"0".repeat(31)}@accordion`, `${PICTURE}/../x`]) {
    assert.equal(pictureAddress(other), null);
  }
});

const both = (name: string) => [`${name}@home.example.com`, `${name}@old.example.com`];
const directory: Directory = {
  people: [
    { id: "1", name: "Sam Lee", address: "sam@home.example.com", all: both("sam"), me: true },
    { id: "2", name: "Kim Park", address: "kim@home.example.com", all: [...both("kim"), "k@example.com"], me: false },
    { id: "3", name: "Lee Kimura", address: "lee@home.example.com", all: both("lee"), me: false },
  ],
  hosts: ["home.example.com", "old.example.com"],
  outside: false,
  known: [
    { name: null, address: "kit@example.org" },
    { name: "Max Kirk", address: "max@example.org" },
  ],
};
const person = (address: string, name: string | null = null): Person => ({ name, address });

test("reads the people someone types", () => {
  assert.deepEqual(peopleIn('"Park, Kim" <kim@x.org>, sam@x.org;Lee <lee@x.org>\nodd,'), [
    person("kim@x.org", "Park, Kim"),
    person("sam@x.org"),
    person("lee@x.org", "Lee"),
    person("odd"),
  ]);
  assert.deepEqual(peopleIn(" , "), []);
  assert.equal(addressProblem("kim@home.example.com", directory), null);
  assert.equal(addressProblem("KIM@old.example.com", directory), null);
  assert.equal(addressProblem("max@old.example.com", directory), "nobody");
  assert.equal(addressProblem("kim@example.org", directory), "elsewhere");
  assert.equal(addressProblem("kim", directory), "invalid");
  // With a domain to send from, mail goes anywhere. Someone's address
  // there is theirs, and one nobody here has may be someone elsewhere.
  const outside = { ...directory, outside: true };
  assert.equal(addressProblem("kim@example.org", outside), null);
  assert.equal(addressProblem("max@old.example.com", outside), "nobody");
  assert.equal(localPerson("K@Example.com", outside)?.name, "Kim Park");
  assert.equal(addressProblem("max@example.com", outside), null);
  // Anything after a + reaches the same person, groups' addresses reach
  // everyone in them, and a catch-all takes what nobody has.
  assert.equal(addressProblem("kim+news@old.example.com", directory), null);
  assert.equal(localPerson("Kim+News@home.example.com", directory)?.name, "Kim Park");
  assert.equal(addressProblem("+x@home.example.com", directory), "nobody");
  const more = { ...directory, groups: [{ address: "family@home.example.com", name: "Family" }], caught: ["old.example.com"] };
  assert.equal(addressProblem("family@home.example.com", directory), "nobody");
  assert.equal(addressProblem("family@home.example.com", more), null);
  assert.equal(addressProblem("family+x@home.example.com", more), null);
  assert.equal(addressProblem("max@old.example.com", more), null);
  assert.equal(addressProblem("max@home.example.com", more), "nobody");
  assert.deepEqual(
    suggestions("fam", more, []).map((one) => one.name),
    ["Family"],
  );
  // Until everyone's loaded, the server decides.
  assert.equal(addressProblem("max@old.example.com", { people: [], hosts: [], outside: false, known: [] }), null);
});

test("suggests people by any word of their name", () => {
  const names = (typed: string, taken: Person[] = []) =>
    suggestions(typed, directory, taken).map((one) => one.name || one.address);
  assert.deepEqual(names("ki"), ["Kim Park", "kit@example.org", "Lee Kimura", "Max Kirk"]);
  assert.deepEqual(names("lee"), ["Lee Kimura", "Sam Lee"]);
  assert.deepEqual(names("lee", [person("LEE@home.example.com")]), ["Sam Lee"]);
  assert.deepEqual(names(" "), []);
});

function message(more: Partial<Message>): Message {
  return {
    id: "m",
    reading: "done",
    from: person("kim@home.example.com", "Kim Park"),
    to: [person("sam@old.example.com")],
    cc: [],
    bcc: [],
    reply_to: [],
    sent_at: 1_797_125_400,
    received_at: "2026-12-13T01:30:00.000Z",
    size: 1,
    preview: "",
    attachments: [],
    me: false,
    unread: false,
    starred: false,
    draft: false,
    undelivered: [],
    failed_checks: false,
    filtered: false,
    pictures: false,
    version: 1,
    ...more,
  };
}

test("answers whoever the message is from, and everyone else on it", () => {
  const addresses = (people: Person[]) => people.map((one) => one.address);
  const both = (one: Message, all: boolean) => {
    const { to, cc } = answerPeople(one, all, directory);
    return [addresses(to), addresses(cc)];
  };
  const plain = message({});
  assert.deepEqual(both(plain, false), [["kim@home.example.com"], []]);
  assert.equal(hasOthers(plain, directory), false);

  const group = message({
    to: [person("sam@home.example.com"), person("lee@home.example.com")],
    cc: [person("max@x.org"), person("Kim@home.example.com")],
  });
  assert.deepEqual(both(group, false), [["kim@home.example.com"], []]);
  assert.deepEqual(both(group, true), [["kim@home.example.com", "lee@home.example.com"], ["max@x.org"]]);
  assert.equal(hasOthers(group, directory), true);

  assert.deepEqual(both(message({ reply_to: [person("list@x.org")] }), false), [["list@x.org"], []]);
  // Going on from your own message writes to the same people.
  const own = message({ me: true, from: person("sam@home.example.com"), to: [person("lee@home.example.com")] });
  assert.deepEqual(both(own, false), [["lee@home.example.com"], []]);
  assert.equal(hasOthers(own, directory), false);
  const toSelf = message({ me: true, from: person("sam@home.example.com"), to: [person("sam@home.example.com")] });
  assert.deepEqual(both(toSelf, false), [["sam@home.example.com"], []]);

  // The account elsewhere a message came through is the reader's own.
  const through = message({
    from: person("max@x.org"),
    to: [person("Sam@Gmail.com"), person("lee@x.org")],
    account: "sam@gmail.com",
  });
  assert.deepEqual(both(through, true), [["max@x.org", "lee@x.org"], []]);
});

test("names answers once, and says what they answer", () => {
  assert.equal(answerSubject("Walk", "Re"), "Re: Walk");
  assert.equal(answerSubject("RE: Walk", "Re"), "RE: Walk");
  assert.equal(answerSubject("Re: Walk", "Fwd"), "Fwd: Re: Walk");
  assert.equal(answerSubject("FW: Walk", "Fwd"), "FW: Walk");
  // The colon ends it, which is how programs find the line.
  assert.match(introOf(message({}), "Walk", "reply"), /^On .+, Kim Park <kim@home\.example\.com> wrote:$/);
  const forwarded = introOf(message({}), "Walk", "forward").split("\n");
  assert.match(forwarded[0]!, /^---------- Forwarded message/);
  assert.equal(forwarded[3], "Subject: Walk");
});

const blank: DraftText = { to: [], cc: [], bcc: [], subject: "", html: "", text: "", answers: null };
const saying = (text: string): DraftText => ({ ...blank, text });

/** A server that notes what it's asked to keep. */
function server(fail: () => Error | null = () => null) {
  const kept: string[] = [];
  let version = 0;
  const keep = async (text: DraftText) => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    const problem = fail();
    if (problem) throw problem;
    kept.push(text.text);
    version += 1;
    return { id: "d", version, conversation: "c", files: [], ...text } as Draft;
  };
  const made: DraftServer = {
    make: keep,
    save: async (_, from, text) => {
      if (from !== version) throw new ApiError(412, "changed");
      return keep(text);
    },
    load: async () => ({ id: "d", version, conversation: "c", files: [], ...blank }) as Draft,
  };
  return { made, kept, other: () => (version += 1) };
}

test("saves a draft once typing stops, and one save at a time", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const settle = async () => {
    for (let at = 0; at < 10; at++) await Promise.resolve();
  };
  const { made, kept } = server();
  const keeper = new DraftKeeper(made, () => undefined, blank, null);
  keeper.change(blank);
  context.mock.timers.tick(PAUSE * 2);
  await settle();
  assert.deepEqual([kept, keeper.state], [[], "new"]);

  keeper.change(saying("H"));
  context.mock.timers.tick(PAUSE - 100);
  keeper.change(saying("Hi"));
  context.mock.timers.tick(PAUSE);
  await settle();
  // While it's being saved, more is typed.
  keeper.change(saying("Hi!"));
  context.mock.timers.tick(10);
  await settle();
  assert.deepEqual([kept, keeper.id, keeper.state], [["Hi"], "d", "changed-here"]);
  context.mock.timers.tick(PAUSE);
  await settle();
  context.mock.timers.tick(10);
  await settle();
  assert.deepEqual([kept, keeper.version, keeper.state], [["Hi", "Hi!"], 2, "saved"]);

  // Typing that never stops is saved now and then all the same.
  for (let at = 0; at < 12; at++) {
    keeper.change(saying(`Hi! ${at}`));
    context.mock.timers.tick(1000);
    await settle();
  }
  assert.ok(kept.length > 2, kept.join());
});

test("asks when another window changed the draft, and keeps trying when offline", async () => {
  let offline = false;
  const { made, kept, other } = server(() => (offline ? new ApiError(0, "offline") : null));
  const keeper = new DraftKeeper(made, () => undefined, blank, null);
  keeper.change(saying("Mine"));
  await keeper.flush();
  other();
  keeper.change(saying("Mine, more"));
  await assert.rejects(keeper.flush());
  assert.equal(keeper.state, "changed");
  // Nothing more goes until the writer chooses.
  keeper.change(saying("Mine, even more"));
  assert.deepEqual(kept, ["Mine"]);
  await keeper.keepMine(saying("Mine, even more"));
  assert.deepEqual([kept, keeper.state], [["Mine", "Mine, even more"], "saved"]);

  offline = true;
  keeper.change(saying("Last"));
  await assert.rejects(keeper.flush());
  assert.equal(keeper.state, "failed");
  offline = false;
  await keeper.flush();
  assert.deepEqual([kept.at(-1), keeper.state], ["Last", "saved"]);
  // A window that couldn't close goes on.
  keeper.stop();
  keeper.resume();
  keeper.change(saying("Last of all"));
  assert.equal(keeper.state, "changed-here");
  await keeper.flush();
  assert.equal(kept.at(-1), "Last of all");
  keeper.stop();
});
