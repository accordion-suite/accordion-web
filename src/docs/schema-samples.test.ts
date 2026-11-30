// The two schemas agree (decision 30): the editor's Yjs states of the
// sample documents, with their page setups, headers, footers, and comment
// threads' positions, are what accordion-docs' test reads, and the states
// and positions the server writes back from what it read must give the
// editor the same documents and threads. Both sides keep copies of both
// files, so each repo's tests run alone, and on a computer with both repos,
// each checks the other's copies are the same.
// `UPDATE_SCHEMA_FIXTURES=1 npm test` writes the editor's file in both
// places.

import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import type { Mark, Node } from "prosemirror-model";
import {
  absolutePositionToRelativePosition,
  initProseMirrorDoc,
  prosemirrorToYXmlFragment,
  relativePositionToAbsolutePosition,
} from "y-prosemirror";
import * as Y from "yjs";

import { PAGE, readPage, writePage } from "./page-setup.ts";
import { readParts, setDifferentFirst } from "./parts.ts";
import { SAMPLE_COMMENTS, SAMPLE_PAGES, SAMPLES, type SampleComment, type SamplePage } from "./schema-samples.ts";
import { schema } from "./schema.ts";

const HERE = join(process.cwd(), "src", "docs", "schema-fixtures");
const SERVER_COPY = join(process.cwd(), "..", "accordion-docs", "crates", "accordion-docs", "tests", "schema");
const UPDATE = process.env["UPDATE_SCHEMA_FIXTURES"] === "1";
const BODY = "prosemirror";
const PART_NAMES = ["header", "footer", "first_header", "first_footer"] as const;

/** A comment thread's text and its ends, as the editor sends them to the
 * server: Yjs relative positions in base64. */
interface Anchored {
  quote: string;
  start: string;
  end: string;
}

/** A sample as one side wrote it. */
interface Written {
  state: string;
  comments?: Anchored[];
}

function samples(): [string, Node][] {
  return Object.entries(SAMPLES).map(([name, json]) => {
    const node = schema.nodeFromJSON(json);
    node.check();
    return [name, node];
  });
}

function partNodes(page: SamplePage): [string, Node][] {
  return Object.entries(page.parts).map(([name, json]) => {
    const node = schema.nodeFromJSON(json);
    node.check();
    return [name, node];
  });
}

/** Where `text` first starts at or after `after`, inside one run. */
function find(doc: Node, text: string, after: number): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (found >= 0) return false;
    if (!node.isText) return true;
    const index = node.text!.indexOf(text, Math.max(0, after - pos));
    if (index >= 0) found = pos + index;
    return false;
  });
  assert.ok(found >= 0, `no "${text}" in the sample`);
  return found;
}

function rangeOf(doc: Node, comment: SampleComment): { from: number; to: number } {
  const from = find(doc, comment.from, 0);
  const last = comment.to ?? comment.from;
  return { from, to: find(doc, last, from) + last.length };
}

/** A thread's text as the server reads it from where its ends are: lines
 * apart, without footnotes, so it shows exactly where each end is. */
function quote(doc: Node, from: number, to: number): string {
  let text = "";
  let lines = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === "footnote") return false;
    if (node.isTextblock && !node.type.spec.code && lines++ > 0) text += "\n";
    if (node.isText) text += node.text!.slice(Math.max(from, pos) - pos, to - pos);
    if (node.type.name === "hard_break") text += "\n";
    return true;
  });
  return text.trim();
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/** The editor's state of a sample, written as the editor writes a document
 * and its page, the same each time, with its threads' positions taken as
 * the editor takes them. */
function editorWrites(name: string, node: Node): Written {
  const doc = new Y.Doc();
  doc.clientID = 1;
  const body = doc.getXmlFragment(BODY);
  prosemirrorToYXmlFragment(node, body);
  const page = SAMPLE_PAGES[name];
  if (page) {
    writePage(doc.getMap(PAGE), page.setup);
    setDifferentFirst(doc, page.differentFirst);
    for (const [part, partNode] of partNodes(page)) prosemirrorToYXmlFragment(partNode, doc.getXmlFragment(part));
  }
  const written: Written = { state: base64(Y.encodeStateAsUpdate(doc)) };
  const comments = SAMPLE_COMMENTS[name];
  if (comments) {
    const { doc: shown, mapping } = initProseMirrorDoc(body, schema);
    const at = (pos: number) => base64(Y.encodeRelativePosition(absolutePositionToRelativePosition(pos, body, mapping)));
    written.comments = comments.map((comment) => {
      const { from, to } = rangeOf(shown, comment);
      return { quote: quote(shown, from, to), start: at(from), end: at(to) };
    });
  }
  return written;
}

function readFixture(dir: string, name: string): Record<string, Written> {
  return JSON.parse(readFileSync(join(dir, name), "utf8")) as Record<string, Written>;
}

/** The file's text, keys in order at every level, as the server writes. */
function fixtureText(written: Record<string, Written>): string {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sorted)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([key, inner]) => [key, sorted(inner)]),
          )
        : value;
  return `${JSON.stringify(sorted(written), null, 2)}\n`;
}

