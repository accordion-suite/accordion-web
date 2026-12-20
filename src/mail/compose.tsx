// The window a message is written in, over the page, as in Gmail, so
// another message can be looked up meanwhile. On a phone it fills the
// screen.
//
// The draft is saved as it's written (draft-keeper.ts). Closing the window
// keeps it in Drafts, unless there's nothing in it.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { PictureIcon } from "../docs/icons.tsx";
import { CloseIcon, DriveIcon, ItemIcon, TrashIcon } from "../drive/icons.tsx";
import { FilePickerDialog } from "../drive/file-picker.tsx";
import { formatSize, t } from "../i18n.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { type Answer, answerPeople, answerSubject, introOf } from "./answering.ts";
import { Tool } from "./conversation-list.tsx";
import { MessageText } from "./conversation.tsx";
import { DraftKeeper, type DraftState } from "./draft-keeper.ts";
import { AttachmentIcon, ExpandIcon, MinimizeIcon, ScheduleIcon, ShrinkIcon } from "./icons.tsx";
import { emptyLetter, isBlank, letterHtml, letterText } from "./letter.ts";
import {
  focusStart,
  isPicture,
  LetterBar,
  LetterEditor,
  letterFromHtml,
  type LetterHandle,
  LinkDialog,
} from "./letter-editor.tsx";
import {
  addFile,
  addFromDrive,
  type Answers,
  type Draft,
  type DraftFile,
  type DraftText,
  dropDraft,
  loadDraft,
  makeDraft,
  type Message,
  type Person,
  removeFile,
  saveDraft,
  sendDraft,
} from "./mail-api.ts";
import { type Directory, useDirectory } from "./people.ts";
import { PeopleField, problemWith } from "./people-field.tsx";
import { ScheduleDialog } from "./schedule.tsx";
import { scheduleChoices } from "./schedule-times.ts";
import { signatureFor, useWriting } from "./writing.ts";

/** What a window starts with. */
export type Start =
  | { kind: "new"; to?: Person[] }
  | { kind: "draft"; draft: Draft }
  | { kind: "answer"; how: Answer; message: Message; subject: string };

/** What happened to the message once its window closed. */
export type Ending =
  | { kind: "sent"; conversation: string }
  /** It goes once the time to undo it is up. */
  | { kind: "sending"; draft: string; conversation: string; seconds: number }
  /** It waits until `at`. */
  | { kind: "scheduled"; draft: string; conversation: string; at: string }
  /** It went to Trash, or there was nothing to keep. */
  | { kind: "deleted"; draft: string | null }
  | { kind: "closed" };

/** The message a window starts with, as it'd be saved. A new message is
 * signed, and an answer when `signAnswers`. */
export function startText(start: Start, directory: Directory, signAnswers = true): DraftText {
  const blank = { html: letterHtml(emptyLetter()), text: "" };
  switch (start.kind) {
    case "new":
      return { to: start.to ?? [], cc: [], bcc: [], subject: "", ...blank, answers: null, from: null, sign: true };
    case "draft": {
      const { to, cc, bcc, subject, html, text, answers, from, sign } = start.draft;
      return { to, cc, bcc, subject, html, text, answers, from: from ?? null, sign: sign ?? false };
    }
    case "answer": {
      const { message, subject } = start;
      const how = start.how === "forward" ? "forward" : "reply";
      const people = how === "reply" ? answerPeople(message, start.how === "replyAll", directory) : { to: [], cc: [] };
      const named = answerSubject(subject, how === "reply" ? "Re" : "Fwd");
      const answers: Answers = { message: message.id, how, intro: introOf(message, subject, how), quote: true };
      // An answer goes from the address the message came to.
      const from = message.account ?? message.answer_from ?? null;
      return { ...people, bcc: [], subject: named, ...blank, answers, from, sign: signAnswers };
    }
  }
}

/** A file that's on its way to the draft. */
interface Adding {
  key: number;
  name: string;
}

const SERVER = { make: makeDraft, save: saveDraft, load: loadDraft };

/** The most that's sent as the page closes, which browsers limit. */
const MAX_LAST = 60_000;

