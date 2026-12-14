// Mail, as in Gmail (decision 44): a sidebar with Inbox and the rest, then
// the reader's labels, and a list of conversations that each open in the
// list's place.
//
// The list stays as it was while a conversation is open, so going back
// finds the same rows at the same place. Every change can be undone from
// its notice. The server sends a hint whenever the reader's mail changes,
// here or anywhere else, and what's showing loads again.

import "./messages.ts";

import type { ComponentChildren, HTMLAttributes, TargetedMouseEvent } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { api, ApiError, modulesOn, type Session } from "../api.ts";
import { BackIcon } from "../docs/icons.tsx";
import { NameDialog } from "../drive/dialogs.tsx";
import { DownloadIcon, MoreIcon, PlusIcon, RestoreIcon, StarIcon, TrashIcon } from "../drive/icons.tsx";
import { holdDrag, releaseDrag } from "../drive/move.ts";
import { t, type MessageKey } from "../i18n.ts";
import { ArchiveIcon, EditIcon, LabelIcon } from "../notes/icons.tsx";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { rememberAppPage } from "../shell/last-app.ts";
import { useLive } from "../shell/live.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { type HomeNotice, HomeNoticeView, menuAt } from "../shell/notice.tsx";
import { PageTitle, useTabTitle } from "../shell/page.tsx";
import { followLink, navigate, usePath } from "../shell/router.ts";
import { TopBar } from "../shell/top-bar.tsx";
import { ComposeWindow, type Ending, type Start } from "./compose.tsx";
import { ConversationRows, MoreRows, SelectionBar, Tool } from "./conversation-list.tsx";
import { ConversationMessages } from "./conversation.tsx";
import { DraftsIcon, InboxIcon, SentIcon, SpamIcon, UnreadIcon } from "./icons.tsx";
import {
  afterChange,
  depthOf,
  labelTree,
  leavesList,
  listOf,
  type MailView,
  nestedName,
  shortName,
  viewOf,
  viewPath,
  withNested,
} from "./lists.ts";
import {
  type Change,
  type Conversation,
  deleteLabel,
  emptyList,
  loadConversation,
  loadConversations,
  loadDraft,
  loadMailboxes,
  type Mailbox,
  type Mailboxes,
  makeChange,
  makeLabel,
  type Message,
  type OpenConversation,
  originalPath,
  renameLabel,
  saveToDrive,
  undoChange,
} from "./mail-api.ts";
import { loadDirectory } from "./people.ts";

/** The lists everyone has, in the sidebar's order. */
const LISTS: readonly { list: string; name: MessageKey; empty: MessageKey; icon: ComponentChildren }[] = [
  { list: "inbox", name: "mail.inbox", empty: "mail.emptyInbox", icon: <InboxIcon /> },
  { list: "starred", name: "mail.starred", empty: "mail.emptyStarred", icon: <StarIcon /> },
  { list: "sent", name: "mail.sent", empty: "mail.emptySent", icon: <SentIcon /> },
  { list: "drafts", name: "mail.drafts", empty: "mail.emptyDrafts", icon: <DraftsIcon /> },
  { list: "archive", name: "mail.archive", empty: "mail.emptyArchive", icon: <ArchiveIcon /> },
  { list: "spam", name: "mail.spam", empty: "mail.emptySpam", icon: <SpamIcon /> },
  { list: "trash", name: "mail.trash", empty: "mail.emptyTrashList", icon: <TrashIcon /> },
];

/** What a change says once it's made. Reading and starring show
 * themselves. */
const SAYS: Partial<Record<Change, MessageKey>> = {
  archive: "mail.archived",
  inbox: "mail.inboxed",
  spam: "mail.spammed",
  trash: "mail.trashed",
  restore: "mail.restored",
  move: "mail.moved",
  label: "mail.labeled",
  unlabel: "mail.unlabeled",
};

/** What a drop on one of the sidebar's lists does. */
const DROPS: Readonly<Record<string, Change>> = { inbox: "inbox", archive: "archive", spam: "spam", trash: "trash" };

interface OpenMenu {
  label: string;
  entries: MenuEntry[];
  place: MenuPlace;
  byKeyboard: boolean;
  /** What it's for, which is marked. */
  on: string;
  align?: "end";
}

type Open =
  | { kind: "newLabel"; parent: string | null; then?: (id: string) => void }
  | { kind: "renameLabel"; label: Mailbox }
  | { kind: "deleteLabel"; label: Mailbox }
  | { kind: "delete"; count: number; run: () => Promise<unknown> }
  | { kind: "empty"; list: "trash" | "spam" };

