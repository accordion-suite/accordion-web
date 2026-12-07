// The welcome (decision 39): three steps over the app the first time
// someone signs in, which they can open again from Settings > Account. What's
// here, a style and color of their own, and the apps for their devices.

import "./messages.ts";

import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { api, modulesOn, serverName, type Session } from "../api.ts";
import { DownloadIcon, DriveIcon, Icon } from "../drive/icons.tsx";
import { DocIcon } from "../docs/icons.tsx";
import { t, type MessageKey } from "../i18n.ts";
import { NoteIcon } from "../notes/icons.tsx";
import { COLOR_NAMES, STYLE_NAMES, StylePreview } from "../settings/appearance-parts.tsx";
import { ImportIcon } from "../settings/icons.tsx";
import {
  type AccountAppearance,
  type Appearance,
  COLORS,
  STYLES,
  SWATCHES,
  followAccount,
  onAccountAppearance,
  savedAccountAppearance,
  savedAppearance,
  setAppearance,
} from "../shell/appearance.ts";
import { Dialog, problemText } from "../shell/dialog.tsx";

/** Where the desktop app's releases are, until the server has found the
 * newest files. */
const DESKTOP_RELEASES = "https://github.com/accordion-suite/accordion-desktop/releases";

/** The newest installer and disk image, as the server's update check finds
 * them. */
type DesktopDownloads = Record<"windows" | "mac", { version: string; url: string } | null>;

const STEPS = 3;

/** The apps step 1 describes, in the order people meet them. */
const APPS: readonly { id: string; name: MessageKey; about: MessageKey; icon: FunctionComponent }[] = [
  { id: "drive", name: "drive.title", about: "welcome.drive", icon: DriveIcon },
  { id: "docs", name: "apps.docs", about: "welcome.docs", icon: DocIcon },
  { id: "notes", name: "apps.notes", about: "welcome.notes", icon: NoteIcon },
];

const MODES: readonly [Appearance, MessageKey][] = [
  ["light", "appearance.light"],
  ["dark", "appearance.dark"],
  ["auto", "welcome.auto"],
];

