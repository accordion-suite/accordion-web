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
import { ShortcutsDialog } from "../shell/shortcuts-dialog.tsx";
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
import { PlaceSearch } from "../shell/place-search.tsx";
import { followLink, navigate, usePath, useQueryString } from "../shell/router.ts";
import { SidebarToggle } from "../shell/sidebar-toggle.tsx";
import { TopBar } from "../shell/top-bar.tsx";
import { typing } from "../shell/typing.ts";
import { hasOthers } from "./answering.ts";
import { ComposeWindow, type Ending, type Start } from "./compose.tsx";
import { ConversationRows, MoreRows, SelectionBar, Tool } from "./conversation-list.tsx";
import { ConversationMessages } from "./conversation.tsx";
import { FindBar } from "./finding-bar.tsx";
import { anyFind, type Find } from "./finding.ts";
import {
  DraftsIcon,
  ForumsIcon,
  InboxIcon,
  PromotionsIcon,
  ScheduleIcon,
  SentIcon,
  SnoozeIcon,
  SocialIcon,
  SpamIcon,
  UnreadIcon,
  UpdatesIcon,
} from "./icons.tsx";
import { keyGroups, keyReader, keysOn, type MailKey, setKeysOn } from "./keys.ts";
import {
  accountInboxes,
  afterChange,
  depthOf,
  inTab,
  labelTree,
  leavesList,
  listKey,
  listOf,
  type ListView,
  type MailView,
  nestedName,
  searchPath,
  senderOf,
  shortName,
  viewOf,
  viewPath,
  withNested,
} from "./lists.ts";
import {
  cancelSend,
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
  setSenderTab,
  type Tab,
  undoChange,
} from "./mail-api.ts";
import { loadDirectory, useDirectory } from "./people.ts";
import { ScheduleDialog } from "./schedule.tsx";
import { sendDate, snoozeChoices } from "./schedule-times.ts";
import { useWriting } from "./writing.ts";
import { useLook, useWide } from "./look.ts";

/** The lists everyone has, in the sidebar's order. */
const LISTS: readonly { list: string; name: MessageKey; empty: MessageKey; icon: ComponentChildren }[] = [
  { list: "inbox", name: "mail.inbox", empty: "mail.emptyInbox", icon: <InboxIcon /> },
  { list: "starred", name: "mail.starred", empty: "mail.emptyStarred", icon: <StarIcon /> },
  { list: "snoozed", name: "mail.snoozed", empty: "mail.emptySnoozed", icon: <SnoozeIcon /> },
  { list: "sent", name: "mail.sent", empty: "mail.emptySent", icon: <SentIcon /> },
  { list: "drafts", name: "mail.drafts", empty: "mail.emptyDrafts", icon: <DraftsIcon /> },
  { list: "scheduled", name: "mail.scheduledList", empty: "mail.emptyScheduled", icon: <ScheduleIcon /> },
  { list: "archive", name: "mail.archive", empty: "mail.emptyArchive", icon: <ArchiveIcon /> },
  { list: "spam", name: "mail.spam", empty: "mail.emptySpam", icon: <SpamIcon /> },
  { list: "trash", name: "mail.trash", empty: "mail.emptyTrashList", icon: <TrashIcon /> },
];

/** Lists whose counts are of what the reader wrote, not of what's
 * unread. */
const OWN_COUNTS: readonly string[] = ["drafts", "scheduled"];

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