export function Mail({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const path = usePath();
  const view = viewOf(path);
  useEffect(() => rememberAppPage("mail", path), [path]);
  const [mailboxes, setMailboxes] = useState<Mailboxes | null>(null);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<HomeNotice | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null);
  /** The message being written, if one is. The key is the window's. */
  const [writing, setWriting] = useState<{ key: number; start: Start } | null>(null);
  const windows = useRef(0);
  /** The draft that's open in the window. */
  const writingDraft = useRef<string | null>(null);
  /** The conversations being dragged, and the list they're in. */
  const dragged = useRef<{ view: MailView; ids: string[] } | null>(null);
  const list = useList(view);

  const loadSidebar = () =>
    loadMailboxes().then(
      (found) => {
        setMailboxes(found);
        setFailed(false);
      },
      () => setFailed(true),
    );
  useEffect(() => {
    void loadSidebar();
    void loadDirectory();
  }, []);
  useLive("mail", () => void loadSidebar());
  useEffect(() => setSidebarOpen(false), [path]);

  const labels = labelTree(mailboxes?.mailboxes ?? []);
  const driveOn = modulesOn(session).includes("drive");
  const inbox = mailboxes?.mailboxes.find((mailbox) => mailbox.role === "inbox");

  const close = () => setOpen(null);
  const labelName = (id: string | undefined) => {
    const label = labels.find((one) => one.id === id);
    return label ? shortName(label.name) : "";
  };

  /** What a list is called. */
  function nameOf(where: Pick<MailView, "list" | "label">): string {
    if (where.label) return labelName(where.list);
    const known = LISTS.find((one) => one.list === where.list);
    return known ? t(known.name) : "";
  }

  function problem(error: unknown) {
    setNotice({ text: problemText(error), problem: true });
  }

  // Writing.

  /** Opens a window to write in. The one that's open closes, and its draft
   * is kept. */
  function write(start: Start) {
    windows.current += 1;
    writingDraft.current = start.kind === "draft" ? start.draft.id : null;
    setWriting({ key: windows.current, start });
    setSidebarOpen(false);
  }

  function openDraft(id: string) {
    // It's open already.
    if (writing && writingDraft.current === id) {
      document.querySelector<HTMLElement>(".mail-compose .mail-write")?.focus();
      return;
    }
    loadDraft(id).then((draft) => write({ kind: "draft", draft }), problem);
  }

  function written(ending: Ending) {
    setWriting(null);
    writingDraft.current = null;
    if (ending.kind === "sent") {
      setNotice({
        text: t("mail.messageSent"),
        link: { label: t("mail.viewMessage"), href: viewPath({ list: "sent", label: false }, ending.conversation) },
      });
    } else if (ending.kind === "deleted" && ending.draft) {
      makeChange("drafts", { messages: [ending.draft] }, "trash").then(
        (undo) =>
          setNotice({
            text: t("mail.draftDeleted"),
            undo: () => undoChange(undo).then(() => setNotice({ text: t("mail.undone") }), problem),
          }),
        problem,
      );
    }
  }

  /** Makes a change to conversations, shows it at once, and says what it
   * did, with Undo. */
  async function change(from: MailView, ids: readonly string[], what: Change, label?: string) {
    if (ids.length === 0) return;
    list.follow(from, ids, what, label);
    try {
      const undo = await makeChange(from.list, { conversations: ids }, what, label);
      const says = SAYS[what];
      if (!says) return;
      setNotice({
        text: t(says, { count: ids.length, label: labelName(label) }),
        undo: undo.was.length > 0 ? () => undoChange(undo).then(() => setNotice({ text: t("mail.undone") }), problem) : undefined,
      });
    } catch (error) {
      problem(error);
      list.reload();
    }
  }

  function openMenu(event: MouseEvent, holder: Element, on: string, label: string, entries: MenuEntry[]) {
    if (entries.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    setMenu({ label, entries, on, ...menuAt(event, holder) });
  }

  function buttonMenu(event: TargetedMouseEvent<HTMLButtonElement>, on: string, label: string, entries: MenuEntry[]) {
    setMenu({ label, entries, on, place: { under: event.currentTarget }, byKeyboard: event.detail === 0, align: "end" });
  }

  // Labels.

  function newLabel(parent: string | null, then?: (id: string) => void) {
    setOpen({ kind: "newLabel", parent, then });
  }

  function labelMenu(label: Mailbox): MenuEntry[] {
    return [
      { label: t("mail.open"), onSelect: () => navigate(viewPath(listOf(label))) },
      { label: t("mail.newLabelInside"), onSelect: () => newLabel(label.name) },
      SEPARATOR,
      { label: t("mail.renameLabel"), onSelect: () => setOpen({ kind: "renameLabel", label }) },
      { label: t("mail.deleteLabel"), onSelect: () => setOpen({ kind: "deleteLabel", label }) },
    ];
  }

  /** Every label, checked when all of `on` have it. Choosing one adds it or
   * takes it off. */
  function labelChoices(
    from: MailView,
    ids: readonly string[],
    on: readonly (readonly string[])[],
    done?: () => void,
  ): MenuEntry[] {
    const choices: MenuEntry[] = labels.map((label) => {
      const checked = on.length > 0 && on.every((all) => all.includes(label.id));
      return {
        label: label.name,
        checked,
        onSelect: () => {
          void change(from, ids, checked ? "unlabel" : "label", label.id);
          done?.();
        },
      };
    });
    if (choices.length > 0) choices.push(SEPARATOR);
    choices.push({
      label: t("mail.newLabelMenu"),
      onSelect: () => newLabel(null, (id) => void change(from, ids, "label", id)),
    });
    return choices;
  }

  function moveChoices(from: MailView, ids: readonly string[], moved?: () => void): MenuEntry[] {
    const move = (label: string) => {
      void change(from, ids, "move", label);
      moved?.();
    };
    const choices: MenuEntry[] = labels
      .filter((label) => label.id !== from.list)
      .map((label) => ({ label: label.name, icon: <LabelIcon />, onSelect: () => move(label.id) }));
    if (choices.length > 0) choices.push(SEPARATOR);
    choices.push({ label: t("mail.newLabelMenu"), onSelect: () => newLabel(null, move) });
    return choices;
  }

  /** What can be done with conversations in a list, for the bar over it,
   * an open conversation's, and a row's menu. `gone` runs when they leave
   * the list. */
  function actionsFor(
    from: MailView,
    rows: readonly Pick<Conversation, "id" | "labels" | "unread" | "starred">[],
    gone?: () => void,
  ) {
    const ids = rows.map((row) => row.id);
    const act = (what: Change) => () => {
      void change(from, ids, what);
      if (leavesList(from, what) || what === "unread") gone?.();
    };
    const removed = from.list === "trash" || from.list === "spam";
    const unread = rows.some((row) => row.unread);
    const starred = rows.every((row) => row.starred);
    const main: { label: string; icon: ComponentChildren; run: () => void }[] = [];
    if (from.list === "trash") main.push({ label: t("mail.doRestore"), icon: <RestoreIcon />, run: act("restore") });
    else if (from.list === "spam") main.push({ label: t("mail.doNotSpam"), icon: <InboxIcon />, run: act("restore") });
    else if (from.list === "archive") main.push({ label: t("mail.doInbox"), icon: <InboxIcon />, run: act("inbox") });
    else main.push({ label: t("mail.doArchive"), icon: <ArchiveIcon />, run: act("archive") });
    if (!removed && from.list !== "drafts") main.push({ label: t("mail.doSpam"), icon: <SpamIcon />, run: act("spam") });
    main.push(
      removed
        ? {
            label: t("mail.doDelete"),
            icon: <TrashIcon />,
            run: () =>
              setOpen({
                kind: "delete",
                count: ids.length,
                run: async () => {
                  await makeChange(from.list, { conversations: ids }, "delete");
                  list.follow(from, ids, "delete");
                  gone?.();
                  setNotice({ text: t("mail.deleted", { count: ids.length }) });
                },
              }),
          }
        : { label: t("mail.doTrash"), icon: <TrashIcon />, run: act("trash") },
    );
    const more: MenuEntry[] = [
      { label: unread ? t("mail.doRead") : t("mail.doUnread"), onSelect: act(unread ? "read" : "unread") },
      { label: starred ? t("mail.doUnstar") : t("mail.doStar"), onSelect: act(starred ? "unstar" : "star") },
    ];
    if (!removed) {
      more.push(
        SEPARATOR,
        {
          label: t("mail.doLabel"),
          submenu: labelChoices(
            from,
            ids,
            rows.map((row) => row.labels),
            undefined,
          ),
        },
        { label: t("mail.doMove"), submenu: moveChoices(from, ids, () => leavesList(from, "move", "") && gone?.()) },
      );
    }
    return { main, more, removed };
  }

  // Dragging conversations onto the sidebar.

  function takes(where: Pick<MailView, "list" | "label">): boolean {
    const held = dragged.current;
    return held !== null && held.view.list !== where.list && (where.label || where.list in DROPS);
  }

  function dropProps(where: Pick<MailView, "list" | "label">, menuOpen: boolean): HTMLAttributes<HTMLDivElement> {
    const id = where.list;
    return {
      class: dropOn === id ? "place-row drop-target" : menuOpen ? "place-row menu-open" : "place-row",
      onDragOver: (event: DragEvent) => {
        if (!takes(where)) return;
        event.preventDefault();
        event.dataTransfer!.dropEffect = "move";
        if (dropOn !== id) setDropOn(id);
      },
      onDragLeave: (event: DragEvent) => {
        const into = event.relatedTarget as Node | null;
        if (!into || !(event.currentTarget as Element).contains(into)) setDropOn((on) => (on === id ? null : on));
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDropOn(null);
        const held = dragged.current;
        const taken = takes(where);
        dragged.current = null;
        if (!held || !taken) return;
        if (where.label) void change(held.view, held.ids, "move", where.list);
        else void change(held.view, held.ids, DROPS[where.list]!);
      },
    };
  }

  let page: ComponentChildren;
  if (!view || (view.label && mailboxes && !labels.some((label) => label.id === view.list))) {
    page = (
      <main class="page narrow">
        <PageTitle>{view ? t("mail.labels") : t("notFound.title")}</PageTitle>
        <p>{view ? t("mail.noLabel") : t("notFound.body")}</p>
      </main>
    );
  } else {
    const here = view;
    const name = nameOf(view);
    const empty = LISTS.find((one) => one.list === view.list)?.empty ?? "mail.emptyLabel";
    const { rows, selected } = list;
    const chosen = (rows ?? []).filter((row) => selected.has(row.id));
    const bar = actionsFor(view, chosen);
    page = (
      <>
        <main class="page mail-page" hidden={view.open !== null}>
          <div class="page-head">
            <PageTitle tab={view.open ? undefined : tabTitle(name, view, inbox)}>{name}</PageTitle>
            {(view.list === "trash" || view.list === "spam") && rows && rows.length > 0 && (
              <button
                type="button"
                class="secondary"
                onClick={() => setOpen({ kind: "empty", list: here.list as "trash" | "spam" })}
              >
                {view.list === "trash" ? t("mail.emptyTrashButton") : t("mail.emptySpamButton")}
              </button>
            )}
          </div>
          {(view.list === "trash" || view.list === "spam") && mailboxes && rows && rows.length > 0 && (
            <p class="hint">{t("mail.removedAfter", { count: mailboxes.trash_days })}</p>
          )}
          {list.error || failed ? (
            <p class="error" role="alert">
              {list.error || t("mail.loadFailed")}
            </p>
          ) : rows === null ? (
            <p class="loading">{t("shell.loading")}</p>
          ) : rows.length === 0 ? (
            <p class="hint">{t(empty)}</p>
          ) : (
            <>
              <SelectionBar
                count={chosen.length}
                all={chosen.length === rows.length}
                some={chosen.length > 0}
                onAll={() => list.select(rows.map((row) => row.id))}
                onClear={() => list.select([])}
              >
                {bar.main.map((action) => (
                  <Tool key={action.label} label={action.label} onClick={action.run}>
                    {action.icon}
                  </Tool>
                ))}
                <Tool
                  label={t("mail.more")}
                  menu={menu?.on === "bar"}
                  onClick={(event) => buttonMenu(event, "bar", t("mail.actions"), bar.more)}
                >
                  <MoreIcon />
                </Tool>
              </SelectionBar>
              <ConversationRows
                view={view}
                rows={rows}
                labels={labels}
                selected={selected}
                menuOn={menu?.on ?? null}
                actions={{
                  onDraft: openDraft,
                  onSelect: list.toggle,
                  onChange: (id, what) => void change(here, [id], what),
                  onMenu: (event, row, fromButton) => {
                    // A row that's selected brings the others with it.
                    const on = selected.has(row.id) ? chosen : [row];
                    const { main, more } = actionsFor(here, on);
                    const entries: MenuEntry[] = [
                      ...main.map((action) => ({ label: action.label, icon: action.icon, onSelect: action.run })),
                      SEPARATOR,
                      ...more,
                    ];
                    const label = t("mail.actionsFor", { subject: row.subject || t("mail.noSubject") });
                    if (fromButton) buttonMenu(event as TargetedMouseEvent<HTMLButtonElement>, row.id, label, entries);
                    else openMenu(event, event.currentTarget, row.id, label, entries);
                  },
                  onDrag: (event, row) => {
                    if (!event) {
                      dragged.current = null;
                      releaseDrag();
                      setDropOn(null);
                      return;
                    }
                    const ids = selected.has(row.id) ? chosen.map((one) => one.id) : [row.id];
                    dragged.current = { view: here, ids };
                    event.dataTransfer!.effectAllowed = "move";
                    holdDrag(
                      event,
                      ids.length > 1 ? t("mail.dragging", { count: ids.length }) : row.subject || t("mail.noSubject"),
                    );
                  },
                }}
              />
              {list.more && <MoreRows key={rows.length} onMore={list.loadMore} />}
            </>
          )}
        </main>
        {view.open && (
          <ConversationPage
            key={`${view.list}/${view.open}`}
            view={view}
            id={view.open}
            place={name}
            labels={labels}
            menuOn={menu?.on ?? null}
            actionsFor={(row, gone) => actionsFor(here, [row], gone)}
            onMenu={buttonMenu}
            onMessageMenu={(event, message, entries) =>
              event.type === "contextmenu"
                ? openMenu(event, event.currentTarget as Element, message.id, t("mail.messageActions"), entries)
                : buttonMenu(event as TargetedMouseEvent<HTMLButtonElement>, message.id, t("mail.messageActions"), entries)
            }
            onRead={(id) => list.follow(here, [id], "read")}
            onNotice={setNotice}
            onAskDelete={(run) => setOpen({ kind: "delete", count: 1, run })}
            onWrite={write}
            onDraft={openDraft}
            driveOn={driveOn}
          />
        )}
      </>
    );
  }

  let dialog: ComponentChildren = null;
  if (open?.kind === "newLabel") {
    const { parent, then } = open;
    dialog = (
      <NameDialog
        title={parent === null ? t("mail.newLabel") : t("mail.newLabelIn", { label: shortName(parent) })}
        submit={t("mail.createLabel")}
        onSubmit={async (name) => {
          const { id } = await makeLabel(nestedName(parent, name));
          close();
          await loadSidebar();
          then?.(id);
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "renameLabel") {
    const { label } = open;
    const at = label.name.lastIndexOf("/");
    dialog = (
      <NameDialog
        title={t("mail.renameLabelTitle", { label: shortName(label.name) })}
        submit={t("mail.renameLabelButton")}
        initial={shortName(label.name)}
        onSubmit={async (name) => {
          await renameLabel(label.id, nestedName(at < 0 ? null : label.name.slice(0, at), name));
          close();
          void loadSidebar();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "deleteLabel") {
    const { label } = open;
    const family = withNested(labels, label);
    dialog = (
      <ConfirmDialog
        title={t("mail.deleteLabelTitle", { label: shortName(label.name) })}
        body={family.length > 1 ? t("mail.deleteLabelsBody") : t("mail.deleteLabelBody")}
        confirm={t("mail.deleteLabel")}
        onConfirm={async () => {
          await deleteLabel(label.id);
          close();
          if (view?.label && family.some((one) => one.id === view.list)) navigate("/mail/");
          setNotice({ text: t("mail.labelDeleted", { label: shortName(label.name) }) });
          void loadSidebar();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "delete") {
    const { count, run } = open;
    dialog = (
      <ConfirmDialog
        title={t("mail.deleteTitle", { count })}
        body={t("mail.deleteBody")}
        confirm={t("mail.doDelete")}
        onConfirm={async () => {
          await run();
          close();
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "empty") {
    const which = open.list;
    const trash = which === "trash";
    dialog = (
      <ConfirmDialog
        title={trash ? t("mail.emptyTrashTitle") : t("mail.emptySpamTitle")}
        body={t("mail.deleteBody")}
        confirm={trash ? t("mail.emptyTrashButton") : t("mail.emptySpamButton")}
        onConfirm={async () => {
          await emptyList(which);
          close();
          list.reload();
          setNotice({ text: t("mail.emptied", { place: nameOf({ list: which, label: false }) }) });
        }}
        onClose={close}
      />
    );
  }

  const place = (where: Pick<MailView, "list" | "label">, name: string, icon: ComponentChildren, mailbox?: Mailbox) => {
    const count = mailbox?.count ?? 0;
    const depth = mailbox && where.label ? depthOf(mailbox.name) : 0;
    return (
      <li key={where.list}>
        <div
          {...dropProps(where, menu?.on === where.list)}
          onContextMenu={
            where.label && mailbox
              ? (event) =>
                  openMenu(event, event.currentTarget, mailbox.id, t("mail.actionsFor", { subject: name }), labelMenu(mailbox))
              : undefined
          }
        >
          <a
            class={count > 0 && where.list !== "drafts" ? "place mail-place unread" : "place mail-place"}
            href={viewPath(where)}
            onClick={followLink}
            aria-current={view?.list === where.list ? "page" : undefined}
            style={depth > 0 ? { paddingLeft: `${36 + depth * 20}px` } : undefined}
          >
            {icon}
            <span class="place-name">{name}</span>
            {count > 0 && (
              <>
                <span class="place-count" aria-hidden="true">
                  {count}
                </span>
                <span class="visually-hidden">
                  {where.list === "drafts" ? t("mail.draftCount", { count }) : t("mail.unreadCount", { count })}
                </span>
              </>
            )}
          </a>
        </div>
      </li>
    );
  };

  return (
    <div class={sidebarOpen ? "frame sidebar-open" : "frame"}>
      <TopBar
        session={session}
        onSignOut={onSignOut}
        module={t("apps.mail")}
        home="/mail/"
        settings="/settings/account"
        menuOpen={sidebarOpen}
        onMenu={() => setSidebarOpen(!sidebarOpen)}
      />
      <nav id="sidebar" class="sidebar" aria-label={t("mail.places")}>
        <button type="button" class="new-button" onClick={() => write({ kind: "new" })}>
          <EditIcon />
          {t("mail.newMessage")}
        </button>
        <ul class="places">
          {LISTS.map(({ list: which, name, icon }) =>
            place(
              { list: which, label: false },
              t(name),
              icon,
              // An unread count on what the reader wrote, or deleted, says
              // nothing they need.
              which === "inbox" || which === "drafts" || which === "spam"
                ? mailboxes?.mailboxes.find((mailbox) => mailbox.role === which)
                : undefined,
            ),
          )}
          <li>
            <div class="places-heading folders-heading">
              <span id="mail-labels">{t("mail.labels")}</span>
              <button
                type="button"
                class="icon-button"
                title={t("mail.newLabel")}
                aria-label={t("mail.newLabel")}
                onClick={() => newLabel(null)}
              >
                <PlusIcon />
              </button>
            </div>
            {labels.length > 0 && (
              <ul class="places" aria-labelledby="mail-labels">
                {labels.map((label) => place(listOf(label), shortName(label.name), <LabelIcon />, label))}
              </ul>
            )}
          </li>
        </ul>
      </nav>
      <div class="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <Scroller at={view ? `${view.list}/${view.open ?? ""}` : ""} list={view?.open === null ? (view?.list ?? "") : null}>
        {page}
      </Scroller>
      {menu && (
        <Menu
          label={menu.label}
          entries={menu.entries}
          place={menu.place}
          align={menu.align}
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog}
      {!writing && view?.open === null && (
        <button type="button" class="mail-fab" aria-label={t("mail.newMessage")} onClick={() => write({ kind: "new" })}>
          <EditIcon />
        </button>
      )}
      {writing && (
        <ComposeWindow
          key={writing.key}
          start={writing.start}
          driveOn={driveOn}
          onDraft={(id) => (writingDraft.current = id)}
          onEnd={written}
        />
      )}
      <div class="notice-area" role="status">
        {notice && <HomeNoticeView notice={notice} onClose={() => setNotice(null)} />}
      </div>
    </div>
  );
}

/** Inbox's tab says how much is unread, as Gmail's does. */
function tabTitle(name: string, view: MailView, inbox: Mailbox | undefined): string {
  return view.list === "inbox" && inbox && inbox.count > 0 ? `(${inbox.count}) ${name}` : name;
}

/** The panel the page scrolls in. A conversation starts at its top, and
 * going back to the list it's in finds the place it was opened from. */
function Scroller({ at, list, children }: { at: string; list: string | null; children: ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null);
  const last = useRef<{ list: string; top: number }>({ list: "", top: 0 });
  useLayoutEffect(() => {
    panel.current!.scrollTop = list !== null && last.current.list === list ? last.current.top : 0;
    if (list !== null && last.current.list !== list) last.current = { list, top: 0 };
  }, [at]);
  return (
    <div
      ref={panel}
      class="frame-main"
      onScroll={(event) => {
        if (list !== null) last.current = { list, top: event.currentTarget.scrollTop };
      }}
    >
      {children}
    </div>
  );
}

/** The rows of the list at `view`, as far as they've loaded, and which are
 * selected. They stay while a conversation in the list is open. */
function useList(view: MailView | null) {
  const name = view?.list ?? null;
  const [rows, setRows] = useState<Conversation[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const lastPicked = useRef<string | null>(null);
  // What the newest load is for, so one for another list, or from before
  // a change, is left alone.
  const turn = useRef(0);
  const state = useRef({ rows, next });
  state.current = { rows, next };

  /** Loads the list again, as far down as it went. */
  async function load(list: string) {
    const mine = (turn.current += 1);
    const wanted = state.current.rows?.length ?? 0;
    try {
      let found: Conversation[] = [];
      let after: string | null = null;
      do {
        const page = await loadConversations(list, after);
        if (turn.current !== mine) return;
        found = [...found, ...page.conversations];
        after = page.next;
      } while (after && found.length < wanted);
      setRows(found);
      setNext(after);
      setError("");
      const there = new Set(found.map((row) => row.id));
      setSelected((now) => new Set([...now].filter((id) => there.has(id))));
    } catch (problem) {
      if (turn.current === mine) setError(problemText(problem));
    }
  }

  useLayoutEffect(() => {
    state.current = { rows: null, next: null };
    setRows(null);
    setNext(null);
    setError("");
    setSelected(new Set());
    lastPicked.current = null;
    if (name) void load(name);
    return () => {
      turn.current += 1;
    };
  }, [name]);
  const reload = () => {
    if (name) void load(name);
  };
  useLive("mail", reload);

  return {
    rows,
    selected,
    error,
    more: next !== null,
    reload,
    async loadMore() {
      const { rows: now, next: after } = state.current;
      if (!name || !after || !now) return;
      const mine = (turn.current += 1);
      try {
        const page = await loadConversations(name, after);
        if (turn.current !== mine) return;
        const known = new Set(now.map((row) => row.id));
        setRows([...now, ...page.conversations.filter((row) => !known.has(row.id))]);
        setNext(page.next);
      } catch (problem) {
        if (turn.current === mine) setError(problemText(problem));
      }
    },
    select(ids: readonly string[]) {
      setSelected(new Set(ids));
      lastPicked.current = null;
    },
    /** Selects a row, or with `range`, every one from the last selected. */
    toggle(id: string, range: boolean) {
      const all = (state.current.rows ?? []).map((row) => row.id);
      const from = lastPicked.current === null ? -1 : all.indexOf(lastPicked.current);
      const to = all.indexOf(id);
      setSelected((now) => {
        const then = new Set(now);
        if (range && from >= 0) {
          for (const one of all.slice(Math.min(from, to), Math.max(from, to) + 1)) then.add(one);
        } else if (!then.delete(id)) then.add(id);
        return then;
      });
      lastPicked.current = id;
    },
    /** Shows a change before the server says it's made. */
    follow(from: MailView, ids: readonly string[], what: Change, label?: string) {
      if (from.list !== name) return;
      // A load from before the change would bring the rows back.
      turn.current += 1;
      const changed = new Set(ids);
      const leaves = leavesList(from, what, label);
      setRows(
        (now) =>
          now &&
          (leaves
            ? now.filter((row) => !changed.has(row.id))
            : now.map((row) => (changed.has(row.id) ? afterChange(row, what, label) : row))),
      );
      if (leaves) setSelected((now) => new Set([...now].filter((id) => !changed.has(id))));
    },
  };
}

type RowState = Pick<Conversation, "id" | "labels" | "unread" | "starred">;

function ConversationPage({
  view,
  id,
  place,
  labels,
  menuOn,
  actionsFor,
  onMenu,
  onMessageMenu,
  onRead,
  onNotice,
  onAskDelete,
  onWrite,
  onDraft,
  driveOn,
}: {
  view: MailView;
  id: string;
  /** The list's name, which the back button says. */
  place: string;
  labels: readonly Mailbox[];
  menuOn: string | null;
  actionsFor: (
    row: RowState,
    gone: () => void,
  ) => { main: { label: string; icon: ComponentChildren; run: () => void }[]; more: MenuEntry[]; removed: boolean };
  onMenu: (event: TargetedMouseEvent<HTMLButtonElement>, on: string, label: string, entries: MenuEntry[]) => void;
  onMessageMenu: (event: MouseEvent, message: Message, entries: MenuEntry[]) => void;
  onRead: (id: string) => void;
  onNotice: (notice: HomeNotice) => void;
  onAskDelete: (run: () => Promise<unknown>) => void;
  onWrite: (start: Start) => void;
  onDraft: (id: string) => void;
  driveOn: boolean;
}) {
  const [conversation, setConversation] = useState<OpenConversation | null>(null);
  const [error, setError] = useState("");
  const read = useRef(false);
  const back = () => navigate(viewPath(view));
  const [left, setLeft] = useState(false);
  const leave = () => {
    setLeft(true);
    back();
  };

  function load() {
    loadConversation(id, view.list).then(
      (found) => {
        setConversation(found);
        setError("");
        // Opening it reads it, once: marking it unread after that keeps it
        // unread.
        if (!read.current && found.messages.some((message) => message.unread)) {
          makeChange(view.list, { conversations: [id] }, "read").then(
            () => onRead(id),
            () => undefined,
          );
        }
        read.current = true;
      },
      (problem) => {
        // Its last message left the list, such as from another tab.
        if (problem instanceof ApiError && problem.status === 404 && conversation) back();
        else setError(problemText(problem));
      },
    );
  }
  useEffect(load, []);
  useLive("mail", () => {
    if (!left) load();
  });
  useTabTitle(`${conversation?.subject || t("mail.noSubject")} - ${place}`);

  const row: RowState = {
    id,
    labels: conversation?.labels ?? [],
    // It's been read by now, so the menu offers to mark it as unread.
    unread: false,
    starred: conversation?.messages.some((message) => message.starred) ?? false,
  };
  const { main, more, removed } = actionsFor(row, leave);

  async function changeMessage(message: Message, what: Change, says?: string) {
    try {
      const undo = await makeChange(view.list, { messages: [message.id] }, what);
      if (says) {
        onNotice({
          text: says,
          undo: () =>
            undoChange(undo).then(
              () => onNotice({ text: t("mail.undone") }),
              (problem) => onNotice({ text: problemText(problem), problem: true }),
            ),
        });
      }
    } catch (problem) {
      onNotice({ text: problemText(problem), problem: true });
    }
  }

  return (
    <main class="page mail-page mail-open">
      <div class="mail-tools" role="toolbar" aria-label={t("mail.actions")}>
        <Tool label={t("mail.back", { place })} onClick={back}>
          <BackIcon />
        </Tool>
        {conversation && (
          <>
            {main.map((action) => (
              <Tool key={action.label} label={action.label} onClick={action.run}>
                {action.icon}
              </Tool>
            ))}
            {!removed && (
              <Tool
                label={t("mail.doUnread")}
                onClick={() => {
                  const unread = more.find((entry) => entry !== SEPARATOR && entry.label === t("mail.doUnread"));
                  if (unread && unread !== SEPARATOR) unread.onSelect?.();
                }}
              >
                <UnreadIcon />
              </Tool>
            )}
            <Tool
              label={t("mail.more")}
              menu={menuOn === "open"}
              onClick={(event) => onMenu(event, "open", t("mail.actions"), more)}
            >
              <MoreIcon />
            </Tool>
          </>
        )}
      </div>
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : conversation === null ? (
        <p class="loading">{t("shell.loading")}</p>
      ) : (
        <ConversationMessages
          conversation={conversation}
          labels={labels}
          actions={{
            menuOn,
            onAnswer: removed
              ? undefined
              : (message, how) => onWrite({ kind: "answer", how, message, subject: conversation.subject }),
            onDraft: (message) => onDraft(message.id),
            onWrite: (to) => onWrite({ kind: "new", to: [to] }),
            onStar: (message) => void changeMessage(message, message.starred ? "unstar" : "star"),
            onMenu: (event, message, entries) =>
              onMessageMenu(event, message, [
                ...entries,
                {
                  label: t("mail.downloadMessage"),
                  icon: <DownloadIcon />,
                  onSelect: () => location.assign(originalPath(message.id)),
                },
                SEPARATOR,
                removed
                  ? {
                      label: t("mail.deleteMessage"),
                      icon: <TrashIcon />,
                      onSelect: () => onAskDelete(() => makeChange(view.list, { messages: [message.id] }, "delete")),
                    }
                  : {
                      label: t("mail.trashMessage"),
                      icon: <TrashIcon />,
                      onSelect: () => void changeMessage(message, "trash", t("mail.messageTrashed")),
                    },
              ]),
            onSave: driveOn
              ? (message, file) => {
                  saveToDrive(message.id, file.part).then(
                    (saved) =>
                      onNotice({
                        text: t("mail.savedToDrive", { name: saved.name }),
                        undo: () => api("DELETE", `/api/drive/items/${saved.id}`),
                      }),
                    (problem) => onNotice({ text: problemText(problem), problem: true }),
                  );
                }
              : undefined,
          }}
        />
      )}
    </main>
  );
}
