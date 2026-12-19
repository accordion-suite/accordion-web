// A list of conversations, such as Inbox, as in Gmail: a row for each, with
// who wrote, the subject, and the start of the newest message. A row opens
// with a click, and its actions are on it under the pointer, in its
// right-click menu, and over the list once some are selected.
//
// On phones, a row has a line for each, and the circle with the sender's
// initial selects it.

import type { ComponentChildren, TargetedDragEvent, TargetedMouseEvent } from "preact";
import { useEffect, useRef } from "preact/hooks";

import { CheckIcon, CloseIcon, MoreIcon, StarIcon, TrashIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { ArchiveIcon } from "../notes/icons.tsx";
import { Face } from "../shell/avatar.tsx";
import { followLink } from "../shell/router.ts";
import { AttachmentIcon, ReadIcon, SnoozeIcon, UnreadIcon } from "./icons.tsx";
import { colorOf, listDate, type MailView, shortName, viewPath, writerNames } from "./lists.ts";
import type { Change, Conversation, Mailbox, Person } from "./mail-api.ts";
import { localPerson, useDirectory } from "./people.ts";
import { sendDate } from "./schedule-times.ts";

/** A button with an icon, named by its tooltip. */
export function Tool({
  label,
  onClick,
  menu,
  children,
}: {
  label: string;
  onClick: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
  /** For one that opens a menu, whether it's open. */
  menu?: boolean;
  children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      class="icon-button"
      title={label}
      aria-label={label}
      aria-haspopup={menu === undefined ? undefined : "menu"}
      aria-expanded={menu}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A circle with the picture of someone on this server, or anyone else's
 * initial, in a color that's always theirs. */
export function MailFace({ person }: { person: Person | null }) {
  const name = person?.name || person?.address || "";
  const local = localPerson(person?.address ?? "", useDirectory());
  return (
    <span class="mail-face" style={{ background: `var(--caret-${colorOf(person?.address ?? "")})` }} aria-hidden="true">
      <Face user={local?.id} name={name} letters={name === "" ? "?" : undefined} />
    </span>
  );
}

/** The labels on a conversation, by the last part of their names. */
export function LabelChips({ ids, labels, except }: { ids: readonly string[]; labels: readonly Mailbox[]; except?: string }) {
  const shown = labels.filter((label) => ids.includes(label.id) && label.id !== except);
  return (
    <>
      {shown.map((label) => (
        <span key={label.id} class="mail-label" title={label.name}>
          {shortName(label.name)}
        </span>
      ))}
    </>
  );
}

export interface RowActions {
  /** Selects a row or not, and with Shift, everything from the last one. */
  onSelect: (id: string, range: boolean) => void;
  onChange: (id: string, change: Change) => void;
  onSnooze: (row: Conversation) => void;
  onMenu: (event: TargetedMouseEvent<HTMLElement>, row: Conversation, fromButton: boolean) => void;
  onDrag: (event: TargetedDragEvent<HTMLElement> | null, row: Conversation) => void;
  /** Goes on writing a draft that's all its row has. */
  onDraft: (id: string) => void;
}

export function ConversationRows({
  view,
  rows,
  labels,
  selected,
  menuOn,
  actions,
}: {
  view: MailView;
  rows: readonly Conversation[];
  labels: readonly Mailbox[];
  selected: ReadonlySet<string>;
  /** The row whose menu is open. */
  menuOn: string | null;
  actions: RowActions;
}) {
  const now = new Date();
  return (
    <ul class={selected.size > 0 ? "mail-list selecting" : "mail-list"} aria-label={t("mail.list")}>
      {rows.map((row) => (
        <Row
          key={row.id}
          view={view}
          row={row}
          now={now}
          labels={labels}
          selected={selected.has(row.id)}
          menuOpen={menuOn === row.id}
          actions={actions}
        />
      ))}
    </ul>
  );
}

function Row({
  view,
  row,
  now,
  labels,
  selected,
  menuOpen,
  actions,
}: {
  view: MailView;
  row: Conversation;
  now: Date;
  labels: readonly Mailbox[];
  selected: boolean;
  menuOpen: boolean;
  actions: RowActions;
}) {
  const subject = row.subject || t("mail.noSubject");
  const other = row.people.filter((person) => !person.me).at(-1) ?? row.people[0];
  const classes = ["mail-row"];
  if (row.unread) classes.push("unread");
  if (selected) classes.push("selected");
  if (menuOpen) classes.push("menu-open");
  // Beside a reading pane, the row whose conversation is open there.
  if (view.open === row.id) classes.push("open");
  const line = row.found?.line;
  return (
    <li class={classes.join(" ")} data-row={row.id} onContextMenu={(event) => actions.onMenu(event, row, false)}>
      <input
        type="checkbox"
        aria-label={t("mail.selectOne", { subject })}
        checked={selected}
        onClick={(event) => {
          actions.onSelect(row.id, event.shiftKey);
          event.currentTarget.checked = selected;
        }}
      />
      <button
        type="button"
        class={row.starred ? "mail-star on" : "mail-star"}
        title={row.starred ? t("mail.doUnstar") : t("mail.doStar")}
        aria-label={t("mail.doStar")}
        aria-pressed={row.starred}
        onClick={() => actions.onChange(row.id, row.starred ? "unstar" : "star")}
      >
        <StarIcon filled={row.starred} />
      </button>
      <button
        type="button"
        class="mail-pick"
        aria-label={t("mail.selectOne", { subject })}
        aria-pressed={selected}
        onClick={(event) => actions.onSelect(row.id, event.shiftKey)}
      >
        {selected ? (
          <span class="mail-face picked" aria-hidden="true">
            <CheckIcon />
          </span>
        ) : (
          <MailFace person={other ?? null} />
        )}
      </button>
      <a
        class="mail-open-row"
        href={viewPath(view, row.id)}
        onClick={(event) => {
          const usual = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
          if (!row.draft_id || !usual) return followLink(event);
          event.preventDefault();
          actions.onDraft(row.draft_id);
        }}
        draggable
        onDragStart={(event) => actions.onDrag(event, row)}
        onDragEnd={() => actions.onDrag(null, row)}
      >
        {row.unread && <span class="visually-hidden">{t("mail.unread")}. </span>}
        <span class="mail-from">
          <Who row={row} />
        </span>
        <span class="mail-what">
          {view.search && row.inbox && view.list !== "inbox" && <span class="mail-label">{t("mail.inbox")}</span>}
          <LabelChips ids={row.labels} labels={labels} except={view.label || view.search ? view.list : undefined} />
          <span class="mail-subject">{subject}</span>
          <span class="mail-preview">
            {line ? line.map((piece, at) => (piece.matched ? <mark key={at}>{piece.text}</mark> : piece.text)) : row.preview}
          </span>
        </span>
        {row.attachments && (
          <span class="mail-clip" title={t("mail.hasAttachment")}>
            <AttachmentIcon />
            <span class="visually-hidden">{t("mail.hasAttachment")}</span>
          </span>
        )}
        {row.snoozed ? (
          <time
            class="mail-date mail-snoozed-date"
            dateTime={row.snoozed}
            title={t("mail.snoozedUntil", { date: sendDate(row.snoozed) })}
          >
            <span class="visually-hidden">{t("mail.snoozedUntil", { date: sendDate(row.snoozed) })}</span>
            <span aria-hidden="true">{listDate(row.snoozed, now)}</span>
          </time>
        ) : (
          <time class="mail-date" dateTime={row.at}>
            {listDate(row.at, now)}
          </time>
        )}
      </a>
      <span class="mail-quick">
        {row.inbox && view.list !== "spam" && view.list !== "trash" && (
          <Tool label={t("mail.doArchive")} onClick={() => actions.onChange(row.id, "archive")}>
            <ArchiveIcon />
          </Tool>
        )}
        {view.list !== "trash" && (
          <Tool label={t("mail.doTrash")} onClick={() => actions.onChange(row.id, "trash")}>
            <TrashIcon />
          </Tool>
        )}
        {!["trash", "spam", "drafts", "scheduled"].includes(view.list) && (
          <Tool label={t("mail.doSnooze")} onClick={() => actions.onSnooze(row)}>
            <SnoozeIcon />
          </Tool>
        )}
        <Tool
          label={row.unread ? t("mail.doRead") : t("mail.doUnread")}
          onClick={() => actions.onChange(row.id, row.unread ? "read" : "unread")}
        >
          {row.unread ? <ReadIcon /> : <UnreadIcon />}
        </Tool>
        <Tool label={t("mail.more")} menu={menuOpen} onClick={(event) => actions.onMenu(event, row, true)}>
          <MoreIcon />
        </Tool>
      </span>
    </li>
  );
}

/** Who wrote in a conversation, with those the reader hasn't read in bold,
 * or in Sent and Drafts, who it's to. */
function Who({ row }: { row: Conversation }) {
  const draft = row.draft && <span class="mail-draft">{row.scheduled ? t("mail.scheduled") : t("mail.draft")}</span>;
  // A draft to nobody yet is only that.
  if (row.draft && row.to.length === 0 && row.people.every((person) => person.me)) return draft;
  const count = row.messages > 1 && (
    <span class="mail-count" title={t("mail.messageCount", { count: row.messages })}>
      {" "}
      {row.messages}
    </span>
  );
  if (row.to.length > 0) {
    return (
      <>
        {draft} {t("mail.to", { names: row.to.join(", ") })}
        {count}
      </>
    );
  }
  const names = writerNames(row.people, t("mail.me"), t("mail.unknown"));
  return (
    <>
      {draft}{" "}
      {names.map((one, at) => (
        <span key={at} class={one?.unread ? "mail-unread-name" : "mail-read-name"}>
          {at > 0 && (one && names[at - 1] ? ", " : " ")}
          {one ? one.name : "…"}
        </span>
      ))}
      {count}
    </>
  );
}

/** Loads the next page as the end of the list comes into view. */
export function MoreRows({ onMore }: { onMore: () => void }) {
  const end = useRef<HTMLParagraphElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) more.current();
      },
      { rootMargin: "400px" },
    );
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <p ref={end} class="loading">
      {t("mail.loadingMore")}
    </p>
  );
}

