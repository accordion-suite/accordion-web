// Mail at a domain of the server's own (decision 44): its records, whether
// mail gets out, everyone's address, and having its mail come here. Admins
// only.
//
// A domain is set up a step at a time. Where it has got to is on the
// server, so leaving partway keeps it.

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { api, ApiError } from "../api.ts";
import { CheckIcon } from "../drive/icons.tsx";
import { formatMoment, formatNumber, t, type MessageKey } from "../i18n.ts";
import { Face } from "../shell/avatar.tsx";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { copyText, FormDialog, type Loaded, LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

interface Domain {
  name: string;
  /** Whether people have addresses at it. Until then, it's being set up. */
  on: boolean;
  /** Whether new messages come from it. */
  main: boolean;
  last_sent_at: string | null;
  waiting: number;
}

interface Domains {
  /** The server's own name, or null until it has one. */
  server: string | null;
  dns_host: string | null;
  problem: string | null;
  domains: Domain[];
}

interface DomainRecord {
  purpose: "spf" | "dkim" | "dmarc";
  name: string;
  value: string;
  needs: "new" | "change" | "nothing";
  /** Whether other servers see it. */
  seen: boolean;
}

interface OpenDomain extends Domain {
  /** Whether Accordion can change its records. */
  managed: boolean;
  records: DomainRecord[];
  mail_at: { service: string | null; server: string } | null;
}

interface Sending {
  reaches: boolean;
  address: string | null;
  name: string | null;
  points_back: boolean;
  own: boolean;
}

interface Assigned {
  id: string;
  display_name: string;
  name: string;
}

interface Receiving {
  /** The port the server listens on, while it does. */
  port: number | null;
  forwarded: boolean | null;
  problem: string | null;
  /** The name other servers send the domain's mail to. */
  host: string;
  address: string | null;
  receiving_since: string | null;
  managed: boolean;
  mail_servers: { preference: number; host: string; service: string | null }[];
  /** Whether the MX records send its mail here. */
  seen: boolean;
}

interface TestAddress {
  token: string;
  address: string;
}

interface TestArrival {
  arrived: { at: string; sender: string; verdict: "pass" | "unknown" | "fail"; encrypted: boolean } | null;
}

interface Tested {
  taken: boolean;
  service: string | null;
  why?: "no_server" | "unreachable" | "too_large" | "said";
  said?: string;
  later: boolean;
}

/** What the page shows: the domains, or a step of setting one up. */
type Place =
  | { at: "domains" }
  | { at: "domain" }
  | { at: "sending" | "records" | "addresses"; domain: string; setup: boolean }
  | { at: "receiving"; domain: string };

const STEPS = ["domain", "sending", "records", "addresses"] as const;
const STEP_NAMES: Record<(typeof STEPS)[number], MessageKey> = {
  domain: "mailSettings.stepDomain",
  sending: "mailSettings.stepSending",
  records: "mailSettings.stepRecords",
  addresses: "mailSettings.stepAddresses",
};

/** Where anyone can see whether an address is on Spamhaus's lists. Accordion
 * can't look by itself: they refuse lookups from home addresses. */
const SPAMHAUS_URL = "https://check.spamhaus.org/";

/** How often to look whether other servers see a change. */
const LOOK_AGAIN = 10_000;

/** How often to look whether a test message came. */
const LOOK_FOR_TEST = 3_000;

const at = (domain: string) => `/api/mail/domains/${encodeURIComponent(domain)}`;

export function MailPage({ me }: { me: string }) {
  const domains = useLoad<Domains>("/api/mail/domains");
  const [place, setPlace] = useState<Place>({ at: "domains" });
  const [notice, setNotice] = useState("");
  const main = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  function go(next: Place) {
    setNotice("");
    setPlace(next);
    if (next.at === "domains") void domains.reload();
  }

  // Each step starts at the top, with its heading read out.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scrollTo(0, 0);
    main.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [place]);

  const back = () => go({ at: "domains" });
  const data = domains.data;
  return (
    <SettingsPage title={t("settings.mail")}>
      <div ref={main}>
        {(place.at === "domain" || (place.at !== "domains" && place.at !== "receiving" && place.setup)) && (
          <Steps on={place.at} />
        )}
        {data === null ? (
          <section class="settings-card">
            <LoadState error={domains.error} />
          </section>
        ) : place.at === "domains" ? (
          <>
            {notice && (
              <p class="settings-card" role="status">
                {notice}
              </p>
            )}
            <DomainCards data={data} go={go} onChanged={domains.reload} onNotice={setNotice} />
          </>
        ) : place.at === "domain" ? (
          <NameStep onAdded={(domain) => go({ at: "sending", domain, setup: true })} onBack={back} />
        ) : place.at === "sending" ? (
          <SendingStep
            server={data.server ?? ""}
            onNext={() => go({ at: "records", domain: place.domain, setup: true })}
            onBack={back}
          />
        ) : place.at === "receiving" ? (
          <ReceivingStep key={place.domain} domain={place.domain} onBack={back} />
        ) : place.at === "records" ? (
          <RecordsStep
            key={place.domain}
            domain={place.domain}
            dnsHost={data.dns_host}
            setup={place.setup}
            onNext={() => go({ at: "addresses", domain: place.domain, setup: true })}
            onBack={place.setup ? () => go({ at: "sending", domain: place.domain, setup: true }) : back}
          />
        ) : (
          <AddressesStep
            key={place.domain}
            domain={place.domain}
            me={me}
            setup={place.setup}
            onDone={back}
            onBack={place.setup ? () => go({ at: "records", domain: place.domain, setup: true }) : back}
          />
        )}
      </div>
    </SettingsPage>
  );
}