/** The inbox's tabs' names, icons, and what an empty one says. */
const TAB_NAMES: Readonly<Record<Tab, MessageKey>> = {
  primary: "mail.tabPrimary",
  promotions: "mail.tabPromotions",
  social: "mail.tabSocial",
  updates: "mail.tabUpdates",
  forums: "mail.tabForums",
};
const TAB_ICONS: Readonly<Record<Tab, ComponentChildren>> = {
  primary: <InboxIcon />,
  promotions: <PromotionsIcon />,
  social: <SocialIcon />,
  updates: <UpdatesIcon />,
  forums: <ForumsIcon />,
};
const TAB_EMPTY: Readonly<Record<Exclude<Tab, "primary">, MessageKey>> = {
  promotions: "mail.emptyPromotions",
  social: "mail.emptySocial",
  updates: "mail.emptyUpdates",
  forums: "mail.emptyForums",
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
  | { kind: "empty"; list: "trash" | "spam" }
  | { kind: "keys" }
  | { kind: "snooze"; from: MailView; ids: readonly string[]; gone?: () => void };

/** Something to do with conversations, with its key if it has one. */
interface Action {
  label: string;
  icon: ComponentChildren;
  key?: MailKey;
  run: () => void;
}

/** How Gmail's keys are shown beside what a menu's items do. */
const KEY_NAMES: Partial<Record<MailKey, string>> = {
  archive: "E",
  snooze: "B",
  spam: "!",
  trash: "#",
  read: "Shift+I",
  unread: "Shift+U",
  star: "S",
  label: "L",
  move: "V",
};

/** Keys for places, and what they lead to. */
const GO: Partial<Record<MailKey, string>> = {
  "go:inbox": "/mail/",
  "go:starred": "/mail/starred",
  "go:sent": "/mail/sent",
  "go:drafts": "/mail/drafts",
  "go:all": searchPath({}),
};

export function Mail({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const path = usePath();
  const query = useQueryString();
  const asked = viewOf(path, query);
  useEffect(() => rememberAppPage("mail", path), [path]);
  const [mailboxes, setMailboxes] = useState<Mailboxes | null>(null);
  const shownTabs = mailboxes?.tabs.shown ?? [];
  /** The Inboxes of the reader's accounts elsewhere. */
  const theirs = accountInboxes(mailboxes?.mailboxes ?? []);
  const tabbed = asked && inTab(asked, shownTabs);
  const view =
    tabbed && tabbed.label && theirs.some((mailbox) => mailbox.id === tabbed.list) ? { ...tabbed, account: true } : tabbed;
  /** The Inbox waits for its tabs before it lists anything. */
  const waitsForTabs = view !== null && mailboxes === null && view.list === "inbox" && !view.label && !view.search;
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<HomeNotice | null>(null);
  // Loaded with the page, so a window opens with them.
  const writingSettings = useWriting();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null);
  /** The message being written, if one is. The key is the window's. */
  const [writing, setWriting] = useState<{ key: number; start: Start } | null>(null);
  const windows = useRef(0);
  /** The draft that's open in the window. */
  const writingDraft = useRef<string | null>(null);
  /** The conversations being dragged, and the list they're in. */
  const dragged = useRef<{ view: MailView; ids: string[] } | null>(null);
  const look = useLook();
  const wide = useWide();
  const tabsRef = useTabsFit();
  /** Each message on its own row, in lists but not in a search or a list
   * narrowed by its filters, as the server lists them. */
  const single = !!look?.single && view !== null && !view.search && !anyFind(view.find);
  /** Where an open conversation shows beside the list, on a wide screen. */
  const paned = look && look.pane !== "off" && wide ? look.pane : null;
  // The list waits for how it looks, so it doesn't load twice.
  const list = useList(waitsForTabs || look === null ? null : view, single);
  const [keys, setKeys] = useState(keysOn);
  /** What the keys do on the list, and in the conversation that's open. */
  const pageKeys = useRef<((key: MailKey) => boolean) | null>(null);
  const openKeys = useRef<((key: MailKey) => boolean) | null>(null);
  /** The row to go to once the list shows it, after a key took the one
   * before it away, or went back from its conversation. */
  const focusNext = useRef<string | null>(null);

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
  useLive("mail.addresses", () => void loadDirectory());
  useEffect(() => setSidebarOpen(false), [path, query]);

  const labels = labelTree(mailboxes?.mailboxes ?? []);
  const driveOn = modulesOn(session).includes("drive");
  const inbox = mailboxes?.mailboxes.find((mailbox) => mailbox.role === "inbox");

  const close = () => setOpen(null);
  const labelName = (id: string | undefined) => {
    const account = theirs.find((one) => one.id === id)?.account;
    if (account) return account;
    const label = labels.find((one) => one.id === id);
    return label ? shortName(label.name) : "";
  };

  /** What a list is called. */
  function nameOf(where: ListView): string {
    if (where.search) {
      if (where.find?.q) return t("search.titleFor", { words: where.find.q });
      return where.find && (anyFind(where.find) || where.find.in) ? t("search.results") : t("mail.allMail");
    }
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

  /** Makes a message that's waiting to be sent a draft again, and opens
   * it to go on writing. */
  function cancelWaiting(id: string) {
    cancelSend(id).then((draft) => {
      write({ kind: "draft", draft });
      setNotice({ text: t("mail.sendCanceled") });
    }, problem);
  }

  /** Cancels the soonest message waiting to be sent in a row of Scheduled.
   * A row of a whole conversation doesn't say which message that is. */
  function cancelRow(row: Conversation) {
    if (row.thread) {
      cancelWaiting(row.id);
      return;
    }
    loadConversation(row.id, "scheduled").then((open) => {
      const waiting = open.messages
        .filter((message) => message.send_at)
        .sort((a, b) => Date.parse(a.send_at!) - Date.parse(b.send_at!));
      if (waiting[0]) cancelWaiting(waiting[0].id);
      else setNotice({ text: t("mail.alreadySent") });
    }, problem);
  }

  function written(ending: Ending) {
    setWriting(null);
    writingDraft.current = null;
    const sentNotice = (conversation: string): HomeNotice => ({
      text: t("mail.messageSent"),
      link: { label: t("mail.viewMessage"), href: viewPath({ list: "sent", label: false }, conversation) },
    });
    if (ending.kind === "sent") {
      setNotice(sentNotice(ending.conversation));
    } else if (ending.kind === "sending") {
      // It can be undone until it goes.
      const sending: HomeNotice = {
        text: t("mail.sending"),
        lasting: true,
        undo: async () => cancelWaiting(ending.draft),
      };
      setNotice(sending);
      window.setTimeout(
        () => setNotice((now) => (now === sending ? sentNotice(ending.conversation) : now)),
        ending.seconds * 1000,
      );
    } else if (ending.kind === "scheduled") {
      setNotice({
        text: t("mail.scheduledFor", { date: sendDate(ending.at) }),
        undo: async () => cancelWaiting(ending.draft),
        link: { label: t("mail.viewScheduled"), href: viewPath({ list: "scheduled", label: false }) },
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

  /** Moves conversations to another tab, and offers the same for their
   * sender's mail from now on. */
  async function moveToTab(from: MailView, rows: readonly RowState[], tab: Tab) {
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) return;
    list.follow(from, ids, "tab", tab);
    const name = t(TAB_NAMES[tab]);
    try {
      const undo = await makeChange(from.list, list.chosen(ids), "tab", tab);
      const sender = rows.length === 1 ? senderOf({ people: rows[0]!.people ?? [] }) : null;
      setNotice({
        text: t("mail.movedToTab", { count: ids.length, tab: name }),
        undo: undo.was.length > 0 ? () => undoChange(undo).then(() => setNotice({ text: t("mail.undone") }), problem) : undefined,
        action: sender
          ? {
              label: t("mail.tabForSender"),
              run: () =>
                void setSenderTab(sender, tab).then(
                  () => setNotice({ text: t("mail.senderTabSet", { address: sender, tab: name }) }),
                  problem,
                ),
            }
          : undefined,
      });
    } catch (error) {
      problem(error);
      list.reload();
    }
  }

  /** The tabs conversations can move to: Primary and the ones shown. */
  function tabChoices(from: MailView, rows: readonly RowState[], gone?: () => void): MenuEntry[] {
    return ["primary" as const, ...shownTabs]
      .filter((tab) => tab !== from.tab)
      .map((tab) => ({
        label: t(TAB_NAMES[tab]),
        icon: TAB_ICONS[tab],
        onSelect: () => {
          void moveToTab(from, rows, tab);
          if (leavesList(from, "tab", tab)) gone?.();
        },
      }));
  }

  /** Makes a change to conversations, shows it at once, and says what it
   * did, with Undo. */
  async function change(from: MailView, ids: readonly string[], what: Change, label?: string) {
    if (ids.length === 0) return;
    list.follow(from, ids, what, label);
    try {
      const undo = await makeChange(from.list, list.chosen(ids), what, label);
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

  /** Opens a menu a key asked for. */
  function openMenuAt(under: Element, on: string, label: string, entries: MenuEntry[]) {
    setMenu({ label, entries, on, place: { under }, byKeyboard: true });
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
    rows: readonly RowState[],
    gone?: () => void,
  ): { main: Action[]; more: MenuEntry[]; removed: boolean } {
    const ids = rows.map((row) => row.id);
    const act = (what: Change) => () => {
      void change(from, ids, what);
      if (leavesList(from, what) || what === "unread") gone?.();
    };
    const removed = from.list === "trash" || from.list === "spam";
    const unread = rows.some((row) => row.unread);
    const starred = rows.every((row) => row.starred);
    const key = (name: MailKey) => (keys ? KEY_NAMES[name] : undefined);
    const main: Action[] = [];
    // The reader's own stay out of Inbox and Spam, and what's waiting to be
    // sent has nowhere else to go.
    const own = from.list === "drafts" || from.list === "scheduled";
    if (from.list === "trash") main.push({ label: t("mail.doRestore"), icon: <RestoreIcon />, run: act("restore") });
    else if (from.list === "spam") main.push({ label: t("mail.doNotSpam"), icon: <InboxIcon />, run: act("restore") });
    else if (from.list === "snoozed") {
      main.push(
        { label: t("mail.doUnsnooze"), icon: <InboxIcon />, run: act("inbox") },
        { label: t("mail.doArchive"), icon: <ArchiveIcon />, key: "archive", run: act("archive") },
      );
    } else if (from.list !== "scheduled" && rows.some((row) => row.inbox))
      main.push({ label: t("mail.doArchive"), icon: <ArchiveIcon />, key: "archive", run: act("archive") });
    else if (!own) main.push({ label: t("mail.doInbox"), icon: <InboxIcon />, run: act("inbox") });
    if (!removed && !own) main.push({ label: t("mail.doSpam"), icon: <SpamIcon />, key: "spam", run: act("spam") });
    main.push(
      removed
        ? {
            label: t("mail.doDelete"),
            icon: <TrashIcon />,
            key: "trash",
            run: () =>
              setOpen({
                kind: "delete",
                count: ids.length,
                run: async () => {
                  await makeChange(from.list, list.chosen(ids), "delete");
                  list.follow(from, ids, "delete");
                  gone?.();
                  setNotice({ text: t("mail.deleted", { count: ids.length }) });
                },
              }),
          }
        : { label: t("mail.doTrash"), icon: <TrashIcon />, key: "trash", run: act("trash") },
    );
    if (!removed && !own) {
      main.push({
        label: t("mail.doSnooze"),
        icon: <SnoozeIcon />,
        key: "snooze",
        run: () => setOpen({ kind: "snooze", from, ids, gone }),
      });
    }
    const more: MenuEntry[] = [
      {
        label: unread ? t("mail.doRead") : t("mail.doUnread"),
        shortcut: key(unread ? "read" : "unread"),
        onSelect: act(unread ? "read" : "unread"),
      },
      {
        label: starred ? t("mail.doUnstar") : t("mail.doStar"),
        shortcut: key("star"),
        onSelect: act(starred ? "unstar" : "star"),
      },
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
      if (shownTabs.length > 0 && rows.some((row) => row.inbox)) {
        more.push({ label: t("mail.doMoveTab"), submenu: tabChoices(from, rows, gone) });
      }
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

  function tabDropProps(
    from: MailView,
    tab: Tab,
  ): Pick<HTMLAttributes<HTMLAnchorElement>, "onDragOver" | "onDragLeave" | "onDrop"> {
    const id = `tab:${tab}`;
    const takesIt = () => {
      const held = dragged.current;
      return held !== null && held.view.list === "inbox" && held.view.tab !== tab;
    };
    return {
      onDragOver: (event: DragEvent) => {
        if (!takesIt()) return;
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
        const taken = takesIt();
        dragged.current = null;
        if (!held || !taken) return;
        const rows = (list.rows ?? []).filter((row) => held.ids.includes(row.id));
        void moveToTab(from, rows, tab);
      },
    };
  }

  let page: ComponentChildren;
  if (!view || (view.label && !view.account && mailboxes && !labels.some((label) => label.id === view.list))) {
    pageKeys.current = null;
    page = (
      <main class="page narrow">
        <PageTitle>{view ? t("mail.labels") : t("notFound.title")}</PageTitle>
        <p>{view ? t("mail.noLabel") : t("notFound.body")}</p>
      </main>
    );
  } else {
    const here = view;
    const name = nameOf(view);
    const narrowed = anyFind(view.find);
    const empty: MessageKey = narrowed
      ? "search.empty"
      : view.tab && view.tab !== "primary"
        ? TAB_EMPTY[view.tab]
        : (LISTS.find((one) => one.list === view.list)?.empty ??
          (view.search || view.account ? "mail.emptyInbox" : "mail.emptyLabel"));
    const removedList = !view.search && !narrowed && (view.list === "trash" || view.list === "spam");
    const { rows, selected } = list;
    const chosen = (rows ?? []).filter((row) => selected.has(row.id));
    const bar = actionsFor(view, chosen);
    const places: [string, string][] = [
      ...LISTS.map(({ list: one, name: key }): [string, string] => [one, t(key)]),
      ...labels.map((label): [string, string] => [label.id, label.name]),
      ...theirs.map((inbox): [string, string] => [inbox.id, inbox.account!]),
    ];
    pageKeys.current = (key) => {
      const all = rows ?? [];
      const focused = document.activeElement?.closest<HTMLElement>(".mail-row")?.dataset["row"];
      const at = all.findIndex((row) => row.id === focused);
      if (key === "older" || key === "newer") {
        const to = at < 0 ? all[0] : all[at + (key === "older" ? 1 : -1)];
        const link = to && rowLink(to.id);
        link?.focus();
        link?.scrollIntoView({ block: "nearest" });
        return true;
      }
      if (key === "all" || key === "none") {
        list.select(key === "all" ? all.map((row) => row.id) : []);
        return true;
      }
      const row = all[at];
      if (key === "open") {
        rowLink(row?.id ?? "")?.click();
        return row !== undefined;
      }
      if (key === "select") {
        if (row) list.toggle(row.id, false);
        return row !== undefined;
      }
      // What's selected, or else the row the keys are on.
      const on = chosen.length > 0 ? chosen : row ? [row] : [];
      if (on.length === 0) return false;
      const { main, more } = actionsFor(here, on);
      const left = new Set(on.map((one) => one.id));
      const next =
        row && (all.slice(at).find((one) => !left.has(one.id)) ?? all.slice(0, at).findLast((one) => !left.has(one.id)));
      const under =
        chosen.length > 0
          ? document.querySelector(".mail-page:not([hidden]) > .mail-tools [aria-haspopup]")
          : row && document.querySelector(`.mail-row[data-row="${CSS.escape(row.id)}"]`);
      const done = actWith(key, main, more, (label, entries) => {
        if (under) openMenuAt(under, chosen.length > 0 ? "bar" : row!.id, label, entries);
      });
      // If its row goes, the keys go on from the next one.
      if (done && (key === "archive" || key === "spam" || key === "trash") && leavesList(here, key)) {
        focusNext.current = next?.id ?? null;
      }
      return done;
    };
    page = (
      <>
        <main class="page mail-page" hidden={view.open !== null && !paned}>
          <div class="page-head">
            <PageTitle tab={view.open ? undefined : tabTitle(name, view, inbox)}>{name}</PageTitle>
            {removedList && rows && rows.length > 0 && (
              <button
                type="button"
                class="secondary"
                onClick={() => setOpen({ kind: "empty", list: here.list as "trash" | "spam" })}
              >
                {view.list === "trash" ? t("mail.emptyTrashButton") : t("mail.emptySpamButton")}
              </button>
            )}
          </div>
          {removedList && mailboxes && rows && rows.length > 0 && (
            <p class="hint">{t("mail.removedAfter", { count: mailboxes.trash_days })}</p>
          )}
          {(narrowed || view.search || (rows && rows.length > 0)) && (
            <SelectionBar
              count={chosen.length}
              all={chosen.length === rows?.length}
              some={chosen.length > 0}
              empty={!rows || rows.length === 0}
              filters={<FindBar view={view} places={places} />}
              onAll={() => list.select((rows ?? []).map((row) => row.id))}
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
          )}
          {here.tab && !narrowed && (
            <nav ref={tabsRef} class="mail-tabs" aria-label={t("mail.tabs")}>
              {(["primary", ...shownTabs] as Tab[]).map((tab) => {
                const unread = tab === "primary" ? 0 : (mailboxes?.tabs.unread[tab] ?? 0);
                return (
                  <a
                    key={tab}
                    class={dropOn === `tab:${tab}` ? "mail-tab drop-target" : "mail-tab"}
                    href={viewPath({ list: "inbox", label: false, tab })}
                    onClick={followLink}
                    aria-current={tab === here.tab ? "page" : undefined}
                    {...tabDropProps(here, tab)}
                  >
                    {TAB_ICONS[tab]}
                    <span>{t(TAB_NAMES[tab])}</span>
                    {unread > 0 && <span class="mail-tab-new">{t("mail.tabNew", { count: unread })}</span>}
                  </a>
                );
              })}
            </nav>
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
                  onSnooze: (row) => setOpen({ kind: "snooze", from: here, ids: [row.id] }),
                  onMenu: (event, row, fromButton) => {
                    // A row that's selected brings the others with it.
                    const on = selected.has(row.id) ? chosen : [row];
                    const { main, more } = actionsFor(here, on);
                    const entries: MenuEntry[] = [
                      // What's waiting can go back to being a draft, one at a time.
                      ...(here.list === "scheduled" && on.length === 1
                        ? [{ label: t("mail.cancelSend"), onSelect: () => cancelRow(row) }, SEPARATOR]
                        : []),
                      ...main.map((action) => ({
                        label: action.label,
                        icon: action.icon,
                        shortcut: keys && action.key ? KEY_NAMES[action.key] : undefined,
                        onSelect: action.run,
                      })),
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
        {paned && !view.open && (
          <div class="mail-pane-empty">
            <p class="hint">{t("mail.paneEmpty")}</p>
          </div>
        )}
        {view.open && (
          <ConversationPage
            key={`${listKey(view)} ${view.open} ${list.single}`}
            view={view}
            single={list.single}
            paned={paned !== null}
            found={rows?.find((row) => row.id === view.open)?.found?.message}
            keys={openKeys}
            onMenuAt={openMenuAt}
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
            onCancelSend={cancelWaiting}
            driveOn={driveOn}
          />
        )}
      </>
    );
  }

  // Gmail's keys.

  const readKey = useRef(keyReader());
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKey.current = (event) => {
    const target = event.target;
    if (event.defaultPrevented || typing(target) || document.querySelector("dialog[open]")) return;
    if (target instanceof Element && target.closest("[role=menu], .mail-compose, select")) return;
    const key = readKey.current(event, keys);
    if (key && doKey(key)) event.preventDefault();
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => onKey.current(event);
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, []);

  function doKey(key: MailKey): boolean {
    const place = GO[key];
    if (place) {
      navigate(place);
      return true;
    }
    switch (key) {
      case "help":
        setOpen({ kind: "keys" });
        return true;
      case "compose":
        write({ kind: "new" });
        return true;
      case "search":
        document.querySelector<HTMLInputElement>(".top-bar .search input")?.select();
        return true;
      case "undo": {
        const undo = notice?.undo;
        if (!undo) return false;
        setNotice(null);
        void undo();
        return true;
      }
    }
    if (view?.open) {
      if (key === "older" || key === "newer") return step(key === "older" ? 1 : -1);
      return openKeys.current?.(key) ?? false;
    }
    return pageKeys.current?.(key) ?? false;
  }

  /** Opens the conversation after the one that's open, or before it. */
  function step(by: number): boolean {
    const all = list.rows ?? [];
    const at = all.findIndex((row) => row.id === view?.open);
    // Reading it may have taken it out of the list, such as of what's
    // unread. Then the next one has its place.
    const was = lastOpen.current?.id === view?.open ? lastOpen.current : null;
    const next = at >= 0 ? all[at + by] : was ? all[by > 0 ? was.at : was.at - 1] : undefined;
    if (!view || !next || next.draft_id) return false;
    // In its place, so going back still goes to the list.
    navigate(viewPath(view, next.id), { replace: true });
    return true;
  }

  function rowLink(id: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`.mail-row[data-row="${CSS.escape(id)}"] .mail-open-row`);
  }

  // Back from a conversation, its row has the focus again, or the one that
  // took its place.
  const lastOpen = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (view?.open) {
      const at = list.rows?.findIndex((row) => row.id === view.open) ?? -1;
      if (at >= 0) lastOpen.current = { id: view.open, at };
      return;
    }
    const last = lastOpen.current;
    lastOpen.current = null;
    if (!last || !list.rows || (document.activeElement !== document.body && document.activeElement !== null)) return;
    (rowLink(last.id) ?? rowLink(list.rows[Math.min(last.at, list.rows.length - 1)]?.id ?? ""))?.focus({ preventScroll: true });
  }, [view?.open, list.rows]);
  useEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    rowLink(id)?.focus();
  }, [list.rows]);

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
  } else if (open?.kind === "snooze") {
    const { from, ids, gone } = open;
    dialog = (
      <ScheduleDialog
        title={t("mail.snoozeUntil")}
        confirm={t("mail.doSnooze")}
        offers={snoozeChoices}
        onSchedule={async (at) => {
          const until = at.toISOString();
          // Snoozing is for whole conversations.
          const undo = await makeChange(from.list, { conversations: list.threads(ids) }, "snooze", until);
          close();
          list.follow(from, ids, "snooze", until);
          if (leavesList(from, "snooze")) gone?.();
          setNotice({
            text: t("mail.snoozedFor", { count: ids.length, date: sendDate(at) }),
            undo:
              undo.was.length > 0 ? () => undoChange(undo).then(() => setNotice({ text: t("mail.undone") }), problem) : undefined,
          });
        }}
        onClose={close}
      />
    );
  } else if (open?.kind === "keys") {
    dialog = (
      <ShortcutsDialog groups={keyGroups()} onClose={close}>
        <label class="choice">
          <input
            type="checkbox"
            checked={keys}
            onChange={(event) => {
              setKeysOn(event.currentTarget.checked);
              setKeys(event.currentTarget.checked);
            }}
          />
          <span class="choice-text">
            <strong>{t("mail.keysUse")}</strong>
            <span class="hint">{t("mail.keysUseHint")}</span>
          </span>
        </label>
      </ShortcutsDialog>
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
    const depth = mailbox && where.label && !mailbox.account ? depthOf(mailbox.name) : 0;
    return (
      <li key={where.list}>
        <div
          {...dropProps(where, menu?.on === where.list)}
          onContextMenu={
            where.label && mailbox && !mailbox.account
              ? (event) =>
                  openMenu(event, event.currentTarget, mailbox.id, t("mail.actionsFor", { subject: name }), labelMenu(mailbox))
              : undefined
          }
        >
          <a
            class={count > 0 && !OWN_COUNTS.includes(where.list) ? "place mail-place unread" : "place mail-place"}
            href={viewPath(where)}
            onClick={followLink}
            aria-current={view && !view.search && view.list === where.list ? "page" : undefined}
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
                  {where.list === "drafts"
                    ? t("mail.draftCount", { count })
                    : where.list === "scheduled"
                      ? t("mail.scheduledCount", { count })
                      : t("mail.unreadCount", { count })}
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
        settings="/settings/inbox"
        menuOpen={sidebarOpen}
        onMenu={() => setSidebarOpen(!sidebarOpen)}
      >
        <PlaceSearch searched={view?.search ? view.find.q : ""} label={t("mail.searchLabel")} base="/mail" />
      </TopBar>
      <nav id="sidebar" class="sidebar" aria-label={t("mail.places")}>
        <button type="button" class="new-button" onClick={() => write({ kind: "new" })}>
          <EditIcon />
          {t("mail.newMessage")}
        </button>
        <ul class="places">
          {LISTS.flatMap(({ list: which, name, icon }) => [
            // Scheduled shows while something waits.
            ...(which === "scheduled" && !mailboxes?.scheduled && view?.list !== "scheduled"
              ? []
              : [
                  place(
                    { list: which, label: false },
                    t(name),
                    icon,
                    // An unread count on what the reader wrote, or deleted,
                    // says nothing they need.
                    which === "scheduled"
                      ? { id: which, role: null, name: which, count: mailboxes?.scheduled ?? 0 }
                      : which === "inbox" || which === "drafts" || which === "spam"
                        ? mailboxes?.mailboxes.find((mailbox) => mailbox.role === which)
                        : undefined,
                  ),
                ]),
            // Each account elsewhere has its own Inbox, under the reader's.
            ...(which === "inbox" ? theirs.map((inbox) => place(listOf(inbox), inbox.account!, <InboxIcon />, inbox)) : []),
          ])}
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
        <SidebarToggle />
      </nav>
      <div class="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <Scroller
        at={view ? `${listKey(view)} ${view.open ?? ""}` : ""}
        list={view?.open === null ? listKey(view) : null}
        split={view ? paned : null}
      >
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
          accounts={theirs.map((inbox) => inbox.account!)}
          signAnswers={writingSettings?.sign_answers ?? true}
          full={look?.writing === "full"}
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

/** Does what one of Mail's keys asks with conversations, if it's among
 * what can be done. `open` shows the choices of one that has some. */
function actWith(
  key: MailKey,
  main: readonly Action[],
  more: readonly MenuEntry[],
  open: (label: string, entries: MenuEntry[]) => void,
): boolean {
  const action = main.find((one) => one.key === key);
  if (action) {
    action.run();
    return true;
  }
  const labels: Partial<Record<MailKey, string[]>> = {
    star: [t("mail.doStar"), t("mail.doUnstar")],
    read: [t("mail.doRead")],
    unread: [t("mail.doUnread")],
    label: [t("mail.doLabel")],
    move: [t("mail.doMove")],
  };
  for (const entry of more) {
    if (entry === SEPARATOR || !labels[key]?.includes(entry.label)) continue;
    if (entry.submenu) open(entry.label, [...entry.submenu]);
    else entry.onSelect?.();
    return true;
  }
  return false;
}

/** Inbox's tab says how much is unread, as Gmail's does. */
function tabTitle(name: string, view: MailView, inbox: Mailbox | undefined): string {
  return !view.search && view.list === "inbox" && inbox && inbox.count > 0 ? `(${inbox.count}) ${name}` : name;
}

/** The panel the page scrolls in. A conversation starts at its top, and
 * going back to the list it's in finds the place it was opened from. */
function Scroller({
  at,
  list,
  split,
  children,
}: {
  at: string;
  list: string | null;
  /** Where the reading pane is, which scrolls apart from the list. */
  split: "right" | "below" | null;
  children: ComponentChildren;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const last = useRef<{ list: string; top: number }>({ list: "", top: 0 });
  useLayoutEffect(() => {
    panel.current!.scrollTop = list !== null && last.current.list === list ? last.current.top : 0;
    if (list !== null && last.current.list !== list) last.current = { list, top: 0 };
  }, [at]);
  return (
    <div
      ref={panel}
      class={split ? `frame-main mail-split ${split}` : "frame-main"}
      onScroll={(event) => {
        if (list !== null) last.current = { list, top: event.currentTarget.scrollTop };
      }}
    >
      {children}
    </div>
  );
}

/** Draws the Inbox's tabs as on a phone, with only the open one named,
 * wherever their names don't fit, such as beside the reading pane. Gives the
 * ref for the tabs' strip. */
function useTabsFit() {
  const strip = useRef<HTMLElement | null>(null);
  /** What the tabs were last measured with: their text and room. */
  const measured = useRef("");
  const [fit] = useState(() => (again = false) => {
    const tabs = strip.current;
    if (!tabs) return;
    const now = `${tabs.clientWidth} ${tabs.textContent}`;
    if (!again && now === measured.current) return;
    measured.current = now;
    // Measured with every name shown, so being drawn as on a phone can't
    // make them fit again.
    tabs.classList.remove("compact");
    tabs.classList.toggle("compact", tabs.scrollWidth > tabs.clientWidth + 0.5);
  });
  const [watcher] = useState(() => new ResizeObserver(() => fit()));
  // New mail or another tab open changes what they need.
  useLayoutEffect(() => fit());
  useEffect(() => () => watcher.disconnect(), []);
  // Fonts that arrive late change it too.
  useEffect(() => {
    void document.fonts.ready.then(() => fit(true));
  }, []);
  const [ref] = useState(() => (element: HTMLElement | null) => {
    if (element === strip.current) return;
    if (strip.current) watcher.unobserve(strip.current);
    strip.current = element;
    measured.current = "";
    if (element) {
      watcher.observe(element);
      fit();
    }
  });
  return ref;
}

/** The rows of the list at `view`, as far as they've loaded, and which are
 * selected. They stay while a conversation in the list is open. */
function useList(view: MailView | null, single: boolean) {
  const name = view && `${listKey(view)} ${single}`;
  const [rows, setRows] = useState<Conversation[] | null>(null);
  /** Whether each row is a message on its own, as the server says. */
  const [byMessage, setByMessage] = useState(false);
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
  async function load(from: MailView) {
    const mine = (turn.current += 1);
    const wanted = state.current.rows?.length ?? 0;
    try {
      let found: Conversation[] = [];
      let after: string | null = null;
      do {
        const page = await loadConversations(from.list, from.find, after, from.tab ?? null, single);
        if (turn.current !== mine) return;
        found = [...found, ...page.conversations];
        after = page.next;
        setByMessage(page.single);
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
    if (view) void load(view);
    return () => {
      turn.current += 1;
    };
  }, [name]);
  const reload = () => {
    if (view) void load(view);
  };
  useLive("mail", reload);
  // A message's words can be found a moment after it arrives.
  useLive("mail.search", () => view?.search && reload());

  return {
    rows,
    selected,
    error,
    single: byMessage,
    /** What a change to rows chooses: their messages, or conversations. */
    chosen(ids: readonly string[]): { conversations: readonly string[] } | { messages: readonly string[] } {
      return byMessage ? { messages: ids } : { conversations: ids };
    },
    /** The conversations rows are in. */
    threads(ids: readonly string[]): string[] {
      if (!byMessage) return [...ids];
      const all = state.current.rows ?? [];
      return [...new Set(ids.map((id) => all.find((row) => row.id === id)?.thread ?? id))];
    },
    more: next !== null,
    reload,
    async loadMore() {
      const { rows: now, next: after } = state.current;
      if (!view || !after || !now) return;
      const mine = (turn.current += 1);
      try {
        const page = await loadConversations(view.list, view.find, after, view.tab ?? null, single);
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
      if (listKey(from) !== name) return;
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

type RowState = Pick<Conversation, "id" | "labels" | "unread" | "starred" | "inbox"> & Partial<Pick<Conversation, "people">>;

function ConversationPage({
  view,
  single,
  paned,
  found,
  keys,
  onMenuAt,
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
  onCancelSend,
  driveOn,
}: {
  view: MailView;
  /** Whether `id` is a message's, which opens on its own. */
  single: boolean;
  /** Whether it shows beside the list. */
  paned: boolean;
  /** The message a search found in it. */
  found: string | undefined;
  /** Where it says what Mail's keys do here. */
  keys: { current: ((key: MailKey) => boolean) | null };
  onMenuAt: (under: Element, on: string, label: string, entries: MenuEntry[]) => void;
  id: string;
  /** The list's name, which the back button says. */
  place: string;
  labels: readonly Mailbox[];
  menuOn: string | null;
  actionsFor: (row: RowState, gone: () => void) => { main: Action[]; more: MenuEntry[]; removed: boolean };
  onMenu: (event: TargetedMouseEvent<HTMLButtonElement>, on: string, label: string, entries: MenuEntry[]) => void;
  onMessageMenu: (event: MouseEvent, message: Message, entries: MenuEntry[]) => void;
  onRead: (id: string) => void;
  onNotice: (notice: HomeNotice) => void;
  onAskDelete: (run: () => Promise<unknown>) => void;
  onWrite: (start: Start) => void;
  onDraft: (id: string) => void;
  onCancelSend: (id: string) => void;
  driveOn: boolean;
}) {
  const [conversation, setConversation] = useState<OpenConversation | null>(null);
  const directory = useDirectory();
  const [error, setError] = useState("");
  const read = useRef(false);
  const back = () => navigate(viewPath(view));
  const [left, setLeft] = useState(false);
  const leave = () => {
    setLeft(true);
    back();
  };

  /** Whether it's opened as one message: a link to a whole conversation,
   * such as the bell's, opens it whole. */
  const asOne = useRef(single);
  function load() {
    loadConversation(id, view.list, asOne.current).then(
      (found) => {
        setConversation(found);
        setError("");
        // Opening it reads it, once: marking it unread after that keeps it
        // unread.
        if (!read.current && found.messages.some((message) => message.unread)) {
          makeChange(view.list, asOne.current ? { messages: [id] } : { conversations: [id] }, "read").then(
            () => onRead(id),
            () => undefined,
          );
        }
        read.current = true;
      },
      (problem) => {
        // Its last message left the list, such as from another tab.
        if (problem instanceof ApiError && problem.status === 404 && asOne.current && !conversation) {
          asOne.current = false;
          load();
        } else if (problem instanceof ApiError && problem.status === 404 && conversation) back();
        else setError(problemText(problem));
      },
    );
  }
  useEffect(load, []);
  useLive("mail", () => {
    if (!left) load();
  });
  useTabTitle(`${conversation?.subject || t("mail.noSubject")} - ${place}`);
  // Beside the list, the page's main part is the list.
  const Root = paned ? "section" : "main";

  const row: RowState = {
    id,
    labels: conversation?.labels ?? [],
    // It's been read by now, so the menu offers to mark it as unread.
    unread: false,
    starred: conversation?.messages.some((message) => message.starred) ?? false,
    inbox: conversation?.inbox ?? false,
    people: conversation?.messages.map((message) => ({
      name: message.from?.name ?? "",
      address: message.from?.address ?? "",
      me: message.me,
      unread: message.unread,
    })),
  };
  const { main, more, removed } = actionsFor(row, leave);

  keys.current = (key) => {
    if (key === "back") {
      back();
      return true;
    }
    if (!conversation) return false;
    const articles = [...document.querySelectorAll<HTMLElement>(".mail-open .mail-message")];
    const at = articles.findIndex((article) => article.contains(document.activeElement));
    if (key === "next" || key === "previous") {
      // From nowhere, the newest is where reading starts.
      const to = at < 0 ? articles.length - 1 : at + (key === "next" ? 1 : -1);
      const fold = articles[to]?.querySelector<HTMLElement>(".mail-fold");
      fold?.focus();
      fold?.scrollIntoView({ block: "nearest" });
      return true;
    }
    if (key === "open") {
      articles[at]?.querySelector<HTMLElement>(".mail-fold")?.click();
      return at >= 0;
    }
    if (key === "reply" || key === "replyAll" || key === "forward") {
      const written = conversation.messages.filter((message) => !message.draft);
      const message = written.find((one) => one.id === articles[at]?.dataset["message"]) ?? written.at(-1);
      if (removed || !message || message.reading !== "done") return false;
      const how = key === "replyAll" && !hasOthers(message, directory) ? "reply" : key;
      onWrite({ kind: "answer", how, message, subject: conversation.subject });
      return true;
    }
    return actWith(key, main, more, (label, entries) => {
      const button = document.querySelector(".mail-open > .mail-tools [aria-haspopup]");
      if (button) onMenuAt(button, "open", label, entries);
    });
  };
  useEffect(
    () => () => {
      keys.current = null;
    },
    [],
  );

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
    <Root class="page mail-page mail-open" aria-label={paned ? t("mail.readingPane") : undefined}>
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
          found={found}
          labels={labels}
          actions={{
            menuOn,
            onAnswer: removed
              ? undefined
              : (message, how) => onWrite({ kind: "answer", how, message, subject: conversation.subject }),
            onDraft: (message) => onDraft(message.id),
            onCancelSend: (message) => onCancelSend(message.id),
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
    </Root>
  );
}
