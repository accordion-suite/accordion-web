// Settings' frame: the top bar, and a sidebar with each section, in groups
// as Proton's settings are: the reader's own, one for each app with
// settings, and the server's. Each app's gear opens its group. The server's
// sections are for admins, and only where the server lets them in, usually
// on the home network.

import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { modulesOn, type Session } from "../api.ts";
import { DriveIcon, TrashIcon } from "../drive/icons.tsx";
import { t, type MessageKey } from "../i18n.ts";
import { DocIcon } from "../docs/icons.tsx";
import {
  AccountsIcon,
  AddressesIcon,
  DraftsIcon,
  InboxIcon,
  LayoutIcon,
  MailIcon,
  RulesIcon,
  SpamIcon,
} from "../mail/icons.tsx";
import { MicIcon, NoteIcon } from "../notes/icons.tsx";
import { type App, lastAppPage } from "../shell/last-app.ts";
import { PageTitle } from "../shell/page.tsx";
import { followLink, usePath } from "../shell/router.ts";
import { AppsIcon } from "../shell/apps.tsx";
import { TopBar } from "../shell/top-bar.tsx";
import {
  ActivityIcon,
  BackIcon,
  BackupIcon,
  DevicesIcon,
  HealthIcon,
  ImportIcon,
  LogIcon,
  NetworkIcon,
  PaletteIcon,
  PeopleIcon,
  PersonIcon,
  FontsIcon,
  OcrIcon,
  PreviewsIcon,
  RemoteIcon,
  ServerIcon,
  UpdatesIcon,
} from "./icons.tsx";

export interface Section {
  /** The last part of its address, such as "people" for /settings/people. */
  id: string;
  label: MessageKey;
  icon: FunctionComponent;
  group: Group;
  /** The app it needs to be on, such as Notes for the server's
   * transcripts. */
  module?: string;
}

/** The reader's own settings, an app's, or the server's, which are for
 * admins. */
type Group = "you" | "drive" | "notes" | "docs" | "mail" | "server";

/** The back link's words for each app. */
const BACK_TO: Record<App, MessageKey> = {
  drive: "settings.backToDrive",
  notes: "settings.backToNotes",
  docs: "settings.backToDocs",
  mail: "settings.backToMail",
};

/** Where the back link goes for someone who came straight to Settings: the
 * first of these apps that's on. */
const APP_STARTS: readonly { app: App; href: string }[] = [
  { app: "drive", href: "/drive/start" },
  { app: "docs", href: "/docs/" },
  { app: "notes", href: "/notes/" },
  { app: "mail", href: "/mail/" },
];

const GROUPS: readonly [Group, MessageKey][] = [
  ["you", "settings.you"],
  ["drive", "settings.driveGroup"],
  ["notes", "settings.notesGroup"],
  ["docs", "settings.docsGroup"],
  ["mail", "settings.mailGroup"],
  ["server", "settings.server"],
];

