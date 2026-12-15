// How a domain's mail gets out (decision 44): whether this connection
// reaches other mail servers, and the relay it falls back on, if any.

import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatDate, t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { at, Check, StepTitle } from "./mail-parts.tsx";
import { LoadState, useLoad } from "./parts.tsx";

interface Sending {
  reaches: boolean;
  address: string | null;
  name: string | null;
  points_back: boolean;
  own: boolean;
}

interface Service {
  id: string;
  name: string;
  host: string;
  port: number;
  spf: string | null;
}

interface RelaySettings {
  name: string;
  service: string | null;
  host: string;
  port: number;
  username: string;
  everything: boolean;
  spf: string | null;
  problem: string | null;
}

interface Route {
  destination: string;
  said: string;
  since: string;
}

interface RelayView {
  relay: RelaySettings | null;
  services: Service[];
  routes: Route[];
}

/** What the relay form holds. */
interface Form {
  /** A service's ID, or "" for another. */
  service: string;
  host: string;
  port: string;
  username: string;
  password: string;
  everything: boolean;
  spf: string;
}

/** Where anyone can see whether an address is on Spamhaus's lists. Accordion
 * can't look by itself: they refuse lookups from home addresses. */
const SPAMHAUS_URL = "https://check.spamhaus.org/";

function formOf(view: RelayView): Form {
  const relay = view.relay;
  const first = view.services[0]!;
  return relay
    ? {
        service: relay.service ?? "",
        host: relay.host,
        port: String(relay.port),
        username: relay.username,
        password: "",
        everything: relay.everything,
        spf: relay.spf ?? "",
      }
    : {
        service: first.id,
        host: first.host,
        port: String(first.port),
        username: "",
        password: "",
        everything: false,
        spf: "",
      };
}

