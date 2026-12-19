import assert from "node:assert/strict";
import { test } from "node:test";

import { describeThen, describeWhen, emptyRule } from "./mail-rules.ts";

test("a rule says which messages it's for in a line", () => {
  const rule = emptyRule("alex@example.com");
  assert.equal(rule.name, "alex@example.com");
  assert.equal(describeWhen(rule.when), "From alex@example.com");
  rule.when.subject = " news ";
  rule.when.without = "invoice";
  rule.when.files = true;
  assert.equal(describeWhen(rule.when), "From alex@example.com, subject has “news”, doesn't have “invoice”, has an attachment");
  assert.equal(describeWhen(emptyRule().when), "");
});

test("and what it does in another", () => {
  const then = emptyRule().then;
  const labels = (id: string) => (id === "bills" ? "Bills" : null);
  assert.equal(describeThen(then, false, labels), "Does nothing");
  then.label = "bills";
  then.archive = true;
  then.read = true;
  assert.equal(describeThen(then, true, labels), "Label Bills, archive, mark as read, then stop");
  // A label that's gone is left out.
  then.label = "gone";
  then.tab = "promotions";
  then.forward = "lee@gmail.com";
  assert.equal(describeThen(then, false, labels), "Move to Promotions, archive, mark as read, forward to lee@gmail.com");
});
