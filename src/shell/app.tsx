// The app's shell: sign-in, and the page for the address, in its module's
// frame, or in Settings'.

import { useEffect, useState } from "preact/hooks";

import { ApiError, api, modulesOn, type Session } from "../api.ts";
import { FolderPage } from "../drive/folder-page.tsx";
import { HomePage } from "../drive/home-page.tsx";
import { driveSettings, forgetDriveSettings, startPath } from "../drive/preferences.ts";
import { uploads } from "../drive/http-transport.ts";
import { CloseIcon } from "../drive/icons.tsx";
import { DriveLayout, forgetSidebar } from "../drive/layout.tsx";
import { forgetNotesSettings } from "../notes/preferences.ts";
import { forgetAppPage } from "./last-app.ts";
import { SearchPage } from "../drive/search-page.tsx";
import { SharedByMePage } from "../drive/shared-by-me-page.tsx";
import { SharedPage } from "../drive/shared-page.tsx";
import { StarredPage } from "../drive/starred-page.tsx";
import { StoragePage } from "../drive/storage-page.tsx";
import { forgetFolders } from "../drive/store.ts";
import { ItemLinkPage } from "../drive/transfers.tsx";
import { TrashPage } from "../drive/trash-page.tsx";
import { loadTypes } from "../drive/types.ts";
import { UploadPanel } from "../drive/upload-panel.tsx";
import { t } from "../i18n.ts";
import { type AccountAppearance, followAccount } from "./appearance.ts";
import { startLive, useLive } from "./live.ts";
import { loadPictures } from "./pictures.ts";
import { PageTitle } from "./page.tsx";
import { followLink, navigate, usePath } from "./router.ts";
import { OAuthDone, OAuthPage } from "./oauth-page.tsx";
import { SignIn } from "./sign-in.tsx";
import { TopBar } from "./top-bar.tsx";
import { checkForUpdate, useUpdateReady } from "./update.ts";
import { onShowWelcome } from "./welcome-open.ts";

export function App() {
  return (
    <>
      <Shell />
      <UpdateNotice />
    </>
  );
}

/** Sign-in, or the signed-in app. */
function Shell() {
  // Undefined while the app finds out whether someone is signed in.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [error, setError] = useState("");
  // The list of file types, which icons need before Drive shows anything.
  // It loads once a session starts, and a failure leaves generic icons.
  const [typesLoaded, setTypesLoaded] = useState(false);

  useEffect(() => {
    if (session) void loadTypes().then(() => setTypesLoaded(true));
    // The account's style and color, which may have changed on another
    // device since this browser last drew them.
    if (session) followAccount(session.appearance);
  }, [session]);

  useEffect(() => {
    api<Session>("GET", "/api/session")
      .then(setSession)
      .catch((problem: ApiError) => {
        if (problem.status === 401) {
          setSession(null);
        } else {
          setError(problem.message);
        }
      });
  }, []);

  if (error) {
    return (
      <main class="narrow">
        <p class="error" role="alert">
          {error}
        </p>
      </main>
    );
  }
  if (session === undefined) {
    return <p class="loading">{t("shell.loading")}</p>;
  }
  if (session === null) {
    return (
      <SignIn
        onSignedIn={(next) => {
          // Signing out doesn't reload the page, so what Drive remembers
          // still belongs to whoever used it before, maybe someone else.
          forgetFolders();
          forgetDriveSettings();
          forgetSidebar();
          forgetNotesSettings();
          forgetAppPage();
          setSession(next);
        }}
      />
    );
  }
  if (!typesLoaded) {
    return <p class="loading">{t("shell.loading")}</p>;
  }
  return (
    <SignedIn
      session={session}
      onSessionChanged={async () => setSession(await api<Session>("GET", "/api/session"))}
      onSignedOut={() => setSession(null)}
    />
  );
}