function Steps({ on }: { on: (typeof STEPS)[number] }) {
  const now = STEPS.indexOf(on);
  return (
    <ol class="mail-steps" aria-label={t("mailSettings.steps")}>
      {STEPS.map((step, index) => (
        <li key={step} aria-current={index === now ? "step" : undefined} class={index < now ? "past" : undefined}>
          <span aria-hidden="true">{index < now ? <CheckIcon /> : index + 1}</span>
          {index < now && <span class="visually-hidden">{t("mailSettings.done")}</span>}
          {t(STEP_NAMES[step])}
        </li>
      ))}
    </ol>
  );
}

/** A heading that takes focus when its step opens. */
function StepTitle({ children }: { children: ComponentChildren }) {
  return <h2 tabIndex={-1}>{children}</h2>;
}

const MARKS = {
  ok: "mailSettings.ok",
  attention: "mailSettings.attention",
  waiting: "mailSettings.waiting",
} as const;

/** One thing that works, needs attention, or is being waited for. */
function Check({ state, title, children }: { state: keyof typeof MARKS; title: string; children?: ComponentChildren }) {
  return (
    <li class="row mail-check">
      <span class="mail-mark" data-state={state} aria-hidden="true">
        {state === "ok" ? <CheckIcon /> : state === "attention" ? "!" : null}
      </span>
      <div class="row-text">
        <strong>
          <span class="visually-hidden">{t(MARKS[state])} </span>
          {title}
        </strong>
        {children && <span class="hint">{children}</span>}
      </div>
    </li>
  );
}

// The domains.

function DomainCards({
  data,
  go,
  onChanged,
  onNotice,
}: {
  data: Domains;
  go: (place: Place) => void;
  onChanged: () => Promise<void>;
  onNotice: (notice: string) => void;
}) {
  if (data.server === null) {
    return (
      <section class="settings-card">
        <h2>{t("mailSettings.startTitle")}</h2>
        <p>{t("mailSettings.noServer")}</p>
      </section>
    );
  }
  const main = data.domains.find((domain) => domain.main);
  const none = data.domains.length === 0;
  return (
    <>
      {data.domains.map((domain) => (
        <DomainCard
          key={domain.name}
          domain={domain}
          only={data.domains.filter((each) => each.on).length < 2}
          go={go}
          onChanged={onChanged}
          onNotice={onNotice}
        />
      ))}
      {main && <TestCard domain={main.name} onSent={onChanged} />}
      <section class="settings-card">
        <h2>{t(none ? "mailSettings.startTitle" : "mailSettings.anotherTitle")}</h2>
        <p>{t(none ? "mailSettings.start" : "mailSettings.another")}</p>
        <div class="form-buttons">
          <button type="button" class={none ? undefined : "secondary"} onClick={() => go({ at: "domain" })}>
            {t("mailSettings.add")}
          </button>
        </div>
      </section>
    </>
  );
}

