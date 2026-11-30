// Sample documents that between them use every node, mark, and attribute
// of the editor's schema (schema.ts), for the test that the server reads
// and writes them as the editor does (decision 30's "The two schemas
// agree"). Each value is one the server keeps exactly, such as lengths in
// whole twentieths of a point. A new node, mark, or attribute needs a
// sample here, which schema-samples.test.ts checks. Some samples also have
// a page setup, headers and footers, and comment threads, which the editor
// and the server keep beside the body.

import type { PageSetup } from "./page-setup.ts";

/** A picture's hash: a 2 by 2 PNG's, which the server's test has. */
export const SAMPLE_PICTURE = "e6d66889131220f931fddfb05730d647a0992456c63ae0a8154b4ae32ff219ef";

type Json = Record<string, unknown>;

const text = (value: string, ...marks: Json[]): Json =>
  marks.length ? { type: "text", text: value, marks } : { type: "text", text: value };
const mark = (type: string, attrs?: Json): Json => (attrs ? { type, attrs } : { type });
const paragraph = (attrs: Json | null, ...content: Json[]): Json => ({
  type: "paragraph",
  ...(attrs ? { attrs } : {}),
  ...(content.length ? { content } : {}),
});
const plain = (value: string): Json => paragraph(null, text(value));
const doc = (...content: Json[]): Json => ({ type: "doc", content });

export const SAMPLES: Record<string, Json> = {
  empty: doc(paragraph(null)),
  page: doc(plain("On a landscape A4 page, with a first page of its own.")),
  text: doc(
    paragraph(
      null,
      text("Plain, "),
      text("bold", mark("bold")),
      text(", "),
      text("italic", mark("italic")),
      text(", "),
      text("underlined", mark("underline")),
      text(", "),
      text("struck", mark("strike")),
      text(", and "),
      text("code", mark("code")),
      text(". E = mc"),
      text("2", mark("superscript")),
      text(" and H"),
      text("2", mark("subscript")),
      text("O."),
    ),
    paragraph(
      null,
      text("A "),
      text("link", mark("link", { href: "https://example.com/a?b=c" })),
      text(" and a "),
      text("bold link", mark("link", { href: "mailto:someone@example.com" }), mark("bold")),
      { type: "hard_break" },
      text("Red", mark("text_color", { color: "#cc0000" })),
      text(" on yellow", mark("highlight", { color: "#ffff00" })),
      text(", 14 point", mark("font_size", { size: 14 })),
      text(", 10.5 point", mark("font_size", { size: 10.5 })),
      text(", Lora", mark("font_family", { family: "Lora" })),
      text(", light", mark("font_family", { family: "Raleway" }), mark("font_weight", { weight: 300 })),
      text(", light and bold", mark("bold"), mark("font_family", { family: "Raleway" }), mark("font_weight", { weight: 300 })),
      text(
        ", everything",
        mark("link", { href: "https://example.com" }),
        mark("bold"),
        mark("italic"),
        mark("underline"),
        mark("strike"),
        mark("superscript"),
        mark("text_color", { color: "#1a5fb4" }),
        mark("highlight", { color: "#d9ead3" }),
        mark("font_size", { size: 9 }),
        mark("font_family", { family: "Merriweather" }),
        mark("font_weight", { weight: 900 }),
      ),
    ),
    paragraph(null, text('Àccénts, ünïcode, emoji 👩‍👩‍👧 and 𝒳, and <tags> & "quotes"')),
    paragraph(
      null,
      text("Page "),
      text("#", mark("field", { kind: "page" })),
      text(" of "),
      text("#", mark("field", { kind: "pages" })),
    ),
  ),
  paragraphs: doc(
    paragraph({ kind: "title" }, text("Title")),
    paragraph({ kind: "subtitle" }, text("Subtitle")),
    ...[1, 2, 3, 4, 5, 6].map((level) => ({ type: "heading", attrs: { level }, content: [text(`Heading ${level}`)] })),
    {
      type: "heading",
      attrs: {
        level: 2,
        align: "center",
        indent: 36,
        indent_right: 18,
        first_line: 9,
        line_height: 2,
        space_before: 24,
        space_after: 0,
      },
      content: [text("A centered heading")],
    },
    paragraph(
      { align: "justify", indent: 72, indent_right: 36, first_line: 18, line_height: 1.5, space_before: 12, space_after: 7.5 },
      text("Justified, indented, first line in."),
    ),
    paragraph({ align: "right", indent: 36, first_line: -36, line_height: 1 }, text("Right, hanging.")),
    paragraph({ space_before: 0 }, text("No space before.")),
  ),
  lists: doc(
    {
      type: "bullet_list",
      content: [
        { type: "list_item", content: [plain("One")] },
        {
          type: "list_item",
          content: [
            plain("Two"),
            {
              type: "bullet_list",
              attrs: { style: "star" },
              content: [{ type: "list_item", content: [plain("Two, starred")] }],
            },
          ],
        },
      ],
    },
    {
      type: "ordered_list",
      attrs: { order: 3, style: "upper-roman" },
      content: [
        { type: "list_item", content: [plain("Three")] },
        {
          type: "list_item",
          content: [
            plain("Four"),
            {
              type: "ordered_list",
              attrs: { style: "lower-alpha" },
              content: [{ type: "list_item", content: [plain("Four a")] }],
            },
          ],
        },
      ],
    },
    { type: "ordered_list", attrs: { style: "decimal-paren" }, content: [{ type: "list_item", content: [plain("1)")] }] },
    {
      type: "check_list",
      content: [
        { type: "check_item", attrs: { checked: true }, content: [plain("Done")] },
        {
          type: "check_item",
          content: [plain("To do"), { type: "check_list", content: [{ type: "check_item", content: [plain("Inside")] }] }],
        },
      ],
    },
  ),
  blocks: doc(
    { type: "table_of_contents" },
    { type: "table_of_contents", attrs: { style: "dotted" } },
    {
      type: "blockquote",
      content: [plain("Quoted"), { type: "bullet_list", content: [{ type: "list_item", content: [plain("In a quote")] }] }],
    },
    { type: "code_block", content: [text('fn main() {\n    println!("<hi>");\n}')] },
    { type: "code_block" },
    { type: "horizontal_rule" },
    { type: "horizontal_rule", attrs: { thickness: 1.5, color: "#ff0000" } },
    { type: "page_break" },
    { type: "image", attrs: { src: SAMPLE_PICTURE } },
    { type: "image", attrs: { src: SAMPLE_PICTURE, alt: "Four squares", width: 320 } },
    plain("After"),
  ),
  tables: doc(
    {
      type: "table",
      content: [
        {
          type: "table_row",
          attrs: { height: 24 },
          content: [
            { type: "table_header", attrs: { colwidth: [120] }, content: [plain("Name")] },
            { type: "table_header", attrs: { colspan: 2, colwidth: [80, 100] }, content: [plain("Wide")] },
          ],
        },
        {
          type: "table_row",
          content: [
            { type: "table_cell", attrs: { rowspan: 2, background: "#fce5cd" }, content: [plain("Tall")] },
            {
              type: "table_cell",
              attrs: {
                border_top: 1,
                border_right: 0,
                border_bottom: 2.25,
                border_left: 0.5,
                border_color: "#0000ff",
                padding: [5, 7.5, 5, 0],
              },
              content: [plain("Boxed"), { type: "bullet_list", content: [{ type: "list_item", content: [plain("Listed")] }] }],
            },
            { type: "table_cell", content: [paragraph(null)] },
          ],
        },
        {
          type: "table_row",
          content: [
            { type: "table_cell", content: [plain("Bottom")] },
            { type: "table_cell", content: [paragraph(null)] },
          ],
        },
      ],
    },
    {
      // Headers down the side, which have every attribute cells have.
      type: "table",
      content: [
        {
          type: "table_row",
          content: [
            {
              type: "table_header",
              attrs: {
                rowspan: 2,
                background: "#cfe2f3",
                border_top: 0,
                border_right: 3,
                border_bottom: 0,
                border_left: 0,
                border_color: "#999999",
                padding: [0, 10, 0, 10],
              },
              content: [plain("Side")],
            },
            { type: "table_cell", attrs: { colspan: 2, colwidth: [90, 110] }, content: [plain("Spanning")] },
          ],
        },
        {
          type: "table_row",
          content: [
            { type: "table_cell", content: [plain("Left")] },
            { type: "table_cell", content: [plain("Right")] },
          ],
        },
      ],
    },
  ),
  footnotes: doc(
    paragraph(
      null,
      text("A claim"),
      {
        type: "footnote",
        content: [
          text("A source, "),
          text("bold", mark("bold")),
          { type: "hard_break" },
          text("and a link", mark("link", { href: "https://example.com" })),
        ],
      },
      text(" and another"),
      { type: "footnote", content: [text("Second")] },
      text("."),
    ),
  ),
};

