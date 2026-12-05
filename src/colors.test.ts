// Every style, color, and light or dark version stays readable (decision
// 36). The test reads app.css itself and works out each combination's
// tokens the way a browser's cascade does, so a new or changed color, or a
// mistyped selector, can't ship unreadable or quietly fall back to Blue.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { COLORS, type Color, type Style, SWATCHES } from "./shell/appearance.ts";

type Rule = { media: string | null; selector: string; tokens: Map<string, string>; order: number };

/** The rules that set tokens on the page itself: selectors made only of
 * :root, attributes, and :not(attribute), at the top or in an @media. */
function rootRules(css: string): Rule[] {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  let depth = 0;
  let start = 0;
  let media: string | null = null;
  let selector = "";
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      const head = css.slice(start, i).trim();
      if (depth === 0 && head.startsWith("@media")) media = head.slice(6).trim();
      else if (depth === 0 && head.startsWith("@")) media = "@other";
      else selector = head;
      depth++;
      start = i + 1;
    } else if (ch === "}") {
      const body = css.slice(start, i);
      if ((depth === 1 && media === null) || (depth === 2 && media !== null)) {
        for (const one of selector.split(",").map((s) => s.trim())) {
          if (!/^:root(\[[^\]]+\]|:not\(\[[^\]]+\]\))*$/.test(one)) continue;
          const tokens = new Map<string, string>();
          for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(m[1]!, m[2]!.trim());
          rules.push({ media, selector: one, tokens, order: rules.length });
        }
      }
      depth--;
      if (depth === 0) media = null;
      start = i + 1;
    } else if (ch === ";" && depth === 0) {
      start = i + 1;
    }
  }
  return rules;
}

type Page = { attrs: Record<string, string>; prefersDark: boolean };

/** Whether a rule applies, and how much its selector weighs. */
function match(rule: Rule, page: Page): number | null {
  if (rule.media === "@other") return null;
  if (rule.media !== null && rule.media !== "(prefers-color-scheme: dark)") return null;
  if (rule.media !== null && !page.prefersDark) return null;
  let weight = 1;
  for (const m of rule.selector.slice(5).matchAll(/(:not\()?\[([\w-]+)="([^"]*)"\]\)?/g)) {
    const has = page.attrs[m[2]!] === m[3];
    if (m[1] ? has : !has) return null;
    weight++;
  }
  return weight;
}

function tokensFor(rules: Rule[], page: Page): Map<string, string> {
  const applied = rules
    .map((rule) => ({ rule, weight: match(rule, page) }))
    .filter((r) => r.weight !== null)
    .sort((a, b) => a.weight! - b.weight! || a.rule.order - b.rule.order);
  const tokens = new Map<string, string>();
  for (const { rule } of applied) for (const [k, v] of rule.tokens) tokens.set(k, v);
  return tokens;
}

function luminance(hex: string): number {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `${hex} is a six-digit hex color`);
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

const PAIRS: [string, string, number][] = [
  ["--accent-text", "--accent", 4.5],
  ["--accent", "--panel", 4.5],
  ["--on-accent-soft", "--accent-soft", 4.5],
  ["--focus", "--panel", 3],
  ["--focus", "--page", 3],
  ["--text", "--selected", 4.5],
  ["--muted", "--surface", 4.5],
];
const STYLES: Style[] = ["bubble", "slate"];
const VERSIONS = ["light", "dark"] as const;

const rules = rootRules(readFileSync(join(process.cwd(), "src", "app.css"), "utf8"));

function page(style: Style, color: Color, version: "light" | "dark", chosen: boolean): Page {
  const attrs: Record<string, string> = {};
  if (style !== "bubble") attrs["data-style"] = style;
  if (color !== "blue") attrs["data-color"] = color;
  // Chosen in Settings, against a device set the other way; or Auto,
  // following the device.
  if (chosen) attrs["data-theme"] = version;
  return { attrs, prefersDark: chosen ? version === "light" : version === "dark" };
}

test("every style, color, and version passes contrast", () => {
  const failures: string[] = [];
  for (const style of STYLES)
    for (const color of COLORS)
      for (const version of VERSIONS) {
        const tokens = tokensFor(rules, page(style, color, version, true));
        for (const [fg, bg, needs] of PAIRS) {
          const ratio = contrast(tokens.get(fg)!, tokens.get(bg)!);
          if (ratio < needs)
            failures.push(`${style} ${color} ${version}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${needs}:1`);
        }
      }
  assert.deepEqual(failures, []);
});

test("choosing light or dark looks the same as a device set to it", () => {
  for (const style of STYLES)
    for (const color of COLORS)
      for (const version of VERSIONS)
        assert.deepEqual(
          tokensFor(rules, page(style, color, version, true)),
          tokensFor(rules, page(style, color, version, false)),
          `${style} ${color} ${version}`,
        );
});

test("each color has its own accent, light and dark", () => {
  for (const version of VERSIONS) {
    const accents = COLORS.map((color) => tokensFor(rules, page("bubble", color, version, true)).get("--accent"));
    assert.equal(new Set(accents).size, COLORS.length, `${version}: ${accents.join(", ")}`);
  }
});

test("Slate's grays stay neutral in every color, and Bubble's follow it", () => {
  const grays = ["--text", "--muted", "--page", "--panel", "--surface", "--surface-strong", "--border"];
  for (const version of VERSIONS) {
    const slate = tokensFor(rules, page("slate", "blue", version, true));
    const blue = tokensFor(rules, page("bubble", "blue", version, true));
    for (const color of COLORS) {
      const slateTokens = tokensFor(rules, page("slate", color, version, true));
      for (const gray of grays) assert.equal(slateTokens.get(gray), slate.get(gray), `slate ${color} ${version} ${gray}`);
      if (color === "blue") continue;
      const bubble = tokensFor(rules, page("bubble", color, version, true));
      assert.notEqual(bubble.get("--surface"), blue.get("--surface"), `bubble ${color} ${version} --surface`);
    }
  }
});

test("Appearance's swatches show each color's own accent", () => {
  for (const color of COLORS) {
    const [light, dark] = SWATCHES[color];
    assert.equal(tokensFor(rules, page("bubble", color, "light", true)).get("--accent"), light, `${color} light`);
    assert.equal(tokensFor(rules, page("bubble", color, "dark", true)).get("--accent"), dark, `${color} dark`);
  }
});