function DomainCard({
  domain,
  only,
  go,
  onChanged,
  onNotice,
}: {
  domain: Domain;
  /** Whether it's the only one that's on. */
  only: boolean;
  go: (place: Place) => void;
  onChanged: () => Promise<void>;
  onNotice: (notice: string) => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const { name } = domain;
  const remove = (
    <button type="button" class="secondary" onClick={() => setRemoving(true)}>
      {t("mailSettings.remove")}
    </button>
  );
  return (
    <section class="settings-card">
      <div class="card-head">
        <h2>{name}</h2>
        {!domain.on && <span class="state">{t("mailSettings.settingUp")}</span>}
      </div>
      {domain.on ? (
        <>
          {domain.main && !only && <p class="hint">{t("mailSettings.newFrom")}</p>}
          <ul class="rows">
            <Check state="ok" title={t("mailSettings.sendingDirectly")}>
              {domain.last_sent_at
                ? t("mailSettings.lastSent", { when: formatMoment(domain.last_sent_at) })
                : t("mailSettings.neverSent")}{" "}
              {domain.waiting === 0
                ? t("mailSettings.nothingWaiting")
                : domain.waiting === 1
                  ? t("mailSettings.waitingOne")
                  : t("mailSettings.waitingMany", { count: formatNumber(domain.waiting) })}
            </Check>
            <RecordsCheck domain={name} />
            <ReceivingCheck domain={name} />
          </ul>
          <div class="form-buttons">
            <button type="button" class="secondary" onClick={() => go({ at: "addresses", domain: name, setup: false })}>
              {t("mailSettings.addresses")}
            </button>
            <button type="button" class="secondary" onClick={() => go({ at: "records", domain: name, setup: false })}>
              {t("mailSettings.seeRecords")}
            </button>
            <button type="button" class="secondary" onClick={() => go({ at: "receiving", domain: name })}>
              {t("mailSettings.receiveButton")}
            </button>
            {!domain.main && (
              <button
                type="button"
                class="secondary"
                onClick={async () => {
                  setError("");
                  try {
                    await api("POST", `${at(name)}/main`);
                    await onChanged();
                  } catch (problem) {
                    setError(problemText(problem));
                  }
                }}
              >
                {t("mailSettings.useForNew")}
              </button>
            )}
            {remove}
          </div>
        </>
      ) : (
        <div class="form-buttons">
          <button type="button" onClick={() => go({ at: "sending", domain: name, setup: true })}>
            {t("mailSettings.finishSetup")}
          </button>
          {remove}
        </div>
      )}
      <p class="error" role="alert">
        {error}
      </p>
      {removing && (
        <RemoveDialog
          domain={name}
          onClose={() => setRemoving(false)}
          onRemoved={async (left) => {
            setRemoving(false);
            if (left && domain.on) onNotice(t("mailSettings.removeLeft", { domain: name }));
            await onChanged();
          }}
        />
      )}
    </section>
  );
}

/** Whether other servers can still check the domain's mail. */
function RecordsCheck({ domain }: { domain: string }) {
  const open = useLoad<OpenDomain>(at(domain));
  if (open.data === null) {
    return open.error ? (
      <Check state="attention" title={t("mailSettings.recordsOk")}>
        {open.error}
      </Check>
    ) : (
      <Check state="waiting" title={t("mailSettings.recordsChecking")} />
    );
  }
  return open.data.records.every((record) => record.seen) ? (
    <Check state="ok" title={t("mailSettings.recordsOk")}>
      {t("mailSettings.recordsOkHint")}
    </Check>
  ) : (
    <Check state="attention" title={t("mailSettings.recordsWrong")}>
      {t("mailSettings.recordsWrongHint")}
    </Check>
  );
}

/** Where the domain's mail goes. */
function ReceivingCheck({ domain }: { domain: string }) {
  const receiving = useLoad<Receiving>(`${at(domain)}/receiving`);
  const data = receiving.data;
  if (data === null) {
    return receiving.error ? null : <Check state="waiting" title={t("mailSettings.recordsChecking")} />;
  }
  if (data.receiving_since) {
    return (
      <Check state={data.seen ? "ok" : "attention"} title={t("mailSettings.receivingHere", { domain })}>
        {data.seen
          ? t("mailSettings.receivingHereHint", { when: formatMoment(data.receiving_since) })
          : t("mailSettings.recordsWrongHint")}
      </Check>
    );
  }
  const first = data.mail_servers[0];
  return (
    <Check
      state="ok"
      title={
        first
          ? t("mailSettings.receivingElsewhere", { domain, service: first.service ?? first.host })
          : t("mailSettings.receivingNowhere", { domain })
      }
    >
      {t("mailSettings.receivingElsewhereHint")}
    </Check>
  );
}

function RemoveDialog({
  domain,
  onClose,
  onRemoved,
}: {
  domain: string;
  onClose: () => void;
  onRemoved: (recordsLeft: boolean) => Promise<void>;
}) {
  // After the DNS host refuses, the domain can go without it.
  const [refused, setRefused] = useState(false);
  return (
    <FormDialog
      title={t("mailSettings.removeTitle", { domain })}
      submit={t(refused ? "mailSettings.removeAnyway" : "mailSettings.remove")}
      danger
      onClose={onClose}
      onSubmit={async () => {
        try {
          const path = refused ? `${at(domain)}?records=keep` : at(domain);
          const removed = await api<{ records_left: boolean }>("DELETE", path);
          await onRemoved(removed.records_left);
        } catch (problem) {
          if (problem instanceof ApiError && problem.status === 502) setRefused(true);
          throw problem;
        }
      }}
    >
      <p>{t("mailSettings.removeBody")}</p>
    </FormDialog>
  );
}

// The steps.

function NameStep({ onAdded, onBack }: { onAdded: (domain: string) => void; onBack: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section class="settings-card">
      <StepTitle>{t("mailSettings.whichTitle")}</StepTitle>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setBusy(true);
          try {
            onAdded((await api<Domain>("POST", "/api/mail/domains", { name })).name);
          } catch (problem) {
            setError(problemText(problem));
            setBusy(false);
          }
        }}
      >
        <label for="mail-domain">{t("mailSettings.domain")}</label>
        <p class="hint">{t("mailSettings.domainHint", { domain: name.trim().toLowerCase() || "example.com" })}</p>
        <input
          id="mail-domain"
          required
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          inputMode="url"
          placeholder="example.com"
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
        <p class="error" role="alert">
          {error}
        </p>
        <div class="form-buttons">
          <button type="submit" disabled={busy}>
            {t("mailSettings.next")}
          </button>
          <button type="button" class="secondary" onClick={onBack}>
            {t("dialog.cancel")}
          </button>
        </div>
      </form>
    </section>
  );
}