function SignedIn({
  session,
  onSessionChanged,
  onSignedOut,
}: {
  session: Session;
  /** Loads the session again, such as after the reader renames themselves. */
  onSessionChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const path = usePath();

  // One stream of live updates for each tab while someone is signed in.
  useEffect(startLive, []);
  // An admin turned a module on or off, so the apps and menus follow.
  useLive("modules", () => void onSessionChanged());
  // The reader changed their style or color in another tab or device.
  useLive("account.appearance", () => {
    void api<AccountAppearance>("GET", "/api/account/appearance")
      .then(followAccount)
      .catch(() => undefined);
  });
  // Everyone's pictures, and again when anyone changes theirs.
  useEffect(() => void loadPictures(), []);
  useLive("people.pictures", () => void loadPictures());
  // An admin renamed the server, so the welcome and menus follow.
  useLive("server.name", () => void onSessionChanged());

  // The welcome, once per account, and again from Settings > Account.
  const [welcoming, setWelcoming] = useState(session.welcome === true);
  useEffect(() => onShowWelcome(() => setWelcoming(true)), []);

  useEffect(() => {
    // A file dropped outside a folder's page would otherwise open in the
    // tab, in place of the app and its uploads.
    const ignoreDrop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    // Leaving the page stops its uploads, so the browser asks first.
    const confirmLeaving = (event: BeforeUnloadEvent) => {
      if (uploads.busy) event.preventDefault();
    };
    window.addEventListener("dragover", ignoreDrop);
    window.addEventListener("drop", ignoreDrop);
    window.addEventListener("beforeunload", confirmLeaving);
    return () => {
      window.removeEventListener("dragover", ignoreDrop);
      window.removeEventListener("drop", ignoreDrop);
      window.removeEventListener("beforeunload", confirmLeaving);
    };
  }, []);

  async function signOut() {
    // Uploads need the session to remove what they sent.
    await uploads.cancelAll();
    uploads.clearFinished();
    await api("DELETE", "/api/session").catch(() => undefined);
    onSignedOut();
  }

  const modules = modulesOn(session);
  const page = modules.includes("drive") ? drivePage(path) : null;
  const notesOn = modules.includes("notes");
  const docsOn = modules.includes("docs");
  const mailOn = modules.includes("mail");
  return (
    <>
      {page ? (
        <DriveLayout session={session} onSignOut={signOut}>
          {page}
        </DriveLayout>
      ) : path === "/" || path === "/drive" || path === "/drive/start" ? (
        modules.includes("drive") ? (
          <StartPage />
        ) : notesOn ? (
          <Redirect to="/notes/" />
        ) : mailOn ? (
          <Redirect to="/mail/" />
        ) : (
          <NoModules session={session} onSignOut={signOut} />
        )
      ) : notesOn && (path === "/notes" || path.startsWith("/notes/")) ? (
        <LazyNotes session={session} onSignOut={signOut} />
      ) : docsOn && (path === "/docs" || path.startsWith("/docs/")) ? (
        <LazyDocs session={session} onSignOut={signOut} />
      ) : mailOn && (path === "/mail" || path.startsWith("/mail/")) ? (
        <LazyMail session={session} onSignOut={signOut} />
      ) : path === "/oauth/authorize" ? (
        <OAuthPage session={session} onSignOut={signOut} />
      ) : path === "/oauth/done" ? (
        <OAuthDone />
      ) : path === "/settings" || path === "/settings/" ? (
        <Redirect to="/settings/account" />
      ) : path.startsWith("/settings/") ? (
        <LazySettings path={path} session={session} onSessionChanged={onSessionChanged} onSignOut={signOut} />
      ) : (
        <>
          <TopBar session={session} onSignOut={signOut} />
          <NotFound />
        </>
      )}
      <UploadPanel />
      {welcoming && <LazyWelcome session={session} onClose={() => setWelcoming(false)} />}
    </>
  );
}

type WelcomeModule = typeof import("../welcome/welcome.tsx");

/** The welcome, whose code loads only when it shows. If it can't load,
 * nothing shows, and it tries again on the next sign-in. */
function LazyWelcome(props: Parameters<WelcomeModule["Welcome"]>[0]) {
  const [loaded, setLoaded] = useState<WelcomeModule | null>(null);

  useEffect(() => {
    import("../welcome/welcome.tsx").then(setLoaded, () => void checkForUpdate());
  }, []);

  return loaded ? <loaded.Welcome {...props} /> : null;
}

/** Drive's page for `path`, or null if it isn't one. Each page is keyed by
 * its path, so it starts with its own state. */
function drivePage(path: string) {
  const trimmed = path.length > "/drive/".length ? path.replace(/\/$/, "") : path;
  switch (trimmed) {
    case "/drive/":
      return <HomePage key={trimmed} />;
    case "/drive/my-drive":
      return <FolderPage key={trimmed} folder={null} />;
    case "/drive/shared":
      return <SharedPage key={trimmed} />;
    case "/drive/shared-by-me":
      return <SharedByMePage key={trimmed} />;
    case "/drive/starred":
      return <StarredPage key={trimmed} />;
    case "/drive/trash":
      return <TrashPage key={trimmed} />;
    case "/drive/storage":
      return <StoragePage key={trimmed} />;
    case "/drive/search":
      return <SearchPage key={trimmed} />;
  }
  const folder = /^\/drive\/folder\/([^/]+)$/.exec(trimmed);
  if (folder) return <FolderPage key={trimmed} folder={folder[1]!} />;
  // An item's address in Accordion, which Copy link copies (decision 35).
  const item = /^\/drive\/item\/([^/]+)$/.exec(trimmed);
  if (item) return <ItemLinkPage key={trimmed} id={item[1]!} />;
  // An app's place beside My Drive, such as Notes (decision 32).
  const place = /^\/drive\/place\/([a-z]+)$/.exec(trimmed);
  return place ? <FolderPage key={trimmed} folder={null} place={place[1]!} /> : null;
}

type NotesModule = typeof import("../notes/notes.tsx");

/** Notes, whose code loads the first time it opens, as Settings' does. */
let notesModule: NotesModule | null = null;

function LazyNotes(props: Parameters<NotesModule["Notes"]>[0]) {
  const [loaded, setLoaded] = useState(notesModule);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded) return;
    import("../notes/notes.tsx").then(
      (module) => {
        notesModule = module;
        setLoaded(module);
      },
      () => {
        setFailed(true);
        void checkForUpdate();
      },
    );
  }, []);

  if (failed) {
    return (
      <main class="narrow">
        <p class="error" role="alert">
          {t("apps.notesLoadFailed")}
        </p>
      </main>
    );
  }
  if (!loaded) return <p class="loading">{t("shell.loading")}</p>;
  return <loaded.Notes {...props} />;
}

