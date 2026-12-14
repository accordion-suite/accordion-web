// The text of a message being written, as formatted text. ProseMirror edits
// it, as in Docs and Notes, with Gmail's shortcuts.

import { baseKeymap, chainCommands, exitCode, lift, toggleMark, wrapIn } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { InputRule, inputRules, undoInputRule, wrappingInputRule } from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import {
  DOMParser as LetterParser,
  Fragment,
  type MarkType,
  type Node,
  type NodeType,
  type ResolvedPos,
  Slice,
} from "prosemirror-model";
import { liftListItem, sinkListItem, splitListItem, wrapInList } from "prosemirror-schema-list";
import { type Command, EditorState, Plugin, Selection, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

import {
  BoldIcon,
  BulletsIcon,
  ClearFormatIcon,
  ItalicIcon,
  LinkIcon,
  NumbersIcon,
  QuoteIcon,
  UnderlineIcon,
} from "../docs/icons.tsx";
import { t } from "../i18n.ts";
import { Dialog } from "../shell/dialog.tsx";
import { linkFromTyped, linkInWord } from "../shell/links.ts";
import { semanticHtml } from "../shell/paste.ts";
import { emptyLetter, letterSchema, marks, nodes } from "./letter.ts";

/** Reads a draft's page. It's parsed on its own, where nothing in it runs
 * or loads. The styles Mail writes say nothing the editor needs, and the
 * page's security policy would note each one. */
export function letterFromHtml(html: string): Node {
  if (html.trim() === "") return emptyLetter();
  const page = new DOMParser().parseFromString(html.replace(/ style="[^"]*"/g, ""), "text/html");
  return LetterParser.fromSchema(letterSchema).parse(page.body);
}

/** Links the address that ends at `at`, if there's one and it isn't linked
 * yet. */
function linkBefore(tr: Transaction, at: number): boolean {
  const $at = tr.doc.resolve(at);
  const word = /\S+$/.exec($at.parent.textBetween(0, $at.parentOffset, undefined, "￼"))?.[0];
  const found = word ? linkInWord(word) : null;
  if (!word || !found) return false;
  const from = at - word.length + found.start;
  const to = at - word.length + found.end;
  if (tr.doc.rangeHasMark(from, to, marks.link)) return false;
  tr.addMark(from, to, marks.link.create({ href: found.href }));
  return true;
}

const autoLink = new InputRule(/\S\s$/, (state, match, start, end) => {
  const at = start + match[0].length - 1;
  const tr = state.tr.insertText(match[0].slice(-1), at, end);
  return linkBefore(tr, at) ? tr : null;
});

/** Links an address before the caret as Enter ends its line, and lets
 * Enter carry on. */
const linkOnEnter: Command = (state, dispatch) => {
  const tr = state.tr;
  if (state.selection.empty && linkBefore(tr, state.selection.from)) dispatch?.(tr);
  return false;
};

const lineBreak: Command = chainCommands(exitCode, (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
  return true;
});

/** Where the selection starts, in a line even when everything's selected. */
function startOf({ selection, doc }: EditorState): ResolvedPos {
  return selection.$from.depth > 0 ? selection.$from : Selection.atStart(doc).$from;
}

/** The innermost list around the selection. */
function listAt(state: EditorState): { node: Node; pos: number } | null {
  const $from = startOf(state);
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === nodes.bullet_list || node.type === nodes.ordered_list) return { node, pos: $from.before(depth) };
  }
  return null;
}

/** Makes the lines a list, or a list of the other kind, or takes them out
 * of the list they're in. */
function toggleList(type: NodeType): Command {
  return (state, dispatch, view) => {
    const list = listAt(state);
    if (!list) return wrapInList(type)(state, dispatch, view);
    if (list.node.type === type) return liftListItem(nodes.list_item)(state, dispatch, view);
    dispatch?.(state.tr.setNodeMarkup(list.pos, type));
    return true;
  };
}

function inQuote(state: EditorState): boolean {
  const $from = startOf(state);
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === nodes.blockquote) return true;
  return false;
}

const toggleQuote: Command = (state, dispatch, view) => (inQuote(state) ? lift : wrapIn(nodes.blockquote))(state, dispatch, view);

const clearFormatting: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  const tr = state.tr;
  if (empty) tr.setStoredMarks([]);
  else for (const type of Object.values(marks)) if (type !== marks.link) tr.removeMark(from, to, type);
  dispatch?.(tr);
  return true;
};

function markActive(state: EditorState, type: MarkType): boolean {
  const { from, $from, to, empty } = state.selection;
  return empty ? !!type.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, type);
}

/** The link around the caret or selection, with its range, or the
 * selection with no link. */