test("the samples use every node, mark, and attribute", () => {
  const seen = new Set<string>();
  const note = (kind: string, attrs: Record<string, unknown>, specs: Record<string, { default?: unknown }>) => {
    seen.add(kind);
    for (const [name, value] of Object.entries(attrs)) {
      const spec = specs[name];
      if (spec && (!("default" in spec) || JSON.stringify(spec.default) !== JSON.stringify(value))) seen.add(`${kind}.${name}`);
    }
  };
  const nodes = [...samples(), ...Object.values(SAMPLE_PAGES).flatMap(partNodes)];
  for (const [, node] of nodes) {
    node.descendants((child) => {
      note(child.type.name, child.attrs, child.type.spec.attrs ?? {});
      child.marks.forEach((mark: Mark) => note(mark.type.name, mark.attrs, mark.type.spec.attrs ?? {}));
    });
  }
  const missing: string[] = [];
  for (const type of [...Object.values(schema.nodes), ...Object.values(schema.marks)]) {
    if (type.name === "doc" || type.name === "text") continue;
    if (!seen.has(type.name)) missing.push(type.name);
    for (const name of Object.keys(type.spec.attrs ?? {})) {
      if (!seen.has(`${type.name}.${name}`)) missing.push(`${type.name}.${name}`);
    }
  }
  assert.deepEqual(missing, [], "add samples to schema-samples.ts that use these");
  for (const name of [...Object.keys(SAMPLE_PAGES), ...Object.keys(SAMPLE_COMMENTS)]) {
    assert.ok(SAMPLES[name], `${name} isn't a sample`);
  }
});

test("the editor's states of the samples are the server test's", () => {
  const written = Object.fromEntries(samples().map(([name, node]) => [name, editorWrites(name, node)]));
  const text = fixtureText(written);
  if (UPDATE) {
    writeFileSync(join(HERE, "editor.json"), text);
    if (existsSync(SERVER_COPY)) writeFileSync(join(SERVER_COPY, "editor.json"), text);
  }
  assert.equal(
    readFileSync(join(HERE, "editor.json"), "utf8"),
    text,
    "run UPDATE_SCHEMA_FIXTURES=1 npm test, then accordion-docs' schema test",
  );
});

test("the editor's threads are on their text", () => {
  for (const [name, written] of Object.entries(readFixture(HERE, "editor.json"))) {
    const comments = SAMPLE_COMMENTS[name] ?? [];
    assert.equal(written.comments?.length ?? 0, comments.length, name);
    for (const [index, comment] of comments.entries()) {
      const expected = comment.to ? undefined : comment.from;
      if (expected) assert.equal(written.comments![index]!.quote, expected.trim(), `${name}: ${comment.from}`);
    }
  }
});

test("the server's states read back as the samples", () => {
  const server = readFixture(HERE, "server.json");
  for (const [name, node] of samples()) {
    const written = server[name];
    assert.ok(written, `no server state for ${name}: run accordion-docs' schema test with UPDATE_SCHEMA_FIXTURES=1`);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Buffer.from(written.state, "base64"));
    const body = doc.getXmlFragment(BODY);
    const { doc: read, mapping } = initProseMirrorDoc(body, schema);
    read.check();
    assert.deepEqual(read.toJSON(), node.toJSON(), name);

    // The page and its headers and footers.
    const page = SAMPLE_PAGES[name];
    assert.deepEqual(readPage(doc.getMap(PAGE)), page?.setup ?? null, `${name}: page setup`);
    const parts = readParts(doc);
    assert.equal(parts.differentFirst, page?.differentFirst ?? false, `${name}: different first page`);
    const expected = Object.fromEntries(page ? partNodes(page) : []);
    const shown = {
      header: parts.header,
      footer: parts.footer,
      first_header: parts.firstHeader,
      first_footer: parts.firstFooter,
    };
    for (const part of PART_NAMES) {
      assert.deepEqual(shown[part]?.toJSON() ?? null, expected[part]?.toJSON() ?? null, `${name}: ${part}`);
    }

    // The threads the server placed, where the editor finds them.
    const comments = SAMPLE_COMMENTS[name] ?? [];
    assert.equal(written.comments?.length ?? 0, comments.length, `${name}: threads`);
    for (const [index, comment] of comments.entries()) {
      const anchored: Anchored = written.comments![index]!;
      const at = (anchor: string): number | null =>
        relativePositionToAbsolutePosition(doc, body, Y.decodeRelativePosition(Buffer.from(anchor, "base64")), mapping);
      const from = at(anchored.start);
      const to = at(anchored.end);
      assert.ok(from !== null && to !== null, `${name}: ${comment.from} isn't placed`);
      const range = rangeOf(read, comment);
      assert.deepEqual({ from, to }, range, `${name}: ${comment.from}`);
      assert.equal(quote(read, from, to), anchored.quote, `${name}: ${comment.from}`);
    }
  }
});

test("both repos have the same states", (t) => {
  if (!existsSync(SERVER_COPY) || UPDATE) {
    t.skip(UPDATE ? "the states are being written" : "accordion-docs isn't beside this repo");
    return;
  }
  for (const file of ["editor.json", "server.json"]) {
    assert.equal(readFileSync(join(SERVER_COPY, file), "utf8"), readFileSync(join(HERE, file), "utf8"), file);
  }
});
