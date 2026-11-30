// The two schemas agree (decision 30): the editor's Yjs states of the
// sample documents are what accordion-docs' test reads, and the states the
// server writes back from what it read must give the editor the same
// documents. Both sides keep copies of both files, so each repo's tests
// run alone, and on a computer with both repos, each checks the other's
// copies are the same. `UPDATE_SCHEMA_FIXTURES=1 npm test` writes the
// editor's file in both places.

import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import type { Mark, Node } from "prosemirror-model";
import { prosemirrorToYXmlFragment, yXmlFragmentToProseMirrorRootNode } from "y-prosemirror";
import * as Y from "yjs";

import { SAMPLES } from "./schema-samples.ts";
import { schema } from "./schema.ts";

const HERE = join(process.cwd(), "src", "docs", "schema-fixtures");
const SERVER_COPY = join(process.cwd(), "..", "accordion-docs", "crates", "accordion-docs", "tests", "schema");
const UPDATE = process.env["UPDATE_SCHEMA_FIXTURES"] === "1";

function samples(): [string, Node][] {
  return Object.entries(SAMPLES).map(([name, json]) => {
    const node = schema.nodeFromJSON(json);
    node.check();
    return [name, node];
  });
}

/** The editor's state of `node`, written as the editor writes a document,
 * the same each time. */
function editorState(node: Node): string {
  const doc = new Y.Doc();
  doc.clientID = 1;
  prosemirrorToYXmlFragment(node, doc.getXmlFragment("prosemirror"));
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
}

function fromState(state: string): Node {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(state, "base64"));
  return yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment("prosemirror"), schema);
}

function readFixture(dir: string, name: string): Record<string, string> {
  return JSON.parse(readFileSync(join(dir, name), "utf8")) as Record<string, string>;
}

function fixtureText(states: Record<string, string>): string {
  return `${JSON.stringify(states, Object.keys(states).sort(), 2)}\n`;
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
  for (const [, node] of samples()) {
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
});

test("the editor's states of the samples are the server test's", () => {
  const states = Object.fromEntries(samples().map(([name, node]) => [name, editorState(node)]));
  if (UPDATE) {
    writeFileSync(join(HERE, "editor.json"), fixtureText(states));
    if (existsSync(SERVER_COPY)) writeFileSync(join(SERVER_COPY, "editor.json"), fixtureText(states));
  }
  assert.deepEqual(
    readFixture(HERE, "editor.json"),
    states,
    "run UPDATE_SCHEMA_FIXTURES=1 npm test, then accordion-docs' schema test",
  );
});

test("the server's states read back as the samples", () => {
  const server = readFixture(HERE, "server.json");
  for (const [name, node] of samples()) {
    const state = server[name];
    assert.ok(state, `no server state for ${name}: run accordion-docs' schema test with UPDATE_SCHEMA_FIXTURES=1`);
    const read = fromState(state);
    read.check();
    assert.deepEqual(read.toJSON(), node.toJSON(), name);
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