function SendingStep({ server, onNext, onBack }: { server: string; onNext: () => void; onBack: () => void }) {
  const sending = useLoad<Sending>("/api/mail/sending");
  const [looking, setLooking] = useState(false);
  const data = sending.data;
  const wanted = `mail.${server}`;
  return (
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
        <button type="button" onClick={onNext}>
          {t("mailSettings.next")}
        </button>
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
        <button type="button" class="secondary" onClick={onBack}>
          {t("dialog.cancel")}
        </button>
      </div>
    </section>
  );
}

const PURPOSES = { spf: "mailSettings.spf", dkim: "mailSettings.dkim", dmarc: "mailSettings.dmarc" } as const;

function RecordsStep({
  domain,
  dnsHost,
  setup,
  onNext,
  onBack,
}: {
  domain: string;
  dnsHost: string | null;
  setup: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const waits = (data: OpenDomain) => data.managed && changed(data) && !seen(data);
  const open = useLoad<OpenDomain>(at(domain), LOOK_AGAIN, waits);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const data = open.data;
  if (data === null) {
    return (
      <section class="settings-card">
        <StepTitle>{t("mailSettings.stepRecords")}</StepTitle>
        <LoadState error={open.error} />
        <div class="form-buttons">
          {open.error && (
            <button type="button" onClick={() => void open.reload()}>
              {t("mailSettings.checkAgain")}
            </button>
          )}
          <button type="button" class="secondary" onClick={onBack}>
            {t("mailSettings.back")}
          </button>
        </div>
      </section>
    );
  }

  async function act(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (problem) {
      setError(problemText(problem));
    } finally {
      setBusy(false);
    }
  }
  const all = seen(data);
  const toChange = data.managed && !changed(data);
  return (
    <section class="settings-card">
      <StepTitle>
        {t(
          toChange
            ? "mailSettings.recordsTitle"
            : data.managed || all
              ? "mailSettings.stepRecords"
              : "mailSettings.recordsByHandTitle",
        )}
      </StepTitle>
      <p>{t("mailSettings.recordsIntro", { domain })}</p>
      {!data.managed && !all && (
        <p>
          {t("mailSettings.recordsByHand", { domain })}{" "}
          {dnsHost && <span class="hint">{t("mailSettings.tokenHint", { host: dnsHost })}</span>}
        </p>
      )}
      <ul class="rows mail-records">
        {data.records.map((record) => (
          <RecordRow key={record.purpose} record={record} managed={data.managed} />
        ))}
      </ul>
      {setup && (
        <p class="hint">
          {data.mail_at
            ? t("mailSettings.onlySending", { domain, service: data.mail_at.service ?? data.mail_at.server })
            : t("mailSettings.onlySendingNowhere", { domain })}
        </p>
      )}
      {waits(data) && <p role="status">{t("mailSettings.changeWaiting")}</p>}
      <p class="error" role="alert">
        {error || open.error}
      </p>
      <div class="form-buttons">
        {toChange ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                open.replace(await api<OpenDomain>("POST", `${at(domain)}/records`));
                // Follows the change until other servers see it.
                window.setTimeout(() => void open.reload(), LOOK_AGAIN / 2);
              })
            }
          >
            {t("mailSettings.changeRecords")}
          </button>
        ) : all && setup ? (
          <button type="button" onClick={onNext}>
            {t("mailSettings.next")}
          </button>
        ) : (
          !all && (
            <button type="button" disabled={busy} onClick={() => void act(open.reload)}>
              {t("mailSettings.checkRecords")}
            </button>
          )
        )}
        <button type="button" class="secondary" onClick={onBack}>
          {t("mailSettings.back")}
        </button>
      </div>
    </section>
  );
}