export const SECTIONS: readonly Section[] = [
  { id: "account", label: "settings.account", icon: PersonIcon, group: "you" },
  { id: "appearance", label: "settings.appearance", icon: PaletteIcon, group: "you" },
  { id: "devices", label: "settings.devices", icon: DevicesIcon, group: "you" },
  { id: "activity", label: "settings.activity", icon: ActivityIcon, group: "you" },
  { id: "import", label: "settings.import", icon: ImportIcon, group: "you" },
  { id: "drive", label: "settings.driveGeneral", icon: DriveIcon, group: "drive" },
  { id: "notes", label: "settings.notesGeneral", icon: NoteIcon, group: "notes" },
  { id: "docs", label: "settings.docsGeneral", icon: DocIcon, group: "docs" },
  { id: "inbox", label: "settings.mailTabs", icon: InboxIcon, group: "mail" },
  { id: "layout", label: "settings.mailLayout", icon: LayoutIcon, group: "mail" },
  { id: "writing", label: "settings.mailWriting", icon: DraftsIcon, group: "mail" },
  { id: "rules", label: "settings.mailRules", icon: RulesIcon, group: "mail" },
  { id: "addresses", label: "settings.mailAddresses", icon: AddressesIcon, group: "mail" },
  { id: "accounts", label: "settings.mailAccounts", icon: AccountsIcon, group: "mail" },
  { id: "spam", label: "settings.mailFilter", icon: SpamIcon, group: "mail" },
  { id: "general", label: "settings.serverGeneral", icon: ServerIcon, group: "server" },
  { id: "people", label: "settings.people", icon: PeopleIcon, group: "server" },
  { id: "modules", label: "settings.modules", icon: AppsIcon, group: "server" },
  { id: "health", label: "settings.health", icon: HealthIcon, group: "server" },
  { id: "backups", label: "settings.backups", icon: BackupIcon, group: "server" },
  { id: "updates", label: "settings.updates", icon: UpdatesIcon, group: "server" },
  { id: "network", label: "settings.network", icon: NetworkIcon, group: "server" },
  { id: "remote", label: "settings.remote", icon: RemoteIcon, group: "server" },
  { id: "retention", label: "settings.retention", icon: TrashIcon, group: "server" },
  { id: "previews", label: "settings.previews", icon: PreviewsIcon, group: "server" },
  { id: "ocr", label: "settings.ocr", icon: OcrIcon, group: "server", module: "drive" },
  { id: "transcripts", label: "settings.notesTranscripts", icon: MicIcon, group: "server", module: "notes" },
  { id: "fonts", label: "settings.fonts", icon: FontsIcon, group: "server", module: "docs" },
  { id: "mail", label: "settings.mail", icon: MailIcon, group: "server", module: "mail" },
  { id: "log", label: "settings.adminLog", icon: LogIcon, group: "server" },
];

export function SettingsLayout({
  session,
  onSignOut,
  children,
}: {
  session: Session;
  onSignOut: () => void;
  children: ComponentChildren;
}) {
  const path = usePath();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // A page on a phone starts with the sidebar out of the way.
  useEffect(() => setSidebarOpen(false), [path]);

  const modules = modulesOn(session);
  // An app's group shows while the app is on. The server's are for admins.
  const shown = (group: Group) =>
    group === "server" ? session.admin_pages : group === "you" || modules.includes(group);
  const back = lastAppPage() ?? APP_STARTS.find((start) => modules.includes(start.app)) ?? APP_STARTS[0]!;

  return (
    <div class={sidebarOpen ? "frame settings-frame sidebar-open" : "frame settings-frame"}>
      <TopBar
        session={session}
        onSignOut={onSignOut}
        module={t("settings.title")}
        home="/settings/"
        menuOpen={sidebarOpen}
        onMenu={() => setSidebarOpen(!sidebarOpen)}
      />
      <nav id="sidebar" class="sidebar" aria-label={t("settings.sections")}>
        {/* Back to the app page the reader left, or the first app that's
            on if they came straight to Settings. */}
        <a class="place back" href={back.href} onClick={followLink}>
          <BackIcon />
          {t(BACK_TO[back.app])}
        </a>
        {GROUPS.filter(([group]) => shown(group)).map(([group, title]) => (
          <GroupLinks
            key={group}
            title={t(title)}
            sections={SECTIONS.filter(
              (section) => section.group === group && (!section.module || modules.includes(section.module)),
            )}
            path={path}
          />
        ))}
      </nav>
      {/* Closes the sidebar on a phone when the reader taps beside it. */}
      <div class="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <div class="frame-main">{children}</div>
    </div>
  );
}

function GroupLinks({ title, sections, path }: { title: string; sections: readonly Section[]; path: string }) {
  return (
    <>
      <h2 class="places-title">{title}</h2>
      <ul class="places">
        {sections.map(({ id, label, icon: SectionIcon }) => {
          const href = `/settings/${id}`;
          return (
            <li key={id}>
              <div class="place-row">
                <a class="place" href={href} onClick={followLink} aria-current={path === href ? "page" : undefined}>
                  <SectionIcon />
                  {t(label)}
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A section's page: its title, then its content. */
export function SettingsPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <main class="page settings-page">
      <div class="page-head">
        <PageTitle tab={t("settings.tabTitle", { page: title })}>{title}</PageTitle>
      </div>
      {intro && <p class="settings-intro">{intro}</p>}
      {children}
    </main>
  );
}