function linkAt(state: EditorState): { from: number; to: number; href: string } {
  const { from, to, $from } = state.selection;
  let found = { from, to, href: "" };
  $from.parent.forEach((child, offset) => {
    const link = child.marks.find((mark) => mark.type === marks.link);
    const start = $from.start() + offset;
    if (link && start <= from && from <= start + child.nodeSize) {
      found = { from: Math.min(from, start), to: Math.max(to, start + child.nodeSize), href: link.attrs["href"] as string };
    }
  });
  return found;
}

/** Pasted plain text: a line for each line. */
function plainLines(text: string): Slice {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return new Slice(Fragment.from(lines.map((line) => nodes.paragraph.create(null, line ? letterSchema.text(line) : null))), 1, 1);
}

/** The pictures a message can show, which every program does. */
const PICTURES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export function isPicture(file: File): boolean {
  return PICTURES.includes(file.type);
}

/** What the window does with the editor. */
export interface LetterHandle {
  view: EditorView;
  /** Puts a picture, one of the draft's files, where the caret is. */
  addPicture: (id: string, name: string) => void;
}

export function LetterEditor({
  initial,
  onChange,
  onHandle,
  onFiles,
  onLink,
  onSend,
  children,
}: {
  initial: Node;
  onChange: (doc: Node) => void;
  /** The editor, as it starts and after each change, and null once it's
   * gone. */
  onHandle: (handle: LetterHandle | null) => void;
  /** Pictures pasted in the text, or other files, which get attached. */
  onFiles: (files: File[], inText: boolean) => void;
  onLink: () => void;
  onSend: () => void;
  children?: ComponentChildren;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const latest = useRef({ onChange, onHandle, onFiles, onLink, onSend });
  latest.current = { onChange, onHandle, onFiles, onLink, onSend };

  useLayoutEffect(() => {
    const keys: Record<string, Command> = {
      "Mod-z": chainCommands(undoInputRule, undo),
      "Shift-Mod-z": redo,
      "Mod-y": redo,
      "Mod-b": toggleMark(marks.strong),
      "Mod-i": toggleMark(marks.em),
      "Mod-u": toggleMark(marks.underline),
      "Alt-Shift-5": toggleMark(marks.strike),
      "Mod-Shift-7": toggleList(nodes.ordered_list),
      "Mod-Shift-8": toggleList(nodes.bullet_list),
      "Mod-Shift-9": toggleQuote,
      "Mod-\\": clearFormatting,
      "Mod-k": () => {
        latest.current.onLink();
        return true;
      },
      "Mod-Enter": () => {
        latest.current.onSend();
        return true;
      },
      "Shift-Enter": lineBreak,
      Enter: splitListItem(nodes.list_item),
      Tab: sinkListItem(nodes.list_item),
      "Shift-Tab": liftListItem(nodes.list_item),
      // At the start of a quote or a list, back out of it.
      Backspace: chainCommands(undoInputRule, (state, dispatch, view) => {
        const { $from, empty } = state.selection;
        return empty && $from.parentOffset === 0 && $from.depth > 1 && lift(state, dispatch, view);
      }),
    };
    const view = new EditorView(host.current, {
      state: EditorState.create({
        doc: initial,
        plugins: [
          history(),
          inputRules({
            rules: [
              wrappingInputRule(/^\s*[-*]\s$/, nodes.bullet_list),
              wrappingInputRule(/^(\d+)\.\s$/, nodes.ordered_list, (match) => ({ order: Number(match[1]) })),
              autoLink,
            ],
          }),
          keymap({ Enter: linkOnEnter }),
          keymap(keys),
          keymap(baseKeymap),
          new Plugin({
            props: {
              decorations: (state) => {
                const first = state.doc.firstChild;
                return state.doc.childCount === 1 && first?.type === nodes.paragraph && first.content.size === 0
                  ? DecorationSet.create(state.doc, [
                      Decoration.node(0, first.nodeSize, { class: "mail-blank", "data-placeholder": t("mail.bodyPlaceholder") }),
                    ])
                  : null;
              },
            },
          }),
        ],
      }),
      attributes: { class: "mail-write", role: "textbox", "aria-multiline": "true", "aria-label": t("mail.body") },
      clipboardTextParser: plainLines,
      transformPastedHTML: semanticHtml,
      handleDOMEvents: {
        // ProseMirror keeps Escape to itself. Here it goes on to close the
        // window.
        keydown: (_, event) => event.key === "Escape",
      },
      handlePaste: (_, event) => {
        // Office programs put a picture of copied text beside it.
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.length === 0 || event.clipboardData!.getData("text/plain") !== "") return false;
        latest.current.onFiles(files, true);
        return true;
      },
      // The window takes dropped files.
      handleDrop: (_, event) => (event.dataTransfer?.files.length ?? 0) > 0,
      dispatchTransaction(this: EditorView, transaction) {
        this.updateState(this.state.apply(transaction));
        if (transaction.docChanged) latest.current.onChange(this.state.doc);
        latest.current.onHandle(handle(this));
      },
    });
    const handle = (shown: EditorView): LetterHandle => ({
      view: shown,
      addPicture: (id, name) => {
        shown.dispatch(shown.state.tr.replaceSelectionWith(nodes.picture.create({ id, name }), false).scrollIntoView());
      },
    });
    editor.current = view;
    latest.current.onHandle(handle(view));
    return () => {
      view.destroy();
      latest.current.onHandle(null);
    };
  }, []);

  return (
    <div
      class="mail-write-area"
      // The room under a short message is part of it.
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        editor.current?.focus();
      }}
    >
      <div ref={host} class="mail-write-host" />
      {children}
    </div>
  );
}

