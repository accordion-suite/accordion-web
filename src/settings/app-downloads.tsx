// The apps to download (decision 39): the desktop app for Windows and Mac,
// and the phone app that's planned, with the box for the reader's own
// device first. Shared by the welcome and Apps and devices.

import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";
import { DownloadIcon, Icon } from "../drive/icons.tsx";
import { t, type MessageKey } from "../i18n.ts";

/** Where the desktop app's releases are, until the server has found the
 * newest files. */
const DESKTOP_RELEASES = "https://github.com/accordion-suite/accordion-desktop/releases";

/** The newest installer and disk image, as the server's update check finds
 * them. */
type DesktopDownloads = Record<"windows" | "mac", { version: string; url: string } | null>;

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

/** A box for each app, the reader's own device first with the filled
 * button. */
export function AppDownloads() {
  const on = system();
  const [downloads, setDownloads] = useState<DesktopDownloads | null>(null);

  useEffect(() => {
    api<DesktopDownloads>("GET", "/api/apps/desktop").then(setDownloads, () => undefined);
  }, []);

  const computers: { id: "windows" | "mac"; name: MessageKey; needs: MessageKey; icon: FunctionComponent }[] = [
    { id: "windows", name: "appDownloads.windows", needs: "appDownloads.windowsNeeds", icon: MonitorIcon },
    { id: "mac", name: "appDownloads.mac", needs: "appDownloads.macNeeds", icon: LaptopIcon },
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
          aria-label={t("appDownloads.downloadFor", { system: t(computer.name) })}
        >
          <DownloadIcon />
          {t("appDownloads.download")}
        </a>
      }
    >
      {t(computer.needs)}
    </AppCard>
  ));
  const phone = (
    <AppCard key="phone" icon={<PhoneIcon />} name={t("appDownloads.phone")} current={false} tag={t("appDownloads.planned")}>
      {t("appDownloads.phoneMeanwhile", { address: location.host })}
    </AppCard>
  );
  return <div class="app-cards">{on === "phone" ? [phone, ...cards] : [...cards, phone]}</div>;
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
    <section class="app-card">
      <span class={current ? "welcome-tile" : "welcome-tile quiet"}>{icon}</span>
      <div class="app-card-text">
        <h3>
          {name}
          {tag && <span class="app-tag">{tag}</span>}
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