export function ComposeWindow({
  start,
  driveOn,
  accounts,
  signAnswers,
  full = false,
  onDraft,
  onEnd,
}: {
  start: Start;
  /** Whether it starts full size, as the reader chose. */
  full?: boolean;
  driveOn: boolean;
  /** Whether answers start with the signature, as new messages do. */
  signAnswers: boolean;
  /** The addresses of the reader's accounts elsewhere, which it can go
   * from. */
  accounts: readonly string[];
  /** The draft's ID once it has one. */
  onDraft: (id: string) => void;
  onEnd: (ending: Ending) => void;
}) {
  const here = useDirectory();
  const writing = useWriting();
  const [text, setText] = useState(() => startText(start, here, signAnswers));
  // Through an account elsewhere, mail goes to anyone.
  const elsewhere = !!text.from && accounts.includes(text.from);
  const directory = elsewhere ? { ...here, outside: true } : here;
  const ownAddresses = here.sends_from ?? [];
  const own = here.people.find((person) => person.me)?.address ?? "";
  const [first] = useState(() => ({ text, doc: letterFromHtml(text.html) }));
  /** Goes up when the text is taken from the server again, for a new
   * editor. */
  const [taken, setTaken] = useState(0);
  const [state, setState] = useState<DraftState>(start.kind === "draft" ? "saved" : "new");
  const [files, setFiles] = useState<DraftFile[]>(start.kind === "draft" ? start.draft.files : []);
  const [adding, setAdding] = useState<Adding[]>([]);
  const [handle, setHandle] = useState<LetterHandle | null>(null);
  // The editor is the same one all along, so this draws its bar again.
  const [, setTyped] = useState(0);
  const [size, setSize] = useState<"usual" | "big" | "small">(full ? "big" : "usual");
  // The size it opens to again once it's been put away.
  const shown = useRef<"usual" | "big">(full ? "big" : "usual");
  const [copies, setCopies] = useState({ cc: text.cc.length > 0, bcc: text.bcc.length > 0 });
  const [showQuote, setShowQuote] = useState(start.kind === "answer" && start.how === "forward");
  const [dialog, setDialog] = useState<"link" | "drive" | "noSubject" | "schedule" | null>(null);
  // Why it didn't go when it was due, if it waited.
  const [problem, setProblem] = useState(() =>
    start.kind === "draft" && start.draft.problem ? t("mail.wasntSent", { why: start.draft.problem }) : "",
  );
  const [sending, setSending] = useState(false);
  const [dropping, setDropping] = useState(false);
  const attach = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const window_ = useRef<HTMLElement>(null);
  const keys = useRef(0);
  const ended = useRef(false);

  const now = useRef(text);
  now.current = text;
  const filesNow = useRef(files);
  filesNow.current = files;
  const addingNow = useRef<Promise<unknown>>(Promise.resolve());

  const keeper = useRef<DraftKeeper>(null as unknown as DraftKeeper);
  if (!keeper.current) {
    keeper.current = new DraftKeeper(
      SERVER,
      (one) => setState(one.state),
      first.text,
      start.kind === "draft" ? start.draft : null,
    );
    keeper.current.made = (draft) => {
      // A forward's attachments come with it.
      setFiles((had) => [...draft.files, ...had]);
      onDraft(draft.id);
    };
  }

  function change(more: Partial<DraftText>) {
    const next = { ...now.current, ...more };
    now.current = next;
    setText(next);
    setProblem("");
    keeper.current.change(next);
  }

  /** Whether there's nothing in it that anyone wrote. */
  function isEmpty(): boolean {
    const { to, cc, bcc, subject } = now.current;
    if (filesNow.current.length > 0 || !handle || !isBlank(handle.view.state.doc)) return false;
    // An answer starts with people and a subject.
    if (start.kind === "answer") return true;
    return to.length + cc.length + bcc.length === 0 && subject === "";
  }
  const empty = useRef(isEmpty);
  empty.current = isEmpty;

  /** Keeps the draft, or drops one with nothing in it, as the window goes. */
  async function leave(): Promise<void> {
    if (ended.current) return;
    ended.current = true;
    const keeping = keeper.current;
    keeping.stop();
    if (empty.current()) {
      const { id } = keeping;
      if (id) await dropDraft(id).catch(() => undefined);
      return;
    }
    await addingNow.current.catch(() => undefined);
    await keeping.flush();
  }

  // A forward is something to keep from the start, and so are people that
  // a link named.
  useEffect(() => {
    if (start.kind === "answer" && start.how === "forward" && start.message.attachments.length > 0) {
      // Its attachments show once the draft has them.
      void hold(t("mail.forwardedFiles"), () => keeper.current.ensure(now.current));
    }
    const pageHide = () => {
      // The last words, as the page closes or goes to another app.
      const { id, version } = keeper.current;
      if (!keeper.current.waiting || empty.current()) return;
      const body = JSON.stringify(id ? { version, ...now.current } : now.current);
      if (body.length > MAX_LAST) return;
      void fetch(id ? `/api/mail/drafts/${id}` : "/api/mail/drafts", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (keeper.current.waiting && JSON.stringify(now.current).length > MAX_LAST) event.preventDefault();
    };
    addEventListener("pagehide", pageHide);
    addEventListener("beforeunload", beforeUnload);
    return () => {
      removeEventListener("pagehide", pageHide);
      removeEventListener("beforeunload", beforeUnload);
      void leave().catch(() => undefined);
    };
  }, []);

  // On a phone, the window ends where the keyboard starts.
  useLayoutEffect(() => {
    const viewport = visualViewport;
    if (!viewport) return;
    const fit = () =>
      window_.current?.style.setProperty("--keyboard", `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`);
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);

  async function close() {
    if (sending) return;
    try {
      await leave();
      onEnd({ kind: "closed" });
    } catch (failed) {
      // Closing now would lose words.
      ended.current = false;
      keeper.current.resume();
      setProblem(problemText(failed));
    }
  }

  async function discard() {
    keeper.current.stop();
    ended.current = true;
    const nothing = isEmpty();
    await addingNow.current.catch(() => undefined);
    // What's in Trash is all of it, in case it comes back.
    if (!nothing) await keeper.current.flush().catch(() => undefined);
    const { id } = keeper.current;
    if (nothing && id) await dropDraft(id).catch(() => undefined);
    onEnd({ kind: "deleted", draft: nothing ? null : id });
  }

  /** Whether it can go to the people it's to, saying why not if it
   * can't. */
  function ready(): boolean {
    if (sending) return false;
    const people = [...now.current.to, ...now.current.cc, ...now.current.bcc];
    if (people.length === 0) {
      setProblem(t("mail.sendToNobody"));
      return false;
    }
    const wrong = people.map((person) => problemWith(person, directory)).find((found) => found !== null);
    if (wrong) {
      setProblem(wrong);
      return false;
    }
    return true;
  }

  function send() {
    if (!ready()) return;
    if (now.current.subject.trim() === "") setDialog("noSubject");
    else void sendNow().catch((failed) => setProblem(problemText(failed)));
  }

  /** Sends it, or with `at`, has it wait until then. A problem is thrown
   * for whoever asked to show. */
  async function sendNow(at?: Date) {
    setSending(true);
    setProblem("");
    const keeping = keeper.current;
    try {
      await addingNow.current;
      const id = await keeping.ensure(now.current);
      const sent = await sendDraft(id, keeping.version, at);
      keeping.stop();
      ended.current = true;
      const { conversation } = sent;
      if (!sent.send_at) onEnd({ kind: "sent", conversation });
      else if (at) onEnd({ kind: "scheduled", draft: id, conversation, at: sent.send_at });
      else onEnd({ kind: "sending", draft: id, conversation, seconds: writing?.undo_seconds ?? 10 });
    } catch (failed) {
      setSending(false);
      throw failed;
    }
  }

  // Files.

  /** Runs something that adds to the draft, shown as `name` meanwhile. One
   * goes at a time. */
  function hold(name: string, run: () => Promise<unknown>): Promise<unknown> {
    const key = (keys.current += 1);
    setAdding((had) => [...had, { key, name }]);
    const done = addingNow.current
      .catch(() => undefined)
      .then(run)
      .finally(() => setAdding((had) => had.filter((one) => one.key !== key)));
    addingNow.current = done;
    return done.catch((failed) => setProblem(problemText(failed)));
  }

  function addFiles(chosen: readonly File[], inText: boolean) {
    setProblem("");
    for (const file of chosen) {
      const shown = inText && isPicture(file);
      void hold(file.name, async () => {
        const id = await keeper.current.ensure(now.current);
        const added = await addFile(id, file, shown);
        setFiles((had) => [...had, added]);
        if (shown) handleNow.current?.addPicture(added.content_id, added.name);
      });
    }
  }
  const handleNow = useRef(handle);
  handleNow.current = handle;

  function remove(file: DraftFile) {
    setFiles((had) => had.filter((one) => one !== file));
    removeFile(keeper.current.id!, file.number).catch((failed) => {
      setFiles((had) => [...had, file].sort((a, b) => a.number - b.number));
      setProblem(problemText(failed));
    });
  }

  function chooseFrom(input: HTMLInputElement, inText: boolean) {
    const chosen = Array.from(input.files ?? []);
    input.value = "";
    addFiles(chosen, inText);
  }

  // When another window changed the draft.

  async function keepMine() {
    const gone = keeper.current.state === "gone";
    try {
      // A new draft has none of the old one's files.
      if (gone) setFiles([]);
      await keeper.current.keepMine(now.current);
      if (gone) onDraft(keeper.current.id!);
    } catch (failed) {
      setProblem(problemText(failed));
    }
  }

  async function takeTheirs() {
    try {
      const draft = await loadDraft(keeper.current.id!);
      const theirs = startText({ kind: "draft", draft }, directory);
      first.doc = letterFromHtml(theirs.html);
      now.current = theirs;
      setText(theirs);
      setFiles(draft.files);
      setTaken((count) => count + 1);
      keeper.current.take(draft, theirs);
    } catch (failed) {
      setProblem(problemText(failed));
    }
  }

  const title = text.subject.trim() || (text.answers ? t("mail.answer") : t("mail.newMessage"));
  // Every address here shares the person's own signature.
  const signature = signatureFor(writing, elsewhere ? text.from : null);
  const attached = files.filter((file) => !file.inline);
  const { answers } = text;
  const small = size === "small";
  const saved =
    state === "saving" || state === "changed-here"
      ? t("mail.saving")
      : state === "saved"
        ? t("mail.draftSaved")
        : state === "failed"
          ? t("mail.notSaved")
          : "";

  return (
    <section
      ref={window_}
      class={["mail-compose", size, dropping && "dropping"].filter(Boolean).join(" ")}
      role="dialog"
      aria-label={title}
      onKeyDown={(event) => {
        // Menus and lists in it take Escape first.
        if (event.key === "Escape" && !event.defaultPrevented && dialog === null) void close();
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.defaultPrevented) {
          event.preventDefault();
          send();
        }
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(event) => {
        const into = event.relatedTarget as globalThis.Node | null;
        if (!into || !event.currentTarget.contains(into)) setDropping(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        setDropping(false);
        addFiles(Array.from(event.dataTransfer.files), false);
      }}
    >
      <header
        onClick={(event) => {
          // The bar of a window that's put away opens it again. The path is
          // the one the click started with: a button's handler may already
          // have redrawn it, taking the icon clicked out of the page, and a
          // removed icon has no button around it.
          const onButton = event.composedPath().some((node) => node instanceof HTMLButtonElement);
          if (small && !onButton) setSize(shown.current);
        }}
      >
        <b>{title}</b>
        <span class="mail-window-size">
          <Tool
            label={small ? t("mail.openWindow") : t("mail.minimize")}
            onClick={() => {
              if (!small) shown.current = size;
              setSize(small ? shown.current : "small");
            }}
          >
            {small ? <ExpandIcon /> : <MinimizeIcon />}
          </Tool>
          {!small && (
            <Tool
              label={size === "big" ? t("mail.usualSize") : t("mail.fullSize")}
              onClick={() => setSize(size === "big" ? "usual" : "big")}
            >
              {size === "big" ? <ShrinkIcon /> : <ExpandIcon />}
            </Tool>
          )}
        </span>
        <Tool label={t("mail.saveAndClose")} onClick={() => void close()}>
          <CloseIcon />
        </Tool>
      </header>
      <div class="mail-compose-body" hidden={small}>
        {(state === "changed" || state === "gone") && (
          <div class="mail-conflict" role="alert">
            <p>{state === "changed" ? t("mail.draftChanged") : t("mail.draftGone")}</p>
            <button type="button" class="secondary" onClick={() => void keepMine()}>
              {state === "changed" ? t("mail.keepMine") : t("mail.keepAsNew")}
            </button>
            {state === "changed" ? (
              <button type="button" class="secondary" onClick={() => void takeTheirs()}>
                {t("mail.takeTheirs")}
              </button>
            ) : (
              <button
                type="button"
                class="secondary"
                onClick={() => {
                  keeper.current.stop();
                  ended.current = true;
                  onEnd({ kind: "closed" });
                }}
              >
                {t("dialog.close")}
              </button>
            )}
          </div>
        )}
        {(accounts.length > 0 || ownAddresses.length > 0 || text.from) && (
          <div class="mail-field mail-from">
            <label for="mail-from">{t("mail.from")}</label>
            <select
              id="mail-from"
              value={text.from ?? ""}
              onChange={(event) => change({ from: event.currentTarget.value || null })}
            >
              <option value="">{own}</option>
              {[...new Set([...ownAddresses, ...accounts, ...(text.from ? [text.from] : [])])].map((address) => (
                <option key={address} value={address}>
                  {address}
                </option>
              ))}
            </select>
          </div>
        )}
        <PeopleField
          label={t("mail.toField")}
          people={text.to}
          directory={directory}
          autofocus={text.to.length === 0 && start.kind !== "draft"}
          onChange={(to) => change({ to })}
        >
          {!copies.cc && (
            <button type="button" class="link" onClick={() => setCopies({ ...copies, cc: true })}>
              {t("mail.cc")}
            </button>
          )}
          {!copies.bcc && (
            <button type="button" class="link" title={t("mail.bccHint")} onClick={() => setCopies({ ...copies, bcc: true })}>
              {t("mail.bcc")}
            </button>
          )}
        </PeopleField>
        {copies.cc && (
          <PeopleField
            label={t("mail.cc")}
            people={text.cc}
            directory={directory}
            autofocus={first.text.cc.length === 0}
            onChange={(cc) => change({ cc })}
          />
        )}
        {copies.bcc && (
          <PeopleField
            label={t("mail.bcc")}
            people={text.bcc}
            directory={directory}
            autofocus={first.text.bcc.length === 0}
            onChange={(bcc) => change({ bcc })}
          />
        )}
        <div class="mail-field">
          <input
            type="text"
            aria-label={t("mail.subject")}
            placeholder={t("mail.subject")}
            maxLength={1000}
            value={text.subject}
            onInput={(event) => change({ subject: event.currentTarget.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.isComposing) return;
              event.preventDefault();
              if (handle) focusStart(handle);
            }}
          />
        </div>
        <LetterEditor
          key={taken}
          initial={first.doc}
          onChange={(doc) => change({ html: letterHtml(doc), text: letterText(doc) })}
          onHandle={(next) => {
            const starts = handleNow.current === null && next !== null;
            handleNow.current = next;
            setHandle(next);
            setTyped((count) => count + 1);
            if (starts && taken === 0 && now.current.to.length > 0) focusStart(next);
          }}
          onFiles={addFiles}
          onLink={() => setDialog("link")}
          onSend={send}
        >
          {signature &&
            (text.sign ? (
              <div class="mail-signature" aria-label={t("mail.signature")}>
                <p>{signature}</p>
                <Tool label={t("mail.removeSignature")} onClick={() => change({ sign: false })}>
                  <CloseIcon />
                </Tool>
              </div>
            ) : (
              <button type="button" class="link mail-signature-add" onClick={() => change({ sign: true })}>
                {t("mail.addSignature")}
              </button>
            ))}
          {answers?.quote && (
            <div class="mail-quote">
              <button
                type="button"
                class="mail-quote-toggle"
                title={showQuote ? t("mail.hideQuoted") : t("mail.quoted")}
                aria-label={showQuote ? t("mail.hideQuoted") : t("mail.quoted")}
                aria-expanded={showQuote}
                onClick={() => setShowQuote(!showQuote)}
              >
                •••
              </button>
              {showQuote && (
                <>
                  <button type="button" class="link" onClick={() => change({ answers: { ...answers, quote: false } })}>
                    {t("mail.removeQuoted")}
                  </button>
                  <p class="mail-quote-intro">{answers.intro}</p>
                  <MessageText
                    message={
                      start.kind === "answer" ? start.message : { id: answers.message, version: 0, reading: "done", from: null }
                    }
                  />
                </>
              )}
            </div>
          )}
        </LetterEditor>
        {(attached.length > 0 || adding.length > 0) && (
          <ul class="mail-attached" aria-label={t("mail.attachments", { count: attached.length })}>
            {attached.map((file) => (
              <li key={file.number}>
                <ItemIcon item={{ kind: "file", name: file.name }} />
                <span title={file.name}>{file.name}</span>
                <small>{formatSize(file.size)}</small>
                <Tool label={t("mail.removeFile", { name: file.name })} onClick={() => remove(file)}>
                  <CloseIcon />
                </Tool>
              </li>
            ))}
            {adding.map((file) => (
              <li key={`adding-${file.key}`} class="adding">
                <span>{t("mail.addingFile", { name: file.name })}</span>
              </li>
            ))}
          </ul>
        )}
        <p class="error" role="alert">
          {problem}
        </p>
        {handle && <LetterBar handle={handle} onLink={() => setDialog("link")} />}
        <footer>
          <button
            type="button"
            disabled={sending || state === "changed" || state === "gone"}
            title={t("mail.sendKeys")}
            onClick={send}
          >
            {sending ? t("mail.sending") : t("mail.send")}
          </button>
          <Tool
            label={t("mail.scheduleSend")}
            onClick={() => {
              if (ready()) setDialog("schedule");
            }}
          >
            <ScheduleIcon />
          </Tool>
          <Tool label={t("mail.attachFiles")} onClick={() => attach.current?.click()}>
            <AttachmentIcon />
          </Tool>
          {driveOn && (
            <Tool label={t("mail.attachFromDrive")} onClick={() => setDialog("drive")}>
              <DriveIcon />
            </Tool>
          )}
          <Tool label={t("mail.addPicture")} onClick={() => picture.current?.click()}>
            <PictureIcon />
          </Tool>
          <span class="mail-saved" role="status">
            {saved}
          </span>
          <Tool label={t("mail.deleteDraft")} onClick={() => void discard()}>
            <TrashIcon />
          </Tool>
        </footer>
      </div>
      <input ref={attach} type="file" multiple hidden onChange={(event) => chooseFrom(event.currentTarget, false)} />
      <input
        ref={picture}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(event) => chooseFrom(event.currentTarget, true)}
      />
      {dialog === "link" && handle && <LinkDialog handle={handle} onClose={() => setDialog(null)} />}
      {dialog === "drive" && (
        <FilePickerDialog
          title={t("mail.attachFromDrive")}
          submit={(count) => (count === 0 ? t("mail.attach") : t("mail.attachCount", { count }))}
          onChosen={async (chosen) => {
            const id = await keeper.current.ensure(now.current);
            const added = await addFromDrive(
              id,
              chosen.map((item) => item.id),
            );
            setFiles((had) => [...had, ...added]);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "noSubject" && (
        <ConfirmDialog
          title={t("mail.noSubjectTitle")}
          body={t("mail.noSubjectBody")}
          confirm={t("mail.sendAnyway")}
          safe
          onConfirm={async () => {
            setDialog(null);
            await sendNow().catch((failed) => setProblem(problemText(failed)));
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "schedule" && (
        <ScheduleDialog
          title={t("mail.scheduleSend")}
          confirm={t("mail.scheduleSend")}
          offers={scheduleChoices}
          onSchedule={(at) => sendNow(at)}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
