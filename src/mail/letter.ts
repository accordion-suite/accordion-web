// The text of a message being written: what it can hold, and how it's
// written for sending, as a page and as plain text. Like Gmail's, each line
// is a line of its own with no space under it, so what's typed is what
// arrives, whichever program shows it.

import { type DOMOutputSpec, Fragment, type Mark, type Node, type NodeType, type MarkType, Schema } from "prosemirror-model";

import { safeLink } from "../shell/links.ts";

/** Whether an element holds only text, so it's one line. */
function isLine(dom: HTMLElement): boolean {
  return !Array.from(dom.children).some((child) => BLOCKS.test(child.tagName) || child.querySelector(BLOCK_TAGS));
}
const BLOCK_TAGS = "div, p, ul, ol, li, blockquote, table, h1, h2, h3, h4, h5, h6, pre, hr";
const BLOCKS = /^(DIV|P|UL|OL|LI|BLOCKQUOTE|TABLE|H[1-6]|PRE|HR)$/;

/** An empty line is written with a line break in it, which isn't text. */
function isEmptyLine(dom: HTMLElement): boolean {
  return dom.childNodes.length === 1 && dom.firstChild!.nodeName === "BR";
}

export const letterSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      content: "inline*",
      group: "block",
      parseDOM: ["div", "p"].flatMap((tag) => [
        {
          tag,
          priority: 60,
          getAttrs: (dom: HTMLElement) => (isEmptyLine(dom) ? null : false),
          getContent: () => Fragment.empty,
        },
        { tag, getAttrs: (dom: HTMLElement) => (isLine(dom) ? null : false) },
      ]),
      toDOM: (): DOMOutputSpec => ["div", 0],
    },
    blockquote: {
      content: "block+",
      group: "block",
      defining: true,
      parseDOM: [{ tag: "blockquote" }],
      toDOM: (): DOMOutputSpec => ["blockquote", 0],
    },
    bullet_list: {
      content: "list_item+",
      group: "block",
      parseDOM: [{ tag: "ul" }],
      toDOM: (): DOMOutputSpec => ["ul", 0],
    },
    ordered_list: {
      content: "list_item+",
      group: "block",
      attrs: { order: { default: 1 } },
      parseDOM: [{ tag: "ol", getAttrs: (dom) => ({ order: Number((dom as HTMLElement).getAttribute("start")) || 1 }) }],
      toDOM: (node): DOMOutputSpec => ["ol", node.attrs["order"] === 1 ? {} : { start: node.attrs["order"] as number }, 0],
    },
    list_item: {
      content: "paragraph block*",
      defining: true,
      parseDOM: [{ tag: "li" }],
      toDOM: (): DOMOutputSpec => ["li", 0],
    },
    text: { group: "inline" },
    hard_break: {
      inline: true,
      group: "inline",
      selectable: false,
      parseDOM: [{ tag: "br" }],
      toDOM: (): DOMOutputSpec => ["br"],
      leafText: () => "\n",
    },
    /** A picture in the text: one of the draft's files, by its ID. Pictures
     * from anywhere else are left out of pasted text. */
    picture: {
      inline: true,
      group: "inline",
      draggable: true,
      attrs: { id: {}, name: { default: "" } },
      parseDOM: [
        {
          tag: "img",
          getAttrs: (dom) => {
            const image = dom as HTMLElement;
            const source = image.getAttribute("data-cid") ?? image.getAttribute("src") ?? "";
            const id = source.replace(/^cid:/, "");
            return pictureAddress(id) ? { id, name: image.getAttribute("alt") ?? "" } : false;
          },
        },
      ],
      toDOM: (node): DOMOutputSpec => {
        const id = node.attrs["id"] as string;
        return ["img", { src: pictureAddress(id) ?? "", alt: node.attrs["name"] as string, "data-cid": id }];
      },
    },
  },
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [
        {
          tag: "a[href]",
          getAttrs: (dom) => {
            const href = safeLink((dom as HTMLElement).getAttribute("href") ?? "");
            return href ? { href } : false;
          },
        },
      ],
      toDOM: (mark): DOMOutputSpec => ["a", { href: mark.attrs["href"] as string, title: mark.attrs["href"] as string }, 0],
    },
    strong: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: (): DOMOutputSpec => ["b", 0] },
    em: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: (): DOMOutputSpec => ["i", 0] },
    underline: { parseDOM: [{ tag: "u" }], toDOM: (): DOMOutputSpec => ["u", 0] },
    strike: { parseDOM: [{ tag: "s" }, { tag: "strike" }, { tag: "del" }], toDOM: (): DOMOutputSpec => ["s", 0] },
  },
});

export const nodes = letterSchema.nodes as Record<
  "doc" | "paragraph" | "blockquote" | "bullet_list" | "ordered_list" | "list_item" | "hard_break" | "picture",
  NodeType
>;
export const marks = letterSchema.marks as Record<"link" | "strong" | "em" | "underline" | "strike", MarkType>;

/** Where a picture's file is, from its ID, such as
 * `f2.0123…@accordion`: the draft's number and the file's. Null if it isn't
 * one of Mail's. */
export function pictureAddress(id: string): string | null {
  const parts = /^f(\d{1,9})\.([0-9a-f]{32})@accordion$/.exec(id);
  return parts ? `/api/mail/messages/${parts[2]}/parts/${parts[1]}?show=1` : null;
}