/** The bar over a list: Select all and what narrows the list, or what's
 * selected and what to do with it. */
export function SelectionBar({
  count,
  all,
  some,
  empty,
  filters,
  onAll,
  onClear,
  children,
}: {
  count: number;
  /** Whether every row that's shown is selected, and whether any is. */
  all: boolean;
  some: boolean;
  /** Whether there's nothing to select. */
  empty: boolean;
  filters: ComponentChildren;
  onAll: () => void;
  onClear: () => void;
  children: ComponentChildren;
}) {
  return (
    <div class="mail-tools" role={count > 0 ? "toolbar" : undefined} aria-label={count > 0 ? t("mail.actions") : undefined}>
      <input
        type="checkbox"
        aria-label={t("mail.selectAll")}
        title={t("mail.selectAll")}
        checked={all && !empty}
        indeterminate={some && !all}
        disabled={empty}
        onChange={() => (some ? onClear() : onAll())}
      />
      {count === 0 && filters}
      {count > 0 && (
        <>
          <span class="selection-count" role="status">
            {t("mail.selected", { count })}
          </span>
          {children}
          <span class="mail-tools-end">
            <Tool label={t("mail.clearSelection")} onClick={onClear}>
              <CloseIcon />
            </Tool>
          </span>
        </>
      )}
    </div>
  );
}