/** A sample's page setup and its headers and footers, by the fragment
 * each is in. */
export interface SamplePage {
  setup: PageSetup;
  differentFirst: boolean;
  parts: Partial<Record<"header" | "footer" | "first_header" | "first_footer", Json>>;
}

const pageNumbers = (attrs: Json | null): Json =>
  paragraph(
    attrs,
    text("Page "),
    text("#", mark("field", { kind: "page" })),
    text(" of "),
    text("#", mark("field", { kind: "pages" })),
  );

export const SAMPLE_PAGES: Record<string, SamplePage> = {
  page: {
    setup: { size: "a4", landscape: true, margins: [36, 54.5, 72, 90] },
    differentFirst: true,
    parts: {
      header: doc(paragraph({ align: "right" }, text("Every page", mark("italic")))),
      footer: doc(pageNumbers({ align: "center" })),
      first_header: doc(paragraph(null, text("First page", mark("bold"))), plain("Second line")),
      first_footer: doc(pageNumbers(null)),
    },
  },
  text: {
    setup: { size: "letter", landscape: false, margins: [72, 72, 72, 72] },
    differentFirst: false,
    parts: { header: doc(plain("Only a header")) },
  },
};

/** A comment thread's text: from where `from` first starts to where `to`
 * (or `from`) first ends after it, each inside one run of text. */
export interface SampleComment {
  from: string;
  to?: string;
}

export const SAMPLE_COMMENTS: Record<string, SampleComment[]> = {
  text: [
    // The document's first word, a marked word, from accents to the
    // paragraph's end after emoji, and the same word as another thread.
    { from: "Plain" },
    { from: "bold", to: "bold" },
    { from: "ünïcode", to: '"quotes"' },
    { from: "Plain", to: "bold" },
  ],
  paragraphs: [{ from: "Subtitle", to: "Heading 2" }, { from: "Heading 4" }],
  lists: [{ from: "Two, starred" }, { from: "Done", to: "Inside" }],
  tables: [{ from: "Boxed" }, { from: "Name", to: "Tall" }],
  footnotes: [{ from: "A claim", to: " and another" }],
  page: [{ from: "landscape A4" }],
};