/** An empty message. */
export function emptyLetter(): Node {
  return nodes.doc.create(null, nodes.paragraph.create());
}

/** Whether there's nothing in the text but spaces. */
export function isBlank(doc: Node): boolean {
  let blank = true;
  doc.descendants((node) => {
    if (node.type === nodes.picture || (node.isText && node.text!.trim() !== "")) blank = false;
    return blank;
  });
  return blank;
}

// Writing the page.

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function escaped(text: string): string {
  return text.replace(/[&<>"]/g, (found) => ESCAPES[found]!);
}

/** Marks' tags, outermost first, so neighbors share them. */
const TAGS: readonly [keyof typeof marks, string][] = [
  ["link", "a"],
  ["strong", "b"],
  ["em", "i"],
  ["underline", "u"],
  ["strike", "s"],
];

function openTag(mark: Mark): string {
  if (mark.type === marks.link) return `<a href="${escaped(mark.attrs["href"] as string)}">`;
  return `<${TAGS.find(([name]) => marks[name] === mark.type)![1]}>`;
}

function closeTag(mark: Mark): string {
  return `</${TAGS.find(([name]) => marks[name] === mark.type)![1]}>`;
}

/** A line's text. Runs of spaces are kept, as they show in the editor. */
function inlineHtml(line: Node): string {
  let html = "";
  let open: Mark[] = [];
  line.forEach((child) => {
    const wanted = TAGS.flatMap(([name]) => child.marks.filter((mark) => mark.type === marks[name]));
    let same = 0;
    while (same < open.length && same < wanted.length && open[same]!.eq(wanted[same]!)) same += 1;
    for (const mark of open.slice(same).reverse()) html += closeTag(mark);
    for (const mark of wanted.slice(same)) html += openTag(mark);
    open = wanted;
    if (child.isText)
      html += escaped(child.text!).replace(
        / {2,}|^ | $/g,
        (spaces) => "&nbsp;".repeat(spaces.length - 1) + (spaces.length > 1 ? " " : "&nbsp;"),
      );
    else if (child.type === nodes.hard_break) html += "<br>";
    else if (child.type === nodes.picture) {
      html += `<img src="cid:${escaped(child.attrs["id"] as string)}" alt="${escaped(child.attrs["name"] as string)}" style="max-width:100%">`;
    }
  });
  for (const mark of open.reverse()) html += closeTag(mark);
  return html;
}

const QUOTE_STYLE = "margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex";

function blockHtml(node: Node): string {
  switch (node.type) {
    case nodes.paragraph:
      return `<div>${inlineHtml(node) || "<br>"}</div>`;
    case nodes.blockquote:
      return `<blockquote style="${QUOTE_STYLE}">${blocksHtml(node)}</blockquote>`;
    case nodes.bullet_list:
      return `<ul style="margin:0">${blocksHtml(node)}</ul>`;
    case nodes.ordered_list: {
      const order = node.attrs["order"] as number;
      return `<ol${order === 1 ? "" : ` start="${order}"`} style="margin:0">${blocksHtml(node)}</ol>`;
    }
    case nodes.list_item: {
      // The item's first line is the item itself, as people's own mail
      // programs write lists.
      const rest = node.children.slice(1).map(blockHtml).join("");
      return `<li>${inlineHtml(node.firstChild!) || "<br>"}${rest}</li>`;
    }
    default:
      return "";
  }
}

function blocksHtml(node: Node): string {
  return node.children.map(blockHtml).join("");
}

/** The text as the inside of a page. */
export function letterHtml(doc: Node): string {
  return blocksHtml(doc);
}

// Writing the plain text.

function inlineText(line: Node): string {
  let text = "";
  let link: { href: string; text: string } | null = null;
  const endLink = () => {
    // A link that says where it goes needn't say it twice.
    if (link && !link.href.includes(link.text.trim())) text += ` <${link.href}>`;
    link = null;
  };
  line.forEach((child) => {
    const href = child.marks.find((mark) => mark.type === marks.link)?.attrs["href"] as string | undefined;
    if (link && link.href !== href) endLink();
    const own = child.isText
      ? child.text!
      : child.type === nodes.hard_break
        ? "\n"
        : child.type === nodes.picture
          ? `[${(child.attrs["name"] as string) || "picture"}]`
          : "";
    text += own;
    if (href) link = { href, text: (link?.text ?? "") + own };
  });
  endLink();
  return text;
}

function blockText(node: Node): string[] {
  switch (node.type) {
    case nodes.paragraph:
      return inlineText(node).split("\n");
    case nodes.blockquote:
      return blocksText(node).map((line) => (line === "" ? ">" : line.startsWith(">") ? `>${line}` : `> ${line}`));
    case nodes.bullet_list:
      return node.children.flatMap((item) => itemText(item, "- "));
    case nodes.ordered_list:
      return node.children.flatMap((item, at) => itemText(item, `${(node.attrs["order"] as number) + at}. `));
    default:
      return blocksText(node);
  }
}

function itemText(item: Node, marker: string): string[] {
  return blocksText(item).map((line, at) => (at === 0 ? marker : " ".repeat(marker.length)) + line);
}

function blocksText(node: Node): string[] {
  return node.children.flatMap(blockText);
}

/** The text on its own, for programs that don't show pages. */
export function letterText(doc: Node): string {
  return blocksText(doc).join("\n");
}
