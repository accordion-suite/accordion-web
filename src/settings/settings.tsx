// Settings: its frame and the section for the address. The app loads this
// module only when Settings opens, so Drive's first load stays small.

import "./messages.ts";

import type { Session } from "../api.ts";
import { t } from "../i18n.ts";
import { AccountPage } from "./account-page.tsx";
import { ActivityPage } from "./activity-page.tsx";
import { AdminLogPage } from "./admin-log-page.tsx";
import { AppearancePage } from "./appearance-page.tsx";
import { BackupsPage } from "./backups-page.tsx";
import { DevicesPage } from "./devices-page.tsx";
import { DrivePage } from "./drive-page.tsx";
import { GeneralPage } from "./general-page.tsx";
import { HealthPage } from "./health-page.tsx";
import { ImportPage } from "./import-page.tsx";
import { MailFilterPage } from "./mail-filter-page.tsx";
import { MailAccountsPage } from "./mail-accounts-page.tsx";
import { MailAddressesPage } from "./mail-addresses-page.tsx";
import { MailLayoutPage } from "./mail-layout-page.tsx";
import { MailRulesPage } from "./mail-rules-page.tsx";
import { MailTabsPage } from "./mail-tabs-page.tsx";
import { MailAppsPage } from "./mail-apps-page.tsx";
import { MailWritingPage } from "./mail-writing-page.tsx";
import { MailPage } from "./mail-page.tsx";
import { ModulesPage } from "./modules-page.tsx";
import { SECTIONS, SettingsLayout, SettingsPage } from "./layout.tsx";
import { NetworkPage } from "./network-page.tsx";
import { DocsPage } from "./docs-page.tsx";
import { NotesPage } from "./notes-page.tsx";
import { TranscriptsPage } from "./transcripts-page.tsx";
import { PeoplePage } from "./people-page.tsx";
import { RemotePage } from "./remote-page.tsx";
import { OcrPage } from "./ocr-page.tsx";
import { FontsPage } from "./fonts-page.tsx";
import { PreviewsPage } from "./previews-page.tsx";
import { RetentionPage } from "./retention-page.tsx";
import { UpdatesPage } from "./updates-page.tsx";

export function Settings({
  path,
  session,
  onSessionChanged,
  onSignOut,
}: {
  path: string;
  session: Session;
  /** Loads the session again, such as after the reader renames themselves. */
  onSessionChanged: () => Promise<void>;
  onSignOut: () => void;
}) {
  return (
    <SettingsLayout session={session} onSignOut={onSignOut}>
      {sectionPage(path, session, onSessionChanged) ?? (
        <SettingsPage title={t("notFound.title")}>
          <p>{t("notFound.body")}</p>
        </SettingsPage>
      )}
    </SettingsLayout>
  );
}

/** The section for `path`, or null if there isn't one. */
function sectionPage(path: string, session: Session, onSessionChanged: () => Promise<void>) {
  const id = /^\/settings\/([a-z]+)\/?$/.exec(path)?.[1];
  const section = SECTIONS.find((each) => each.id === id);
  if (!section) return null;
  if (section.group === "server" && !session.admin_pages) {
    return (
      <SettingsPage key={id} title={t(section.label)}>
        <p>{t(session.user.role === "owner" || session.user.role === "admin" ? "settings.notHere" : "settings.adminsOnly")}</p>
      </SettingsPage>
    );
  }
  switch (id) {
    case "account":
      return <AccountPage key={id} session={session} onChanged={onSessionChanged} />;
    case "appearance":
      return <AppearancePage key={id} />;
    case "drive":
      return <DrivePage key={id} />;
    case "notes":
      return <NotesPage key={id} />;
    case "transcripts":
      return <TranscriptsPage key={id} />;
    case "docs":
      return <DocsPage key={id} />;
    case "devices":
      return (
        <DevicesPage
          key={id}
          username={session.user.username}
          admin={(session.user.role === "owner" || session.user.role === "admin") && session.admin_pages}
        />
      );
    case "import":
      return <ImportPage key={id} />;
    case "activity":
      return <ActivityPage key={id} me={session.user.id} />;
    case "log":
      return <AdminLogPage key={id} me={session.user.id} />;
    case "general":
      return <GeneralPage key={id} session={session} onChanged={onSessionChanged} />;
    case "people":
      return <PeoplePage key={id} />;
    case "health":
      return <HealthPage key={id} />;
    case "backups":
      return <BackupsPage key={id} />;
    case "updates":
      return <UpdatesPage key={id} />;
    case "network":
      return <NetworkPage key={id} />;
    case "remote":
      return <RemotePage key={id} />;
    case "retention":
      return <RetentionPage key={id} />;
    case "previews":
      return <PreviewsPage key={id} />;
    case "ocr":
      return <OcrPage key={id} />;
    case "fonts":
      return <FontsPage key={id} />;
    case "mail":
      return <MailPage key={id} me={session.user.id} />;
    case "inbox":
      return <MailTabsPage key={id} />;
    case "layout":
      return <MailLayoutPage key={id} />;
    case "writing":
      return <MailWritingPage key={id} />;
    case "rules":
      return <MailRulesPage key={id} />;
    case "addresses":
      return <MailAddressesPage key={id} />;
    case "accounts":
      return <MailAccountsPage key={id} />;
    case "apps":
      return <MailAppsPage key={id} />;
    case "spam":
      return <MailFilterPage key={id} />;
    case "modules":
      return <ModulesPage key={id} />;
  }
  return null;
}
