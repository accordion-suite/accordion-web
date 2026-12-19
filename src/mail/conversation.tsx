// An open conversation, as in Gmail: its messages under one another, oldest
// first. The ones already read are folded to a line, apart from the newest,
// and a click unfolds one.
//
// A message's text is the server's page for it, in a frame that runs
// nothing (decision 44). The frame is as tall as its page, so the whole
// conversation scrolls as one, and a page that's wider than the window is
// made smaller to fit, as phones do.

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { DownloadIcon, DriveIcon, DropdownIcon, ItemIcon, MoreIcon, RenameIcon, StarIcon } from "../drive/icons.tsx";
import { formatDate, formatList, formatMoment, formatSize, getLocale, t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import type { MenuEntry } from "../shell/menu.tsx";
import { navigate } from "../shell/router.ts";
import { type Answer, hasOthers } from "./answering.ts";
import { LabelChips, MailFace, Tool } from "./conversation-list.tsx";
import { ForwardIcon, ReplyAllIcon, ReplyIcon, SnoozeIcon } from "./icons.tsx";
import { listDate } from "./lists.ts";
import {
  addPictureSender,
  type Undelivered,
  type Attachment,
  type Mailbox,
  type Message,
  type OpenConversation,
  originalPath,
  pagePath,
  partPath,
  type Person,
} from "./mail-api.ts";
import { type Directory, useDirectory } from "./people.ts";
import { sendDate } from "./schedule-times.ts";

/** The pictures a browser shows, up to the size worth fetching for a small
 * preview. */
const PICTURES = ["image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"];
const MAX_PREVIEW = 8_000_000;

export interface MessageActions {
  onStar: (message: Message) => void;
  onMenu: (event: MouseEvent, message: Message, more: MenuEntry[]) => void;
  /** Saves an attachment in Drive, if Drive is on. */
  onSave?: (message: Message, file: Attachment, name: string) => void;
  /** The message whose menu is open. */
  menuOn: string | null;
  /** Answers a message. Nothing can be answered in Trash and Spam. */
  onAnswer?: (message: Message, how: Answer) => void;
  onDraft: (message: Message) => void;
  /** Makes a message that's waiting to be sent a draft again. */
  onCancelSend: (message: Message) => void;
  /** Writes to the address of a link in a message. */
  onWrite: (to: Person) => void;
}

export function ConversationMessages({
  conversation,
  found,
  labels,
  actions,
}: {
  conversation: OpenConversation;
  /** The message a search found, which starts unfolded. */
  found?: string;
  labels: readonly Mailbox[];
  actions: MessageActions;
}) {
  // What was unread when it opened stays unfolded after it's read.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        conversation.messages
          .filter((message, at, all) => message.unread || message.id === found || at === all.length - 1)
          .map((message) => message.id),
      ),
  );
  const known = useRef(new Set(conversation.messages.map((message) => message.id)));
  useEffect(() => {
    // One that arrives while it's open shows at once.
    const fresh = conversation.messages.filter((message) => !known.current.has(message.id));
    if (fresh.length === 0) return;
    for (const message of fresh) known.current.add(message.id);
    setUnfolded((now) => new Set([...now, ...fresh.map((message) => message.id)]));
  }, [conversation]);

  const directory = useDirectory();
  const newest = conversation.messages.filter((message) => !message.draft).at(-1);
  return (
    <>
      <h1 class="mail-title">
        {conversation.subject || t("mail.noSubject")} <LabelChips ids={conversation.labels} labels={labels} />
      </h1>
      {conversation.snoozed && (
        <p class="mail-snoozed-line">
          <SnoozeIcon />
          <span>{t("mail.snoozedUntil", { date: sendDate(conversation.snoozed) })}</span>
        </p>
      )}
      {conversation.messages.map((message) => (
        <MessageArticle
          key={message.id}
          message={message}
          open={unfolded.has(message.id)}
          onToggle={() =>
            setUnfolded((now) => {
              const next = new Set(now);
              if (!next.delete(message.id)) next.add(message.id);
              return next;
            })
          }
          actions={actions}
        />
      ))}
      {newest && actions.onAnswer && (
        <div class="mail-answers">
          {answers(newest, directory).map(({ how, label, icon }) => (
            <button key={how} type="button" class="secondary" onClick={() => actions.onAnswer!(newest, how)}>
              {icon}
              {t(label)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** The ways to answer a message, in Gmail's order. */
function answers(
  message: Message,
  directory: Directory,
): { how: Answer; label: "mail.reply" | "mail.replyAll" | "mail.forward"; icon: ComponentChildren }[] {
  if (message.reading !== "done") return [];
  return [
    { how: "reply", label: "mail.reply", icon: <ReplyIcon /> },
    ...(hasOthers(message, directory) ? [{ how: "replyAll", label: "mail.replyAll", icon: <ReplyAllIcon /> } as const] : []),
    { how: "forward", label: "mail.forward", icon: <ForwardIcon /> },
  ];
}

function nameOf(person: Person): string {
  return person.name || person.address;
}

function MessageArticle({
  message,
  open,
  onToggle,
  actions,
}: {
  message: Message;
  open: boolean;
  onToggle: () => void;
  actions: MessageActions;
}) {
  const [details, setDetails] = useState(false);
  const directory = useDirectory();
  if (message.send_at) {
    return (
      <ScheduledArticle
        message={message}
        at={message.send_at}
        onMenu={actions.onMenu}
        onCancel={() => actions.onCancelSend(message)}
      />
    );
  }
  if (message.draft) return <DraftArticle message={message} onMenu={actions.onMenu} onOpen={() => actions.onDraft(message)} />;
  const sender = message.from ? nameOf(message.from) : t("mail.unknown");
  // When it arrived. The sender can write any date, which the details show.
  const when = new Date(message.received_at);
  const to = [...message.to, ...message.cc, ...message.bcc];
  const menu = (event: MouseEvent) =>
    actions.onMenu(event, message, [
      ...(actions.onAnswer
        ? answers(message, directory).map(({ how, label, icon }) => ({
            label: t(label),
            icon,
            onSelect: () => actions.onAnswer!(message, how),
          }))
        : []),
      { label: t("mail.showDetails"), checked: details, onSelect: () => setDetails(!details) },
      ...(message.from
        ? [
            {
              label: t("mail.makeRule"),
              onSelect: () => navigate(`/settings/rules?from=${encodeURIComponent(message.from!.address)}`),
            },
          ]
        : []),
    ]);
  return (
    <article
      class={open ? "mail-message" : "mail-message folded"}
      data-message={message.id}
      aria-label={t("mail.messageFrom", { name: sender })}
      onContextMenu={open ? undefined : menu}
    >
      <header>
        <MailFace person={message.from} />
        {/* The whole line folds and unfolds, with a button for the keyboard
            and screen readers. */}
        <button type="button" class="mail-fold" aria-expanded={open} onClick={onToggle}>
          <span class="mail-who">
            <b>{sender}</b>
            {open && message.from?.name && <span class="mail-address">{message.from.address}</span>}
          </span>
          {!open && <span class="mail-first">{message.preview}</span>}
        </button>
        <time class="mail-date" dateTime={when.toISOString()} title={formatMoment(when.getTime())}>
          {open ? <WhenText when={when} /> : listDate(when, new Date())}
        </time>
        <button
          type="button"
          class={message.starred ? "mail-star on" : "mail-star"}
          title={message.starred ? t("mail.doUnstar") : t("mail.doStar")}
          aria-label={t("mail.doStar")}
          aria-pressed={message.starred}
          onClick={() => actions.onStar(message)}
        >
          <StarIcon filled={message.starred} />
        </button>
        {open && actions.onAnswer && message.reading === "done" && (
          <Tool label={t("mail.reply")} onClick={() => actions.onAnswer!(message, "reply")}>
            <ReplyIcon />
          </Tool>
        )}
        {open && (
          <Tool label={t("mail.messageActions")} menu={actions.menuOn === message.id} onClick={menu}>
            <MoreIcon />
          </Tool>
        )}
        {open && (
          <button
            type="button"
            class="mail-to"
            title={t("mail.showDetails")}
            aria-expanded={details}
            onClick={() => setDetails(!details)}
          >
            <span>{to.length > 0 ? t("mail.toLine", { names: to.map(nameOf).join(", ") }) : t("mail.toNobody")}</span>
            <DropdownIcon />
          </button>
        )}
      </header>
      {open && details && <Details message={message} when={when} />}
      {message.undelivered.length > 0 && <NotDelivered message={message} />}
      {open && message.failed_checks && (
        <p class="mail-warning" role="note">
          {message.from ? t("mail.failedChecks", { address: message.from.address }) : t("mail.failedChecksNoAddress")}
        </p>
      )}
      {open && message.filtered && !message.failed_checks && (
        <p class="mail-note" role="note">
          {t("mail.filtered")}
        </p>
      )}
      {open && (
        <MessageText
          message={message}
          onWrite={actions.onWrite}
          // Someone pretending to be a sender, or sending spam, doesn't get
          // their pictures always shown.
          always={!message.failed_checks && !message.filtered ? message.from?.address : undefined}
        />
      )}
      {open && message.attachments.length > 0 && <Attachments message={message} onSave={actions.onSave} />}
    </article>
  );
}

/** A draft in a conversation, which opens to go on writing it. */
function DraftArticle({ message, onMenu, onOpen }: { message: Message; onMenu: MessageActions["onMenu"]; onOpen: () => void }) {
  const when = new Date(message.received_at);
  return (
    <article
      class="mail-message folded"
      aria-label={t("mail.draft")}
      onContextMenu={(event) => onMenu(event, message, [{ label: t("mail.openDraft"), onSelect: onOpen }])}
    >
      <header>
        <MailFace person={message.from} />
        <button type="button" class="mail-fold" title={t("mail.openDraft")} onClick={onOpen}>
          <span class="mail-who">
            <span class="mail-draft">{t("mail.draft")}</span>
          </span>
          <span class="mail-first">{message.preview}</span>
        </button>
        <time class="mail-date" dateTime={when.toISOString()} title={formatMoment(when.getTime())}>
          {listDate(when, new Date())}
        </time>
        <Tool label={t("mail.openDraft")} onClick={onOpen}>
          <RenameIcon />
        </Tool>
      </header>
    </article>
  );
}

/** A message waiting until a time its writer chose, which can be made a
 * draft again. */
function ScheduledArticle({
  message,
  at,
  onMenu,
  onCancel,
}: {
  message: Message;
  at: string;
  onMenu: MessageActions["onMenu"];
  onCancel: () => void;
}) {
  return (
    <article
      class="mail-message folded mail-waiting"
      aria-label={t("mail.scheduled")}
      onContextMenu={(event) => onMenu(event, message, [{ label: t("mail.cancelSend"), onSelect: onCancel }])}
    >
      <header>
        <MailFace person={message.from} />
        <span class="mail-fold">
          <span class="mail-who">
            <span class="mail-draft">{t("mail.scheduled")}</span>
          </span>
          <span class="mail-first">{message.preview}</span>
        </span>
      </header>
      <p class="mail-waiting-line">
        <span>{t("mail.sendsAt", { date: sendDate(at) })}</span>
        <button type="button" class="secondary" onClick={onCancel}>
          {t("mail.cancelSend")}
        </button>
      </p>
    </article>
  );
}

const UNDELIVERED = {
  full: "mail.undeliveredFull",
  problem: "mail.undelivered",
  unreachable: "mail.undeliveredUnreachable",
  said: "mail.undeliveredSaid",
  insecure: "mail.undeliveredInsecure",
  relay: "mail.undeliveredRelay",
} as const;

/** Who a sent message hasn't reached yet, and how long it's tried. */
function NotDelivered({ message }: { message: Message }) {
  // One line for each reason.
  const reasons = new Map<string, Undelivered[]>();
  for (const one of message.undelivered) {
    const reason = one.said ?? one.why;
    reasons.set(reason, [...(reasons.get(reason) ?? []), one]);
  }
  return (
    <>
      {[...reasons].map(([reason, people]) => {
        const { why, said = "", until } = people[0]!;
        const values = { names: formatList(people.map(nameOf)), date: formatDate(until), said };
        return (
          <p key={reason} class="mail-undelivered">
            {t(UNDELIVERED[why], values)}
          </p>
        );
      })}
    </>
  );
}

/** When a message was sent, with how long ago while it's recent. */
function WhenText({ when }: { when: Date }) {
  const now = new Date();
  const text = listDate(when, now);
  const minutes = Math.round((now.getTime() - when.getTime()) / 60_000);
  if (minutes < 0 || minutes >= 24 * 60) {
    const time = new Intl.DateTimeFormat(getLocale(), { timeStyle: "short" }).format(when);
    return <>{text === time ? text : `${text}, ${time}`}</>;
  }
  const ago = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });
  return (
    <>
      {text}
      <span class="mail-ago">
        {" "}
        ({minutes < 60 ? ago.format(-minutes, "minute") : ago.format(-Math.round(minutes / 60), "hour")})
      </span>
    </>
  );
}

/** Every address on a message, for seeing who it's really from. */
function Details({ message, when }: { message: Message; when: Date }) {
  const sent = message.sent_at === null ? when.getTime() : message.sent_at * 1000;
  const people = (list: readonly Person[]) =>
    list.map((person) => (person.name ? `${person.name} <${person.address}>` : person.address)).join(", ");
  const lines: [string, string][] = [
    [t("mail.from"), message.from ? people([message.from]) : t("mail.unknown")],
    [t("mail.replyTo"), people(message.reply_to)],
    [t("mail.toField"), people(message.to)],
    [t("mail.cc"), people(message.cc)],
    [t("mail.bcc"), people(message.bcc)],
    [t("mail.date"), formatMoment(sent)],
  ];
  return (
    <dl class="mail-details">
      {lines
        .filter(([, text]) => text !== "")
        .map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A message's text. `onWrite` opens links to email addresses. Pictures
 * from the internet wait until the reader asks, unless `message.pictures`
 * says they always see them from its sender; `always` is that sender, for
 * a button that always shows theirs. */
export function MessageText({
  message,
  onWrite,
  always,
}: {
  message: Pick<Message, "id" | "version" | "reading" | "from"> & { pictures?: boolean };
  onWrite?: (to: Person) => void;
  always?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const [blocked, setBlocked] = useState(0);
  const [pictures, setPictures] = useState(message.pictures ?? false);
  const [problem, setProblem] = useState("");
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  if (message.reading === "waiting") return <p class="mail-body loading">{t("mail.reading")}</p>;
  if (message.reading === "failed" || state === "failed") {
    return (
      <div class="mail-body">
        <p>{t("mail.cantShow")}</p>
        <a class="button secondary" href={originalPath(message.id)} download>
          <DownloadIcon />
          {t("mail.downloadMessage")}
        </a>
      </div>
    );
  }

  function shown() {
    const page = frame.current?.contentDocument;
    // An error's answer isn't a page of the server's own making.
    const root = page?.documentElement;
    if (!page || !root?.dataset["blocked"]) {
      setState("failed");
      return;
    }
    stop.current();
    stop.current = fit(frame.current!, page);
    page.title = t("mail.title");
    for (const fold of page.querySelectorAll("summary")) {
      fold.title = t("mail.quoted");
      fold.setAttribute("aria-label", t("mail.quoted"));
    }
    // Keys pressed in the message are for the page around it, such as Mail's
    // shortcuts.
    page.addEventListener("keydown", (event) => {
      if (!document.dispatchEvent(new KeyboardEvent("keydown", event))) event.preventDefault();
    });
    if (onWrite) {
      page.addEventListener("click", (event) => {
        const link = (event.target as Element | null)?.closest?.("a[href]");
        const to = /^mailto:([^?]+)/i.exec(link?.getAttribute("href") ?? "")?.[1];
        if (!to) return;
        event.preventDefault();
        let address = to;
        try {
          address = decodeURIComponent(to);
        } catch {
          // It's as it is.
        }
        onWrite({ name: null, address });
      });
    }
    setBlocked(Number(root.dataset["blocked"]));
    setState("shown");
  }

  async function alwaysShow(sender: string) {
    setProblem("");
    try {
      await addPictureSender(sender);
      setPictures(true);
    } catch (error) {
      setProblem(problemText(error));
    }
  }

  return (
    <div class="mail-body">
      {blocked > 0 && !pictures && (
        <div class="mail-pictures" role="note">
          <span>{t("mail.picturesHidden")}</span>
          <span class="mail-pictures-buttons">
            <button type="button" class="link" onClick={() => setPictures(true)}>
              {t("mail.showPictures")}
            </button>
            {always && (
              <button type="button" class="link" onClick={() => void alwaysShow(always)}>
                {t("mail.alwaysShowPictures")}
              </button>
            )}
          </span>
        </div>
      )}
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
      <iframe
        ref={frame}
        class={state === "shown" ? "mail-page-frame" : "mail-page-frame loading-page"}
        title={t("mail.messageFrom", { name: message.from ? nameOf(message.from) : t("mail.unknown") })}
        src={pagePath(message, pictures)}
        // No scripts. Sharing the server's origin lets this page measure the
        // message and give it the reader's colors.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerpolicy="no-referrer"
        onLoad={shown}
      />
    </div>
  );
}

/** Keeps a message's frame as tall as its page, its page no wider than the
 * frame, and its colors the reader's. Returns a function that stops. */
function fit(frame: HTMLIFrameElement, page: Document): () => void {
  const root = page.documentElement;
  const body = page.body;
  const colors = () => {
    const ours = getComputedStyle(document.documentElement);
    for (const name of ["--text", "--accent"]) root.style.setProperty(name, ours.getPropertyValue(name));
    root.style.setProperty("--scheme", ours.getPropertyValue("--in-dark").trim() === "1" ? "dark" : "light");
  };
  let width = 0;
  const measure = () => {
    const room = frame.clientWidth;
    if (room !== width) {
      // Made smaller only as far as it stays readable. The rest scrolls.
      width = room;
      body.style.zoom = "1";
      const wanted = root.scrollWidth;
      if (wanted > room) body.style.zoom = String(Math.max(0.5, room / wanted));
    }
    // One more pixel than the page, since its height can be a fraction.
    const height = Math.ceil(body.getBoundingClientRect().bottom + root.scrollTop) + 1;
    if (Math.abs(height - frame.clientHeight) > 1) frame.style.height = `${height}px`;
  };
  colors();
  measure();
  // Quotes unfold, pictures arrive, and windows change size.
  const sizes = new ResizeObserver(measure);
  sizes.observe(body);
  sizes.observe(frame);
  const look = new MutationObserver(colors);
  look.observe(document.documentElement, { attributes: true });
  const dark = matchMedia("(prefers-color-scheme: dark)");
  dark.addEventListener("change", colors);
  return () => {
    sizes.disconnect();
    look.disconnect();
    dark.removeEventListener("change", colors);
  };
}

/** What an attachment is called, when its sender didn't say. */
function attachmentName(file: Attachment): string {
  return file.name || (file.content_type === "message/rfc822" ? t("mail.attachedMessage") : t("mail.attachment"));
}

function Attachments({ message, onSave }: { message: Message; onSave: MessageActions["onSave"] }) {
  return (
    <section class="mail-files" aria-label={t("mail.attachments", { count: message.attachments.length })}>
      {message.attachments.map((file) => {
        const name = attachmentName(file);
        const picture = PICTURES.includes(file.content_type);
        const path = partPath(message.id, file.part);
        return (
          <div key={file.part} class="mail-file">
            <a
              class="mail-file-open"
              href={picture ? partPath(message.id, file.part, true) : path}
              {...(picture ? { target: "_blank", rel: "noopener" } : { download: true })}
              aria-label={picture ? t("mail.openPicture", { name }) : t("mail.download", { name })}
            >
              <span class="mail-thumb" aria-hidden="true">
                {picture && file.size <= MAX_PREVIEW ? (
                  <img src={partPath(message.id, file.part, true)} alt="" loading="lazy" />
                ) : (
                  <ItemIcon item={{ kind: "file", name }} />
                )}
              </span>
              <span class="mail-file-text">
                <b title={name}>{name}</b>
                <span>{formatSize(file.size)}</span>
              </span>
            </a>
            {onSave && (
              <Tool label={t("mail.saveToDrive", { name })} onClick={() => onSave(message, file, name)}>
                <DriveIcon />
              </Tool>
            )}
            <a
              class="icon-button"
              href={path}
              download
              title={t("mail.download", { name })}
              aria-label={t("mail.download", { name })}
            >
              <DownloadIcon />
            </a>
          </div>
        );
      })}
    </section>
  );
}