type DocsModule = typeof import("../docs/docs.tsx");

/** Docs, whose code loads the first time it opens, with its editor. */
let docsModule: DocsModule | null = null;

function LazyDocs(props: Parameters<DocsModule["Docs"]>[0]) {
  const [loaded, setLoaded] = useState(docsModule);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded) return;
    import("../docs/docs.tsx").then(
      (module) => {
        docsModule = module;
        setLoaded(module);
      },
      () => {
        setFailed(true);
        void checkForUpdate();
      },
    );
  }, []);

  if (failed) {
    return (
      <main class="narrow">
        <p class="error" role="alert">
          {t("apps.docsLoadFailed")}
        </p>
      </main>
    );
  }
  if (!loaded) return <p class="loading">{t("shell.loading")}</p>;
  return <loaded.Docs {...props} />;
}

type MailModule = typeof import("../mail/mail.tsx");

/** Mail, whose code loads the first time it opens. */
let mailModule: MailModule | null = null;

function LazyMail(props: Parameters<MailModule["Mail"]>[0]) {
  const [loaded, setLoaded] = useState(mailModule);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded) return;
    import("../mail/mail.tsx").then(
      (module) => {
        mailModule = module;
        setLoaded(module);
      },
      () => {
        setFailed(true);
        void checkForUpdate();
      },
    );
  }, []);

  if (failed) {
    return (
      <main class="narrow">
        <p class="error" role="alert">
          {t("apps.mailLoadFailed")}
        </p>
      </main>
    );
  }
  if (!loaded) return <p class="loading">{t("shell.loading")}</p>;
  return <loaded.Mail {...props} />;
}

/** What someone sees when an admin turned every app off. */
function NoModules({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  return (
    <>
      <TopBar session={session} onSignOut={onSignOut} />
      <main class="page narrow">
        <PageTitle>{t("shell.noModules")}</PageTitle>
        <p>{t("shell.noModulesBody")}</p>
      </main>
    </>
  );
}

type SettingsModule = typeof import("../settings/settings.tsx");

/** Settings, whose code loads the first time it opens, so Drive doesn't
 * wait for it. */
let settingsModule: SettingsModule | null = null;

function LazySettings(props: Parameters<SettingsModule["Settings"]>[0]) {
  const [loaded, setLoaded] = useState(settingsModule);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded) return;
    import("../settings/settings.tsx").then(
      (module) => {
        settingsModule = module;
        setLoaded(module);
      },
      // Such as after a server update, when the old code is gone.
      () => {
        setFailed(true);
        void checkForUpdate();
      },
    );
  }, []);

  if (failed) {
    return (
      <main class="narrow">
        <p class="error" role="alert">
          {t("settings.loadFailed")}
        </p>
      </main>
    );
  }
  if (!loaded) return <p class="loading">{t("shell.loading")}</p>;
  return <loaded.Settings {...props} />;
}

/** Offers to reload when the server has a newer web app. It doesn't reload
 * by itself, because the reader may be in the middle of something. */
function UpdateNotice() {
  const ready = useUpdateReady();
  const [closed, setClosed] = useState(false);
  const shown = ready && !closed;

  // Drive's notices move up out of its way.
  useEffect(() => {
    document.documentElement.classList.toggle("update-shown", shown);
  }, [shown]);

  return (
    <div class="update-area" role="status">
      {shown && (
        <div class="notice">
          <span>{t("update.ready")}</span>
          <button type="button" class="link notice-undo" onClick={() => location.reload()}>
            {t("update.reload")}
          </button>
          <button type="button" class="icon-button" aria-label={t("update.close")} onClick={() => setClosed(true)}>
            <CloseIcon />
          </button>
        </div>
      )}
    </div>
  );
}

function NotFound() {
  return (
    <main class="page narrow">
      <PageTitle>{t("notFound.title")}</PageTitle>
      <p>{t("notFound.body")}</p>
      <p>
        <a href="/drive/" onClick={followLink}>
          {t("notFound.toDrive")}
        </a>
      </p>
    </main>
  );
}

/** Opens the reader's start page, Home or My Drive, from the server's
 * address or Drive's name in the top bar. */
function StartPage() {
  useEffect(() => {
    void driveSettings().then((settings) => navigate(startPath(settings), { replace: true }));
  }, []);
  return null;
}

/** Replaces the address with `to`, such as "/settings" with its first
 * section. */
function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}
