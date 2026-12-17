// Each person's other accounts, such as their Gmail: mail from them comes
// to Mail, each in its own Inbox, and mail written from them goes through
// their own servers.

import { useEffect, useState } from "preact/hooks";

import { formatMoment, formatNumber, t } from "../i18n.ts";
import {
  type Account,
  addAccount,
  changeAccountPassword,
  fetchAccount,
  type Guess,
  guessAccount,
  removeAccount,
  type Servers,
} from "../mail/mail-api.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { useLive } from "../shell/live.ts";
import { SettingsPage } from "./layout.tsx";
import { FormDialog, LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

/** How often the page looks again while mail is on its way. */
const LOOK_AGAIN = 3000;

export function MailAccountsPage() {
  const accounts = useLoad<{ accounts: Account[] }>("/api/mail/accounts", LOOK_AGAIN, (data) =>
    data.accounts.some((account) => account.catching_up || account.fetched_at === null),
  );
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [adding, setAdding] = useState(false);
  const [password, setPassword] = useState<Account | null>(null);
  const [removing, setRemoving] = useState<Account | null>(null);
  useLive("mail.accounts", () => void accounts.reload());

  async function run(work: () => Promise<unknown>, done: string) {
    setOutcome(null);
    try {
      await work();
      await accounts.reload();
      setOutcome({ done });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  const data = accounts.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailAccounts")}>
        <LoadState error={accounts.error} />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title={t("settings.mailAccounts")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailAccounts.title")}</h2>
        <p class="hint">{t("mailAccounts.hint")}</p>
        {data.accounts.length === 0 ? (
          <p class="hint">{t("mailAccounts.none")}</p>
        ) : (
          <ul class="rows">
            {data.accounts.map((account) => (
              <li key={account.id} class="row mail-account">
                <div class="row-text">
                  <strong>{account.address}</strong>
                  <AccountState account={account} />
                </div>
                <div class="row-buttons">
                  {account.signed_out ? (
                    <button type="button" class="secondary" onClick={() => setPassword(account)}>
                      {t("mailAccounts.newPassword")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      class="secondary"
                      onClick={() => void run(() => fetchAccount(account.id), t("mailAccounts.checkingNow"))}
                    >
                      {t("mailAccounts.checkNow")}
                    </button>
                  )}
                  <button type="button" class="secondary" onClick={() => setRemoving(account)}>
                    {t("mailAccounts.remove")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div class="form-buttons">
          <button type="button" onClick={() => setAdding(true)}>
            {t("mailAccounts.add")}
          </button>
        </div>
      </section>
      {adding && (
        <AddDialog
          onClose={() => setAdding(false)}
          onAdded={async (address) => {
            setAdding(false);
            await accounts.reload();
            setOutcome({ done: t("mailAccounts.added", { address }) });
          }}
        />
      )}
      {password && (
        <FormDialog
          title={t("mailAccounts.newPasswordTitle", { address: password.address })}
          submit={t("mailAccounts.savePassword")}
          onClose={() => setPassword(null)}
          onSubmit={async () => {
            const field = document.getElementById("mail-account-new-password") as HTMLInputElement;
            await changeAccountPassword(password.id, field.value);
            const address = password.address;
            setPassword(null);
            await accounts.reload();
            setOutcome({ done: t("mailAccounts.passwordSaved", { address }) });
          }}
        >
          <label for="mail-account-new-password">{t("mailAccounts.password")}</label>
          <input id="mail-account-new-password" type="password" required autocomplete="off" spellcheck={false} />
        </FormDialog>
      )}
      {removing && (
        <ConfirmDialog
          title={t("mailAccounts.removeTitle", { address: removing.address })}
          body={t("mailAccounts.removeBody")}
          confirm={t("mailAccounts.remove")}
          onConfirm={async () => {
            await removeAccount(removing.id);
            const address = removing.address;
            setRemoving(null);
            await accounts.reload();
            setOutcome({ done: t("mailAccounts.removed", { address }) });
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsPage>
  );
}

/** How an account's mail is coming. */
function AccountState({ account }: { account: Account }) {
  const lines: string[] = [];
  if (account.catching_up && account.brought > 0)
    lines.push(t("mailAccounts.bringing", { count: formatNumber(account.brought) }));
  else if (account.fetched_at) lines.push(t("mailAccounts.upToDate", { moment: formatMoment(account.fetched_at) }));
  else if (!account.problem) lines.push(t("mailAccounts.waiting"));
  if (account.too_large > 0) lines.push(t("mailAccounts.tooLarge", { count: account.too_large }));
  return (
    <>
      {account.problem && (
        <span class="error" role="status">
          {account.problem}
        </span>
      )}
      {lines.map((line) => (
        <span class="hint" key={line}>
          {line}
        </span>
      ))}
    </>
  );
}

function AddDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (address: string) => Promise<void> }) {
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [guess, setGuess] = useState<Guess | null>(null);
  const [refused, setRefused] = useState("");
  const [servers, setServers] = useState<Servers | null>(null);
  const [showServers, setShowServers] = useState(false);

  // What Mail makes of the address, a moment after typing stops.
  useEffect(() => {
    const typed = address.trim();
    setRefused("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed)) {
      setGuess(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      guessAccount(typed).then(
        (found) => {
          if (!current) return;
          setGuess(found);
          setServers(found.servers);
          // Without a service Mail knows, its servers need checking.
          if (!found.provider) setShowServers(true);
        },
        (problem) => current && (setGuess(null), setRefused(problemText(problem))),
      );
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [address]);

  const provider = guess?.provider ?? null;
  const field = (key: keyof Servers, label: string, numeric = false) => (
    <>
      <label for={`mail-account-${key}`}>{label}</label>
      <input
        id={`mail-account-${key}`}
        required
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        inputMode={numeric ? "numeric" : undefined}
        value={servers ? String(servers[key]) : ""}
        onInput={(event) => {
          const value = event.currentTarget.value;
          if (servers) setServers({ ...servers, [key]: numeric ? Number(value) || 0 : value });
        }}
      />
    </>
  );

  return (
    <FormDialog
      title={t("mailAccounts.addTitle")}
      submit={t("mailAccounts.add")}
      onClose={onClose}
      onSubmit={async () => {
        if (refused) throw new Error(refused);
        await addAccount(address.trim(), password, showServers ? servers : null);
        await onAdded(address.trim().toLowerCase());
      }}
    >
      <label for="mail-account-address">{t("mailAccounts.address")}</label>
      <input
        id="mail-account-address"
        type="email"
        required
        autocomplete="email"
        autocapitalize="off"
        spellcheck={false}
        placeholder="sam@gmail.com"
        value={address}
        onInput={(event) => setAddress(event.currentTarget.value)}
      />
      {refused && (
        <p class="error" role="alert">
          {refused}
        </p>
      )}
      <label for="mail-account-password">{t("mailAccounts.password")}</label>
      <p class="hint" id="mail-account-password-hint">
        {provider ? t("mailAccounts.passwordFor", { service: provider.name }) : t("mailAccounts.passwordHint")}
        {provider?.app_passwords && (
          <>
            {" "}
            <a href={provider.app_passwords} target="_blank" rel="noreferrer">
              {t("mailAccounts.makePassword")}
            </a>
          </>
        )}
      </p>
      <input
        id="mail-account-password"
        type="password"
        required
        autocomplete="off"
        spellcheck={false}
        aria-describedby="mail-account-password-hint"
        value={password}
        onInput={(event) => setPassword(event.currentTarget.value)}
      />
      {servers && (
        <details class="mail-account-servers" open={showServers} onToggle={(event) => setShowServers(event.currentTarget.open)}>
          <summary>{t("mailAccounts.servers")}</summary>
          <fieldset>
            <legend>{t("mailAccounts.imap")}</legend>
            {field("imap_host", t("mailAccounts.server"))}
            {field("imap_port", t("mailAccounts.port"), true)}
          </fieldset>
          <fieldset>
            <legend>{t("mailAccounts.smtp")}</legend>
            {field("smtp_host", t("mailAccounts.server"))}
            {field("smtp_port", t("mailAccounts.port"), true)}
          </fieldset>
          {field("username", t("mailAccounts.username"))}
        </details>
      )}
    </FormDialog>
  );
}