export function Welcome({ session, onClose }: { session: Session; onClose: () => void }) {
  const [step, setStep] = useState(1);
  const title = [
    t("welcome.title", { server: serverName(session), name: session.user.display_name }),
    t("welcome.themeTitle"),
    t("welcome.appsTitle"),
  ][step - 1]!;

  // Seen or skipped, it doesn't show again. Failing to say so only means it
  // shows once more.
  function seen(): Promise<unknown> {
    return api("PUT", "/api/account/welcomed").catch(() => undefined);
  }

  function finish() {
    void seen();
    onClose();
  }

  // Screen readers start reading each step from its title.
  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("dialog.welcome h2");
    if (!heading) return;
    heading.tabIndex = -1;
    if (step > 1) heading.focus();
  }, [step]);

  return (
    <Dialog title={title} class="welcome" closeOutside={false} onClose={finish}>
      <p class="welcome-step">{t("welcome.step", { step, count: STEPS })}</p>
      {step === 1 ? <WhatsHere session={session} seen={seen} /> : step === 2 ? <MakeItYours /> : <GetTheApps />}
      <div class="welcome-foot">
        <span class="welcome-dots" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, index) => (
            <i key={index} class={index + 1 === step ? "on" : undefined} />
          ))}
        </span>
        {step === 1 ? (
          <button type="button" class="quiet" onClick={finish}>
            {t("welcome.skip")}
          </button>
        ) : (
          <button type="button" class="quiet" onClick={() => setStep(step - 1)}>
            {t("welcome.back")}
          </button>
        )}
        {step < STEPS ? (
          <button type="button" onClick={() => setStep(step + 1)}>
            {t("welcome.next")}
          </button>
        ) : (
          <button type="button" onClick={finish}>
            {t("welcome.done")}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** Step 1: the apps that are on, and a way in from Google. */
function WhatsHere({ session, seen }: { session: Session; seen: () => Promise<unknown> }) {
  const modules = modulesOn(session);
  const apps = APPS.filter((app) => modules.includes(app.id));
  return (
    <>
      <p class="welcome-lead">{t("welcome.lead")}</p>
      <ul class="welcome-apps">
        {apps.map((app) => (
          <li key={app.id}>
            <span class="welcome-tile">
              <app.icon />
            </span>
            <span class="choice-text">
              <strong>{t(app.name)}</strong>
              <span class="hint">{t(app.about)}</span>
            </span>
          </li>
        ))}
      </ul>
      {modules.includes("drive") && (
        <p class="welcome-google">
          <ImportIcon />
          <span>
            {t("welcome.google")}{" "}
            {/* In a new tab, so the rest of the welcome stays here. It counts
                as seen first, or the new tab would show it too. */}
            <a
              href="/settings/import"
              target="_blank"
              rel="noreferrer"
              onClick={(event) => {
                const link = event.currentTarget.href;
                event.preventDefault();
                void seen().then(() => window.open(link, "_blank", "noreferrer"));
              }}
            >
              {t("welcome.import")}
            </a>
          </span>
        </p>
      )}
    </>
  );
}

/** Step 2: light or dark for this device, and the account's color and
 * style, drawn at once behind the dialog. */
function MakeItYours() {
  const [mode, setMode] = useState(savedAppearance);
  const [account, setAccount] = useState(savedAccountAppearance);
  const [error, setError] = useState("");

  useEffect(() => onAccountAppearance(setAccount), []);

  async function choose(next: AccountAppearance) {
    const before = account;
    setError("");
    followAccount(next);
    try {
      followAccount(await api<AccountAppearance>("PUT", "/api/account/appearance", next));
    } catch (problem) {
      followAccount(before);
      setError(problemText(problem));
    }
  }

  return (
    <>
      <p class="welcome-lead">{t("welcome.themeLead")}</p>
      <fieldset class="welcome-group">
        <legend>{t("appearance.theme")}</legend>
        <div class="mode-choices">
          {MODES.map(([value, label]) => (
            <label key={value} class="mode-choice">
              <input
                type="radio"
                name="welcome-mode"
                class="visually-hidden"
                checked={mode === value}
                onChange={() => {
                  setAppearance(value);
                  setMode(value);
                }}
              />
              <span class="mode-preview" data-mode={value} aria-hidden="true" />
              {t(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset class="welcome-group">
        <legend>{t("appearance.color")}</legend>
        <div class="color-choices">
          {COLORS.map((color) => (
            <label
              key={color}
              class="color-choice"
              style={{ "--swatch-light": SWATCHES[color][0], "--swatch-dark": SWATCHES[color][1] }}
            >
              <input
                type="radio"
                name="welcome-color"
                class="visually-hidden"
                checked={account.color === color}
                onChange={() => void choose({ ...account, color })}
              />
              <span class="color-dot" aria-hidden="true" />
              {t(COLOR_NAMES[color])}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset class="welcome-group">
        <legend>{t("appearance.style")}</legend>
        <div class="style-choices">
          {STYLES.map((style) => (
            <label key={style} class="style-choice">
              <StylePreview style={style} />
              <input
                type="radio"
                name="welcome-style"
                class="visually-hidden"
                checked={account.style === style}
                onChange={() => void choose({ ...account, style })}
              />
              <span class="choice-text">
                <strong>{t(STYLE_NAMES[style][0])}</strong>
                <span class="hint">{t(STYLE_NAMES[style][1])}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

type System = "windows" | "mac" | "phone" | "other";

/** What the reader is on, for which app comes first. */
function system(): System {
  const agent = navigator.userAgent;
  if (/Android|iPhone|iPad/.test(agent)) return "phone";
  // iPads ask for the desktop site, so they say Macintosh, but have touch.
  if (/Macintosh/.test(agent)) return navigator.maxTouchPoints > 1 ? "phone" : "mac";
  if (/Windows/.test(agent)) return "windows";
  return "other";
}

/** Step 3: the desktop app, for this computer first, and the phone app
 * that's planned. */
function GetTheApps() {
  const on = system();
  const [downloads, setDownloads] = useState<DesktopDownloads | null>(null);

  useEffect(() => {
    api<DesktopDownloads>("GET", "/api/apps/desktop").then(setDownloads, () => undefined);
  }, []);

  const computers: { id: "windows" | "mac"; name: MessageKey; needs: MessageKey; icon: FunctionComponent }[] = [
    { id: "windows", name: "welcome.windows", needs: "welcome.windowsNeeds", icon: MonitorIcon },
    { id: "mac", name: "welcome.mac", needs: "welcome.macNeeds", icon: LaptopIcon },
  ];
  if (on === "mac") computers.reverse();
  const cards = computers.map((computer) => (
    <AppCard
      key={computer.id}
      icon={<computer.icon />}
      name={t(computer.name)}
      current={computer.id === on}
      action={
        <a
          class={computer.id === on ? "button" : "button secondary"}
          href={downloads?.[computer.id]?.url ?? DESKTOP_RELEASES}
          target="_blank"
          rel="noreferrer"
          aria-label={t("welcome.downloadFor", { system: t(computer.name) })}
        >
          <DownloadIcon />
          {t("welcome.download")}
        </a>
      }
    >
      {t(computer.needs)}
    </AppCard>
  ));
  const phone = (
    <AppCard key="phone" icon={<PhoneIcon />} name={t("welcome.phone")} current={false} tag={t("welcome.planned")}>
      {t("welcome.phoneMeanwhile", { address: location.host })}
    </AppCard>
  );
  return (
    <>
      <p class="welcome-lead">{t("welcome.appsLead")}</p>
      <div class="welcome-cards">{on === "phone" ? [phone, ...cards] : [...cards, phone]}</div>
    </>
  );
}

function AppCard({
  icon,
  name,
  current,
  tag,
  action,
  children,
}: {
  icon: ComponentChildren;
  name: string;
  /** Whether it's for the device the reader is on. */
  current: boolean;
  tag?: string;
  action?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <section class="welcome-card">
      <span class={current ? "welcome-tile" : "welcome-tile quiet"}>{icon}</span>
      <div class="welcome-card-text">
        <h3>
          {name}
          {tag && <span class="welcome-tag">{tag}</span>}
        </h3>
        <p class="hint">{children}</p>
      </div>
      {action}
    </section>
  );
}

const MonitorIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
    <path d="M8 20h8M12 16v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
  </Icon>
);

const LaptopIcon = () => (
  <Icon>
    <path
      d="M5 6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v9H5zM2 18h20l-1 2H3z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linejoin="round"
    />
  </Icon>
);

const PhoneIcon = () => (
  <Icon>
    <rect x="6" y="2" width="12" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
    <path d="M11 18h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
  </Icon>
);