/** Puts the caret at the start of the text, where an answer begins. */
export function focusStart({ view }: LetterHandle): void {
  view.focus();
  view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)));
}

/** Formatting for the text, as Gmail's bar under it. */
export function LetterBar({ handle, onLink }: { handle: LetterHandle; onLink: () => void }) {
  const { view } = handle;
  const { state } = view;
  const list = listAt(state)?.node.type;
  const button = (label: string, icon: ComponentChildren, active: boolean | undefined, run: Command) => (
    <button
      type="button"
      class="icon-button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      // Keeps the selection in the text.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        run(view.state, view.dispatch, view);
        view.focus();
      }}
    >
      {icon}
    </button>
  );
  return (
    <div class="mail-format" role="toolbar" aria-label={t("mail.formatting")}>
      {button(t("mail.bold"), <BoldIcon />, markActive(state, marks.strong), toggleMark(marks.strong))}
      {button(t("mail.italic"), <ItalicIcon />, markActive(state, marks.em), toggleMark(marks.em))}
      {button(t("mail.underline"), <UnderlineIcon />, markActive(state, marks.underline), toggleMark(marks.underline))}
      <button
        type="button"
        class="icon-button"
        title={t("mail.link")}
        aria-label={t("mail.link")}
        aria-pressed={markActive(state, marks.link)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onLink}
      >
        <LinkIcon />
      </button>
      {button(t("mail.bullets"), <BulletsIcon />, list === nodes.bullet_list, toggleList(nodes.bullet_list))}
      {button(t("mail.numbers"), <NumbersIcon />, list === nodes.ordered_list, toggleList(nodes.ordered_list))}
      {button(t("mail.quote"), <QuoteIcon />, inQuote(state), toggleQuote)}
      {button(t("mail.clearFormatting"), <ClearFormatIcon />, undefined, clearFormatting)}
    </div>
  );
}

/** Links the selected words, or changes or removes the link at the caret.
 * With nothing selected, the address goes in as its own words. */
export function LinkDialog({ handle, onClose }: { handle: LetterHandle; onClose: () => void }) {
  const { view } = handle;
  const [range] = useState(() => linkAt(view.state));
  const [typed, setTyped] = useState(() => {
    const words = view.state.doc.textBetween(range.from, range.to, " ");
    return range.href || (/\.\w/.test(words) && linkFromTyped(words) ? words : "");
  });
  const [problem, setProblem] = useState("");
  const done = (tr: Transaction) => {
    onClose();
    view.dispatch(tr);
    view.focus();
  };
  return (
    <Dialog title={t("mail.link")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const href = linkFromTyped(typed);
          if (!href) {
            setProblem(t("mail.linkInvalid"));
            return;
          }
          const tr = view.state.tr;
          let { to } = range;
          if (range.from === to) {
            tr.insertText(typed.trim(), range.from);
            to = range.from + typed.trim().length;
          }
          done(tr.removeMark(range.from, to, marks.link).addMark(range.from, to, marks.link.create({ href })));
        }}
      >
        <label class="field">
          <span>{t("mail.linkAddress")}</span>
          <input type="text" inputMode="url" autoFocus value={typed} onInput={(event) => setTyped(event.currentTarget.value)} />
        </label>
        <p class="error" role="alert">
          {problem}
        </p>
        <div class="dialog-buttons">
          <button type="submit">{t("mail.linkApply")}</button>
          {range.href && (
            <button
              type="button"
              class="secondary"
              onClick={() => done(view.state.tr.removeMark(range.from, range.to, marks.link))}
            >
              {t("mail.linkRemove")}
            </button>
          )}
          <button type="button" class="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
