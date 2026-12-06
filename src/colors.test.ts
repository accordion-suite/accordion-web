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

// Color-blind friendly colors (decision 38). Each kind of color blindness
// is simulated (Machado, Oliveira, and Fernandes, 2009, full severity, on
// linear RGB), and colors are compared in OKLab, times 100: below about 5,
// two colors look the same at a glance.

const SIMULATIONS: Record<string, number[][] | null> = {
  typical: null,
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function linear(hex: string): number[] {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `${hex} is a six-digit hex color`);
  return [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

/** OKLab, times 100, as someone with `vision` sees the color. */
function seen(hex: string, vision: string): number[] {
  let rgb = linear(hex);
  const m = SIMULATIONS[vision];
  if (m) rgb = m.map((row) => Math.min(1, Math.max(0, row[0]! * rgb[0]! + row[1]! * rgb[1]! + row[2]! * rgb[2]!)));
  const [r, g, b] = rgb as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    100 * (0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s),
    100 * (1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s),
    100 * (0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s),
  ];
}

function distance(a: string, b: string, vision = "typical"): number {
  const [x, y] = [seen(a, vision), seen(b, vision)];
  return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!);
}

/** The groups whose colors must stay apart, with how far, and each one's
 * tokens. Folders include the uncolored folder; notes rely on patterns. */
const GROUPS: { name: string; floor: number; tokens: (all: Map<string, string>) => string[] }[] = [
  { name: "status", floor: 6, tokens: () => ["--ok", "--warning", "--error"] },
  {
    name: "folders",
    floor: 8,
    tokens: (all) => [...all.keys()].filter((k) => k.startsWith("--folder-")).concat("--kind-folder"),
  },
  {
    name: "file types",
    floor: 5,
    tokens: (all) => [...all.keys()].filter((k) => k.startsWith("--kind-") && k !== "--kind-folder"),
  },
  { name: "code", floor: 10, tokens: (all) => [...all.keys()].filter((k) => k.startsWith("--code-")) },
  { name: "carets", floor: 5, tokens: (all) => [...all.keys()].filter((k) => k.startsWith("--caret-")) },
];

function visionPage(
  version: "light" | "dark",
  chosen: boolean,
  friendly = true,
  style: Style = "bubble",
  color: Color = "blue",
): Page {
  const base = page(style, color, version, chosen);
  if (friendly) base.attrs["data-vision"] = "friendly";
  return base;
}

test("color-blind friendly colors stay apart with each kind of color blindness", () => {
  const failures: string[] = [];
  for (const version of VERSIONS) {
    const tokens = tokensFor(rules, visionPage(version, true));
    for (const group of GROUPS) {
      const names = group.tokens(tokens);
      assert.ok(names.length >= 3, `${group.name} has tokens`);
      for (const vision of Object.keys(SIMULATIONS))
        for (let i = 0; i < names.length; i++)
          for (let j = i + 1; j < names.length; j++) {
            const d = distance(tokens.get(names[i]!)!, tokens.get(names[j]!)!, vision);
            if (d < group.floor)
              failures.push(`${version} ${vision}: ${names[i]} and ${names[j]} are ${d.toFixed(1)} apart, needs ${group.floor}`);
          }
    }
  }
  assert.deepEqual(failures, []);
});

test("color-blind friendly colors still look like their names", () => {
  const failures: string[] = [];
  for (const version of VERSIONS) {
    const standard = tokensFor(rules, visionPage(version, true, false));
    const friendly = tokensFor(rules, visionPage(version, true));
    const groups = [...GROUPS.map((g) => g.tokens(friendly)), [...friendly.keys()].filter((k) => k.startsWith("--note-"))];
    for (const names of groups)
      for (const name of names) {
        const own = distance(friendly.get(name)!, standard.get(name)!);
        for (const other of names)
          if (other !== name && distance(friendly.get(name)!, standard.get(other)!) < own)
            failures.push(`${version}: ${name} looks more like today's ${other}`);
      }
  }
  assert.deepEqual(failures, []);
});

test("color-blind friendly colors pass contrast in every style and color", () => {
  const failures: string[] = [];
  const check = (where: string, fg: string, bg: string, needs: number) => {
    const ratio = contrast(fg, bg);
    if (ratio < needs) failures.push(`${where}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${needs}:1`);
  };
  for (const style of STYLES)
    for (const color of COLORS)
      for (const version of VERSIONS) {
        const tokens = tokensFor(rules, visionPage(version, true, true, style, color));
        const where = `${style} ${color} ${version}`;
        const panel = tokens.get("--panel")!;
        for (const status of ["--ok", "--warning", "--error"]) {
          check(`${where} ${status}`, tokens.get(status)!, panel, 4.5);
          check(`${where} ${status}-soft`, tokens.get(status)!, tokens.get(`${status}-soft`)!, 4.5);
        }
        for (const [name, value] of tokens) {
          if (name.startsWith("--code-")) check(`${where} ${name}`, value, panel, 4.5);
          if (name.startsWith("--caret-")) check(`${where} ${name}`, "#ffffff", value, 4.5);
          if (name.startsWith("--note-")) check(`${where} ${name}`, tokens.get("--text")!, value, version === "light" ? 9 : 7);
          if (/^--(folder|kind)-/.test(name)) check(`${where} ${name}`, value, panel, name.includes("yellow") ? 2.5 : 3);
        }
      }
  assert.deepEqual(failures, []);
});

test("color-blind friendly colors look the same chosen or from the device", () => {
  for (const version of VERSIONS)
    assert.deepEqual(tokensFor(rules, visionPage(version, true)), tokensFor(rules, visionPage(version, false)), version);
});

test("every note color and file type has a pattern of its own", () => {
  const css = readFileSync(join(process.cwd(), "src", "app.css"), "utf8");
  const owners = [...css.matchAll(/:root\[data-vision="friendly"\] :is\(([^)]*)\) \{\s*--pattern:/g)].map((m) =>
    m[1]!.split(",").map((s) => s.trim().slice(1)),
  );
  const tokens = tokensFor(rules, visionPage("light", true));
  const notes = [...tokens.keys()].filter((k) => k.startsWith("--note-")).map((k) => k.replace("--", ""));
  const kinds = [...tokens.keys()]
    .filter((k) => k.startsWith("--kind-") && k !== "--kind-folder" && k !== "--kind-file")
    .map((k) => k.replace("--kind-", "storage-"));
  for (const owner of [...notes, ...kinds]) {
    const patterns = owners.filter((list) => list.includes(owner));
    assert.equal(patterns.length, 1, `${owner} has one pattern`);
  }
  // No two notes, or two file types, share one.
  for (const list of owners) {
    assert.ok(list.filter((o) => o.startsWith("note-")).length <= 1, list.join(", "));
    assert.ok(list.filter((o) => o.startsWith("storage-")).length <= 1, list.join(", "));
  }
});