const seen = (data: OpenDomain) => data.records.every((record) => record.seen);
const changed = (data: OpenDomain) => data.records.every((record) => record.needs === "nothing");

function RecordRow({ record, managed }: { record: DomainRecord; managed: boolean }) {
  const code = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState<"name" | "value" | null>(null);
  const state = record.seen
    ? "mailSettings.there"
    : !managed
      ? "mailSettings.missing"
      : record.needs === "new"
        ? "mailSettings.isNew"
        : record.needs === "change"
          ? "mailSettings.changes"
          : "mailSettings.onItsWay";
  const copy = (what: "name" | "value") => (
    <button
      type="button"
      class="secondary"
      onClick={async () => {
        if (await copyText(record[what], code.current)) setCopied(what);
      }}
    >
      {copied === what ? t("settings.copied") : t(what === "name" ? "mailSettings.copyName" : "mailSettings.copyValue")}
    </button>
  );
  return (
    <li class="row">
      <div class="row-text">
        <strong>{t(PURPOSES[record.purpose])}</strong>
        <span class="hint">{t("mailSettings.recordAt", { name: record.name })}</span>
        <code ref={code}>{record.value}</code>
        {!managed && !record.seen && (
          <div class="row-buttons">
            {copy("name")}
            {copy("value")}
          </div>
        )}
      </div>
      <span class="state">{t(state)}</span>
    </li>
  );
}

