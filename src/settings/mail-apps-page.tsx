// Mail apps, such as Apple Mail and Thunderbird: each device gets a mail app
// password of its own, handed over in the form it takes. Apple devices get a
// profile, Thunderbird finds the rest from the address, and other apps get
// the settings to copy (decision 44).

import { useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatDay, t } from "../i18n.ts";
import { ConfirmDialog, Dialog, problemText } from "../shell/dialog.tsx";
import { isApple } from "../shell/keycaps.ts";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine, Secret, useLoad } from "./parts.tsx";
import { usePasswordCheck } from "./password-check.tsx";

interface Apps {
  host: string | null;
  listening: boolean;
  problem: string | null;
  imap_port: number;
  smtps_port: number;
  submission_port: number;
  username: string;
  address: string;
  thunderbird: boolean;
}

interface SetUp extends Apps {
  password: string;
  app_password: { id: string; device_name: string };
  profile: { link: string; qr_code: string; signed: boolean } | null;
}

interface AppPassword {
  id: string;
  device_name: string;
  use_for: "dav" | "mail";
  created_at: string;
  last_used_at: string | null;
}

type Kind = "apple" | "thunderbird" | "other";

export function MailAppsPage() {
  const apps = useLoad<Apps>("/api/mail/apps");
  const passwords = useLoad<AppPassword[]>("/api/app-passwords");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AppPassword | null>(null);

  const data = apps.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailApps")}>
        <LoadState error={apps.error} />
      </SettingsPage>
    );
  }
  const mine = (passwords.data ?? []).filter((password) => password.use_for === "mail");

  return (
    <SettingsPage title={t("settings.mailApps")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailApps.title")}</h2>
        <p class="hint">{t("mailApps.hint")}</p>
        {data.host === null ? (
          <p class="hint">{t("mailApps.noName")}</p>
        ) : (
          !data.listening && (
            <p class="error" role="alert">
              {data.problem ?? t("mailApps.notListening")}
            </p>
          )
        )}
        {passwords.data === null ? (
          <LoadState error={passwords.error} />
        ) : mine.length === 0 ? (
          <p class="hint">{t("mailApps.none")}</p>
        ) : (
          <ul class="rows">
            {mine.map((password) => (
              <li key={password.id} class="row">
                <div class="row-text">
                  <strong>{password.device_name}</strong>
                  <span class="hint">
                    {password.last_used_at
                      ? t("mailApps.used", {
                          created: formatDay(password.created_at),
                          used: formatDay(password.last_used_at),
                        })
                      : t("mailApps.unused", { created: formatDay(password.created_at) })}
                  </span>
                </div>
                <button type="button" class="secondary" onClick={() => setRemoving(password)}>
                  {t("mailApps.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
        {data.host !== null && (
          <div class="form-buttons">
            <button type="button" onClick={() => setAdding(true)}>
              {t("mailApps.add")}
            </button>
          </div>
        )}
      </section>

      {data.host !== null && (
        <section class="settings-card">
          <h2>{t("mailApps.settingsTitle")}</h2>
          <p class="hint">{t("mailApps.settingsHint")}</p>
          <Settings apps={data} />
        </section>
      )}

      {adding && (
        <SetUpDialog
          onMade={() => void passwords.reload()}
          onClose={() => {
            setAdding(false);
            void passwords.reload();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("mailApps.removeTitle", { name: removing.device_name })}
          body={t("mailApps.removeBody", { name: removing.device_name })}
          confirm={t("mailApps.remove")}
          onConfirm={async () => {
            await api("DELETE", `/api/app-passwords/${removing.id}`);
            setRemoving(null);
            await passwords.reload();
            setOutcome({ done: t("mailApps.removed", { name: removing.device_name }) });
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsPage>
  );
}

/** What an app asks for when it can't find the rest itself. */
function Settings({ apps, password }: { apps: Apps; password?: string }) {
  const host = apps.host ?? "";
  return (
    <dl class="facts">
      <dt>{t("mailApps.address")}</dt>
      <dd>
        <code>{apps.address}</code>
      </dd>
      <dt>{t("mailApps.username")}</dt>
      <dd>
        <code>{apps.address}</code>
      </dd>
      {password === undefined && (
        <>
          <dt>{t("mailApps.password")}</dt>
          <dd>{t("mailApps.passwordHint")}</dd>
        </>
      )}
      <dt>{t("mailApps.incoming")}</dt>
      <dd>
        <code>{host}</code>, {t("mailApps.port", { port: apps.imap_port })}, {t("mailApps.ssl")}
      </dd>
      <dt>{t("mailApps.outgoing")}</dt>
      <dd>
        <code>{host}</code>, {t("mailApps.port", { port: apps.smtps_port })}, {t("mailApps.ssl")}
        <br />
        <span class="hint">{t("mailApps.orStarttls", { port: apps.submission_port })}</span>
      </dd>
    </dl>
  );
}

/** Names the device and its kind, makes its password, then hands it over in
 * the form that kind takes. */
function SetUpDialog({ onMade, onClose }: { onMade: () => void; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>(isApple() ? "apple" : "thunderbird");
  const [name, setName] = useState("");
  const [made, setMade] = useState<{ kind: Kind; setUp: SetUp } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checked, passwordDialog] = usePasswordCheck();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const setUp = await checked(() => api<SetUp>("POST", "/api/mail/apps", { device_name: name, kind }));
      if (setUp) {
        setMade({ kind, setUp });
        onMade();
      }
    } catch (problem) {
      setError(problemText(problem));
    } finally {
      setBusy(false);
    }
  }

  if (made) {
    return <Made kind={made.kind} setUp={made.setUp} onClose={onClose} />;
  }

  const kinds: [Kind, string][] = [
    ["apple", t("mailApps.kindApple")],
    ["thunderbird", t("mailApps.kindThunderbird")],
    ["other", t("mailApps.kindOther")],
  ];
  return (
    <Dialog title={t("mailApps.add")} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset class="choices">
          <legend>{t("mailApps.kind")}</legend>
          {kinds.map(([value, label]) => (
            <label key={value} class="choice">
              <input type="radio" name="mail-app-kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
              {label}
            </label>
          ))}
        </fieldset>
        <label for="mail-app-name">{t("mailApps.deviceName")}</label>
        <p class="hint">{t("mailApps.deviceNameHint")}</p>
        <input
          id="mail-app-name"
          maxLength={100}
          required
          autofocus
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
        <p class="error" role="alert">
          {error}
        </p>
        <div class="dialog-buttons">
          <button type="submit" disabled={busy}>
            {t("mailApps.setUp")}
          </button>
          <button type="button" class="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </button>
        </div>
      </form>
      {passwordDialog}
    </Dialog>
  );
}

function Made({ kind, setUp, onClose }: { kind: Kind; setUp: SetUp; onClose: () => void }) {
  const name = setUp.app_password.device_name;
  const profile = setUp.profile;
  return (
    <Dialog title={t("mailApps.madeTitle", { name })} onClose={onClose}>
      {kind === "apple" && profile && (
        <>
          {isApple() ? (
            <>
              <p>{t("mailApps.appleHere")}</p>
              <p>
                <a class="button" href={profile.link} download="Accordion Mail.mobileconfig">
                  {t("mailApps.download")}
                </a>
              </p>
            </>
          ) : (
            <>
              <p>{t("mailApps.appleScan")}</p>
              {/* The server draws the SVG itself, with no scripts. */}
              <div
                class="qr-code"
                role="img"
                aria-label={t("mailApps.qrLabel")}
                dangerouslySetInnerHTML={{ __html: profile.qr_code.replace(/^<\?xml[^>]*>\s*/, "") }}
              />
            </>
          )}
          <ul class="steps">
            <li>{t("mailApps.appleInstallPhone")}</li>
            <li>{t("mailApps.appleInstallMac")}</li>
          </ul>
          <p class="hint">{t("mailApps.linkOnce")}</p>
          <details>
            <summary>{t("mailApps.byHand")}</summary>
            <Settings apps={setUp} password={setUp.password} />
            <Secret text={setUp.password} />
          </details>
        </>
      )}
      {kind === "thunderbird" && (
        <>
          <p>{setUp.thunderbird ? t("mailApps.thunderbirdFinds") : t("mailApps.thunderbirdByHand")}</p>
          {setUp.thunderbird ? (
            <dl class="facts">
              <dt>{t("mailApps.address")}</dt>
              <dd>
                <code>{setUp.address}</code>
              </dd>
            </dl>
          ) : (
            <Settings apps={setUp} password={setUp.password} />
          )}
          <p>{t("mailApps.passwordOnce")}</p>
          <Secret text={setUp.password} />
        </>
      )}
      {kind === "other" && (
        <>
          <p>{t("mailApps.otherBody")}</p>
          <Settings apps={setUp} password={setUp.password} />
          <p>{t("mailApps.passwordOnce")}</p>
          <Secret text={setUp.password} />
        </>
      )}
      <p class="hint">{t("mailApps.homeOnly")}</p>
      <div class="dialog-buttons">
        <button type="button" autofocus onClick={onClose}>
          {t("mailApps.done")}
        </button>
      </div>
    </Dialog>
  );
}