export function SendingStep({
  server,
  domain,
  onNext,
  onBack,
}: {
  server: string;
  domain: string;
  onNext: () => void;
  onBack: () => void;
}) {
  const sending = useLoad<Sending>("/api/mail/sending");
  const relay = useLoad<RelayView>(`${at(domain)}/relay`);
  const [looking, setLooking] = useState(false);
  const [how, setHow] = useState<"direct" | "relay">("direct");
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const data = sending.data;
  const wanted = `mail.${server}`;
  const view = relay.data;

  // The form starts as the relay is, once it's known.
  useEffect(() => {
    if (view && form === null) {
      setForm(formOf(view));
      setHow(view.relay ? "relay" : "direct");
    }
  }, [view]);

  async function next() {
    setBusy(true);
    setError("");
    try {
      if (how === "relay" && form && view) {
        const known = view.services.find((service) => service.id === form.service);
        await api("PUT", `${at(domain)}/relay`, {
          service: known ? known.id : null,
          host: form.host,
          port: Number(form.port),
          username: form.username,
          password: form.password === "" ? null : form.password,
          everything: form.everything,
          spf: known ? null : form.spf,
        });
      } else if (view?.relay) {
        await api("DELETE", `${at(domain)}/relay`);
      }
      onNext();
    } catch (problem) {
      setError(problemText(problem));
    } finally {
      setBusy(false);
    }
  }

  const change = (part: Partial<Form>) => setForm((was) => (was ? { ...was, ...part } : was));
  return (
    <>
      <section class="settings-card">
        <StepTitle>{t("mailSettings.sendingTitle")}</StepTitle>
        <p>{t("mailSettings.sendingIntro")}</p>
        {data === null || looking ? (
          sending.error && !looking ? (
            <LoadState error={sending.error} />
          ) : (
            <ul class="rows" role="status">
              <Check state="waiting" title={t("mailSettings.looking")} />
            </ul>
          )
        ) : (
          <ul class="rows">
            {data.reaches ? (
              <Check state="ok" title={t("mailSettings.reaches")} />
            ) : (
              <Check state="attention" title={t("mailSettings.cantReach")}>
                {t("mailSettings.cantReachHint")}
              </Check>
            )}
            {data.address === null ? (
              <Check state="attention" title={t("mailSettings.noAddress")}>
                {t("mailSettings.noAddressHint")}
              </Check>
            ) : data.points_back ? (
              <Check state="ok" title={t("mailSettings.pointsBack")} />
            ) : (
              <Check state="attention" title={t("mailSettings.noName")}>
                {t("mailSettings.noNameHint", { address: data.address, name: wanted })}
              </Check>
            )}
            {data.points_back && !data.own && (
              <Check state="attention" title={t("mailSettings.providerName")}>
                {t("mailSettings.providerNameHint", { name: data.name ?? "", wanted })}
              </Check>
            )}
          </ul>
        )}
        <p class="hint">
          {t("mailSettings.spamhaus")}{" "}
          <a href={SPAMHAUS_URL} target="_blank" rel="noopener noreferrer">
            {t("mailSettings.spamhausLink")}
          </a>
        </p>
        <div class="form-buttons">
          <button
            type="button"
            class="secondary"
            disabled={looking || (data === null && sending.error === "")}
            onClick={async () => {
              setLooking(true);
              await sending.reload();
              setLooking(false);
            }}
          >
            {t("mailSettings.checkAgain")}
          </button>
        </div>
      </section>

      <section class="settings-card">
        <h2 id="mail-how">{t("mailSettings.howTitle")}</h2>
        {view === null || form === null ? (
          <LoadState error={relay.error} />
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void next();
            }}
          >
            <fieldset class="choices" aria-labelledby="mail-how">
              <label class="choice">
                <input type="radio" name="how" checked={how === "direct"} onChange={() => setHow("direct")} />
                <span class="choice-text">
                  <strong>{t("mailSettings.direct")}</strong>
                  <span class="hint">{t("mailSettings.directHint")}</span>
                </span>
              </label>
              <label class="choice">
                <input type="radio" name="how" checked={how === "relay"} onChange={() => setHow("relay")} />
                <span class="choice-text">
                  <strong>{t("mailSettings.throughRelay")}</strong>
                  <span class="hint">{t("mailSettings.throughRelayHint")}</span>
                </span>
              </label>
            </fieldset>
            {how === "relay" && (
              <div class="mail-relay">
                {view.relay?.problem && (
                  <p class="error" role="alert">
                    {t("mailSettings.relayProblem", { name: view.relay.name, problem: view.relay.problem })}
                  </p>
                )}
                <label for="relay-service">{t("mailSettings.relay")}</label>
                <select
                  id="relay-service"
                  value={form.service}
                  onChange={(event) => {
                    const id = event.currentTarget.value;
                    const service = view.services.find((each) => each.id === id);
                    change(service ? { service: id, host: service.host, port: String(service.port) } : { service: "" });
                  }}
                >
                  {view.services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name}
                    </option>
                  ))}
                  <option value="">{t("mailSettings.anotherRelay")}</option>
                </select>
                <label for="relay-host">{t("mailSettings.relayHost")}</label>
                <input
                  id="relay-host"
                  required
                  autocomplete="off"
                  spellcheck={false}
                  value={form.host}
                  onInput={(event) => change({ host: event.currentTarget.value })}
                />
                {form.service === "ses" && <p class="hint">{t("mailSettings.sesRegion")}</p>}
                <label for="relay-port">{t("mailSettings.relayPort")}</label>
                <input
                  id="relay-port"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  value={form.port}
                  onInput={(event) => change({ port: event.currentTarget.value })}
                />
                <label for="relay-user">{t("mailSettings.relayUser")}</label>
                <input
                  id="relay-user"
                  required
                  autocomplete="off"
                  spellcheck={false}
                  value={form.username}
                  onInput={(event) => change({ username: event.currentTarget.value })}
                />
                <label for="relay-password">{t("mailSettings.relayPassword")}</label>
                <input
                  id="relay-password"
                  type="password"
                  required={!view.relay}
                  autocomplete="new-password"
                  value={form.password}
                  aria-describedby={view.relay ? "relay-password-hint" : undefined}
                  onInput={(event) => change({ password: event.currentTarget.value })}
                />
                {view.relay && (
                  <p class="hint" id="relay-password-hint">
                    {t("mailSettings.relayPasswordKept")}
                  </p>
                )}
                {form.service === "" && (
                  <>
                    <label for="relay-spf">{t("mailSettings.relaySpf")}</label>
                    <input
                      id="relay-spf"
                      autocomplete="off"
                      spellcheck={false}
                      placeholder="include:spf.example.net"
                      aria-describedby="relay-spf-hint"
                      value={form.spf}
                      onInput={(event) => change({ spf: event.currentTarget.value })}
                    />
                    <p class="hint" id="relay-spf-hint">
                      {t("mailSettings.relaySpfHint")}
                    </p>
                  </>
                )}
                <label for="relay-for">{t("mailSettings.relayFor")}</label>
                <select
                  id="relay-for"
                  value={form.everything ? "all" : "refused"}
                  onChange={(event) => change({ everything: event.currentTarget.value === "all" })}
                >
                  <option value="refused">{t("mailSettings.relayForRefused")}</option>
                  <option value="all">{t("mailSettings.relayForAll")}</option>
                </select>
              </div>
            )}
            <p class="error" role="alert">
              {error}
            </p>
            <div class="form-buttons">
              <button type="submit" disabled={busy}>
                {busy && how === "relay"
                  ? t("mailSettings.relayChecking")
                  : how === "relay"
                    ? t("mailSettings.checkAndContinue")
                    : t("mailSettings.next")}
              </button>
              <button type="button" class="secondary" onClick={onBack}>
                {t("dialog.cancel")}
              </button>
            </div>
          </form>
        )}
      </section>

      {view?.relay && view.routes.length > 0 && (
        <Routes domain={domain} name={view.relay.name} routes={view.routes} onChanged={relay.reload} />
      )}
    </>
  );
}

/** The domains whose servers turned this one away lately, so mail to them
 * goes through the relay. */
function Routes({
  domain,
  name,
  routes,
  onChanged,
}: {
  domain: string;
  name: string;
  routes: Route[];
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  return (
    <section class="settings-card">
      <h2>{t("mailSettings.routesTitle", { name })}</h2>
      <p class="hint">{t("mailSettings.routesIntro")}</p>
      <ul class="rows">
        {routes.map((route) => (
          <li key={route.destination} class="row">
            <div class="row-text">
              <strong>{route.destination}</strong>
              <span class="hint">{t("mailSettings.routeSaid", { when: formatDate(route.since), said: route.said })}</span>
            </div>
            <div class="row-buttons">
              <button
                type="button"
                class="secondary"
                onClick={async () => {
                  setError("");
                  try {
                    await api("DELETE", `${at(domain)}/relay/routes/${encodeURIComponent(route.destination)}`);
                    await onChanged();
                  } catch (problem) {
                    setError(problemText(problem));
                  }
                }}
              >
                {t("mailSettings.tryDirectly")}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p class="error" role="alert">
        {error}
      </p>
    </section>
  );
}