function AddressesStep({
  domain,
  me,
  setup,
  onDone,
  onBack,
}: {
  domain: string;
  me: string;
  setup: boolean;
  onDone: () => void;
  onBack: () => void;
}) {
  const path = `${at(domain)}/addresses`;
  const people: Loaded<{ people: Assigned[] }> = useLoad(path);
  const [names, setNames] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);
  const data = people.data;
  return (
    <section class="settings-card">
      <StepTitle>{t("mailSettings.addressesTitle")}</StepTitle>
      <p>{t("mailSettings.addressesIntro")}</p>
      {data === null ? (
        <LoadState error={people.error} />
      ) : (
        <form
          onInput={() => setOutcome(null)}
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setOutcome(null);
            const wanted = data.people.map((one) => ({ id: one.id, name: names[one.id] ?? one.name }));
            try {
              await api("PUT", path, { people: wanted });
              if (setup) return onDone();
              setOutcome({ done: t("mailSettings.saved") });
              await people.reload();
              setNames({});
            } catch (problem) {
              setOutcome({ problem: problemText(problem) });
            }
            setBusy(false);
          }}
        >
          <ul class="rows mail-addresses">
            {data.people.map((one) => (
              <li key={one.id} class="row">
                <span class="avatar small" aria-hidden="true">
                  <Face user={one.id} name={one.display_name} />
                </span>
                <strong>{one.id === me ? t("people.you", { name: one.display_name }) : one.display_name}</strong>
                <span class="mail-own-address">
                  <input
                    aria-label={t("mailSettings.addressOf", { name: one.display_name })}
                    required
                    maxLength={64}
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck={false}
                    value={names[one.id] ?? one.name}
                    onInput={(event) => setNames({ ...names, [one.id]: event.currentTarget.value })}
                  />
                  <span>@{domain}</span>
                </span>
              </li>
            ))}
          </ul>
          <OutcomeLine outcome={outcome} />
          <div class="form-buttons">
            <button type="submit" disabled={busy}>
              {t(setup ? "mailSettings.finish" : "mailSettings.saveAddresses")}
            </button>
            <button type="button" class="secondary" onClick={onBack}>
              {t("mailSettings.back")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// Receiving.

function ReceivingStep({ domain, onBack }: { domain: string; onBack: () => void }) {
  const path = `${at(domain)}/receiving`;
  const receiving = useLoad<Receiving>(path);
  const [arrived, setArrived] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const data = receiving.data;
  if (data === null) {
    return (
      <section class="settings-card">
        <StepTitle>{t("mailSettings.receiveTitle", { domain })}</StepTitle>
        <LoadState error={receiving.error} />
        <div class="form-buttons">
          <button type="button" class="secondary" onClick={onBack}>
            {t("mailSettings.back")}
          </button>
        </div>
      </section>
    );
  }
  const here = data.receiving_since !== null;
  const servers = data.mail_servers.map((server) => server.service ?? server.host);
  const listed = new Intl.ListFormat(undefined, { type: "conjunction" }).format([...new Set(servers)]);
  return (
    <>
      <section class="settings-card">
        <StepTitle>{here ? t("mailSettings.receivingHere", { domain }) : t("mailSettings.receiveTitle", { domain })}</StepTitle>
        {!here && <p>{t("mailSettings.receiveIntro")}</p>}
        <ul class="rows">
          {data.port === null ? (
            <Check state="attention" title={t("mailSettings.notListening")}>
              {data.problem}
            </Check>
          ) : (
            <Check state="ok" title={t("mailSettings.listening")}>
              {data.port === 25
                ? t("mailSettings.listeningOn", { name: data.host })
                : t("mailSettings.devPort", { port: String(data.port) })}
            </Check>
          )}
          {data.port === 25 &&
            (data.forwarded === true ? (
              <Check state="ok" title={t("mailSettings.forwarded")} />
            ) : data.forwarded === false ? (
              <Check state="attention" title={t("mailSettings.notForwarded")}>
                {t("mailSettings.notForwardedHint")} {data.problem ?? ""}
              </Check>
            ) : (
              <Check state="waiting" title={t("mailSettings.forwardWaiting")} />
            ))}
        </ul>
        {here && <p class="hint">{t("mailSettings.receivingHereHint", { when: formatMoment(data.receiving_since!) })}</p>}
      </section>
      <InTestCard domain={domain} onArrived={() => setArrived(true)} />
      <section class="settings-card">
        <h2>{t("mailSettings.recordsNowTitle")}</h2>
        <p>
          {servers.length > 0
            ? t("mailSettings.recordsNow", { domain, servers: listed })
            : t("mailSettings.recordsNone", { domain })}
        </p>
        {!here && (
          <>
            <p class="hint">{t("mailSettings.refusedAfter", { domain })}</p>
            {!data.managed && (
              <>
                <p>{t("mailSettings.mxByHand", { domain })}</p>
                <ul class="rows mail-records">
                  <li class="row">
                    <div class="row-text">
                      <strong>MX</strong>
                      <span class="hint">{t("mailSettings.recordAt", { name: domain })}</span>
                      <code>{t("mailSettings.mxValue", { name: data.host })}</code>
                    </div>
                    <span class="state">{t(data.seen ? "mailSettings.there" : "mailSettings.missing")}</span>
                  </li>
                </ul>
              </>
            )}
            {!arrived && <p class="hint">{t("mailSettings.testFirst")}</p>}
          </>
        )}
        <p class="error" role="alert">
          {error}
        </p>
        <div class="form-buttons">
          {here ? (
            <button type="button" class="secondary" onClick={() => setStopping(true)}>
              {t("mailSettings.stopReceiving")}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !arrived}
              onClick={async () => {
                setError("");
                setBusy(true);
                try {
                  receiving.replace(await api<Receiving>("POST", path));
                } catch (problem) {
                  setError(problemText(problem));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t(data.managed ? "mailSettings.receive" : "mailSettings.checkRecords")}
            </button>
          )}
          <button type="button" class="secondary" onClick={onBack}>
            {t("mailSettings.back")}
          </button>
        </div>
      </section>
      {stopping && (
        <FormDialog
          title={t("mailSettings.stopTitle", { domain })}
          submit={t("mailSettings.stop")}
          danger
          onClose={() => setStopping(false)}
          onSubmit={async () => {
            receiving.replace(await api<Receiving>("DELETE", path));
            setStopping(false);
          }}
        >
          <p>{t(data.managed ? "mailSettings.stopBody" : "mailSettings.stopByHand", { domain })}</p>
        </FormDialog>
      )}
    </>
  );
}

/** An address to send to from elsewhere, and whether the message came. */
function InTestCard({ domain, onArrived }: { domain: string; onArrived: () => void }) {
  const [test, setTest] = useState<TestAddress | null>(null);
  const [arrival, setArrival] = useState<TestArrival["arrived"]>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLElement>(null);

  async function start() {
    setError("");
    setArrival(null);
    setCopied(false);
    try {
      setTest(await api<TestAddress>("POST", `${at(domain)}/receiving/test`));
    } catch (problem) {
      setError(problemText(problem));
    }
  }

  useEffect(() => {
    void start();
  }, [domain]);

  // Looks every few seconds until it comes.
  useEffect(() => {
    if (!test || arrival) return;
    let timer = 0;
    const look = async () => {
      try {
        const found = await api<TestArrival>("GET", `${at(domain)}/receiving/test/${test.token}`);
        if (found.arrived) {
          setArrival(found.arrived);
          onArrived();
          return;
        }
      } catch (problem) {
        setError(problemText(problem));
        return;
      }
      timer = window.setTimeout(look, LOOK_FOR_TEST);
    };
    timer = window.setTimeout(look, LOOK_FOR_TEST);
    return () => clearTimeout(timer);
  }, [test, arrival]);

  return (
    <section class="settings-card">
      <h2>{t("mailSettings.inTestTitle")}</h2>
      <p>{t("mailSettings.inTestIntro")}</p>
      {test && (
        <div class="mail-test-address">
          <code ref={code}>{test.address}</code>
          <button
            type="button"
            class="secondary"
            onClick={async () => {
              if (await copyText(test.address, code.current)) setCopied(true);
            }}
          >
            {copied ? t("settings.copied") : t("mailSettings.copyAddress")}
          </button>
        </div>
      )}
      <div role="status">
        {test && !arrival && !error && <p class="hint">{t("mailSettings.inTestWaiting")}</p>}
        {arrival && (
          <ul class="rows">
            <Check
              state={arrival.verdict === "fail" ? "attention" : "ok"}
              title={t("mailSettings.inTestArrived", { sender: arrival.sender || "?" })}
            >
              {t(
                arrival.verdict === "pass"
                  ? "mailSettings.inTestPassed"
                  : arrival.verdict === "fail"
                    ? "mailSettings.inTestFailed"
                    : "mailSettings.inTestUnknown",
              )}{" "}
              {arrival.encrypted && t("mailSettings.inTestEncrypted")}
            </Check>
          </ul>
        )}
      </div>
      <p class="error" role="alert">
        {error}
      </p>
      {(arrival || error) && (
        <div class="form-buttons">
          <button type="button" class="secondary" onClick={() => void start()}>
            {t("mailSettings.inTestNew")}
          </button>
        </div>
      )}
    </section>
  );
}

// Testing.

const LANDED = { inbox: "mailSettings.inboxHint", spam: "mailSettings.spamHint", nowhere: "mailSettings.nowhereHint" } as const;
type Landed = keyof typeof LANDED;

function TestCard({ domain, onSent }: { domain: string; onSent: () => Promise<void> }) {
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState<Tested | null>(null);
  const [landed, setLanded] = useState<Landed | null>(null);
  const [error, setError] = useState("");
  return (
    <section class="settings-card">
      <h2>{t("mailSettings.testTitle")}</h2>
      <p>{t("mailSettings.testIntro")}</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          setTested(null);
          setLanded(null);
          try {
            setTested(await api<Tested>("POST", `${at(domain)}/test`, { to }));
            void onSent();
          } catch (problem) {
            setError(problemText(problem));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label for="mail-test">{t("mailSettings.testTo")}</label>
        <input
          id="mail-test"
          type="email"
          required
          autocomplete="off"
          value={to}
          onInput={(event) => setTo(event.currentTarget.value)}
        />
        <div class="form-buttons">
          <button type="submit" class="secondary" disabled={busy}>
            {t("mailSettings.testSend")}
          </button>
        </div>
      </form>
      <div role="status">
        {busy && <p class="hint">{t("mailSettings.testSending")}</p>}
        {tested && !tested.taken && <p>{refusal(tested)}</p>}
        {tested?.taken && (
          <>
            <p id="mail-landed">
              {tested.service ? t("mailSettings.testTaken", { service: tested.service }) : t("mailSettings.testTakenBy")}
            </p>
            <div class="form-buttons" role="group" aria-labelledby="mail-landed">
              {(Object.keys(LANDED) as Landed[]).map((where) => (
                <button
                  type="button"
                  key={where}
                  class={landed === where ? "chip switch chosen" : "chip switch"}
                  aria-pressed={landed === where}
                  onClick={() => setLanded(where)}
                >
                  {landed === where && <CheckIcon />}
                  {t(`mailSettings.${where}`)}
                </button>
              ))}
            </div>
            {landed && <p>{t(LANDED[landed])}</p>}
          </>
        )}
      </div>
      <p class="error" role="alert">
        {error}
      </p>
    </section>
  );
}

/** Why a server didn't take a test message. */
function refusal({ why, said = "", later }: Tested): string {
  if (why === "no_server") return t("mailSettings.testNoServer");
  if (why !== "said") return t("mailSettings.testUnreachable");
  return t(later ? "mailSettings.testSaidLater" : "mailSettings.testSaid", { said });
}
