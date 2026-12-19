// Each person's addresses here (decision 44): their own, the aliases they
// add, and the groups' addresses and catch-alls that reach them.

import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { addAlias, type Aliases, removeAlias } from "../mail/mail-api.ts";
import { loadDirectory } from "../mail/people.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { useLive } from "../shell/live.ts";
import { SettingsPage } from "./layout.tsx";
import { FormDialog, LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

export function MailAddressesPage() {
  const mine = useLoad<Aliases>("/api/mail/aliases");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  useLive("mail.addresses", () => void mine.reload());

  async function changed(done: string) {
    await mine.reload();
    // The From list in Mail follows.
    void loadDirectory();
    setOutcome({ done });
  }

  const data = mine.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailAddresses")}>
        <LoadState error={mine.error} />
      </SettingsPage>
    );
  }
  const [name, host] = splitAddress(data.address);
  const full = data.aliases.length >= data.limit;
  const shared = data.groups.length > 0 || data.catch_all.length > 0;

  return (
    <SettingsPage title={t("settings.mailAddresses")}>
      <OutcomeLine outcome={outcome} />
      <section class="settings-card">
        <h2>{t("mailAddresses.yours")}</h2>
        <p>
          <strong>{data.address}</strong>
        </p>
        <p class="hint">{t("mailAddresses.tagHint", { example: `${name}+shopping@${host}` })}</p>
      </section>
      <section class="settings-card">
        <h2>{t("mailAddresses.aliases")}</h2>
        <p class="hint">{t("mailAddresses.aliasesHint")}</p>
        {data.domains.length === 0 ? (
          <p class="hint">{t("mailAddresses.noDomain")}</p>
        ) : (
          <>
            {data.aliases.length === 0 ? (
              <p class="hint">{t("mailAddresses.none")}</p>
            ) : (
              <ul class="rows">
                {data.aliases.map((alias) => (
                  <li key={alias} class="row">
                    <div class="row-text">
                      <strong>{alias}</strong>
                    </div>
                    <div class="row-buttons">
                      <button type="button" class="secondary" onClick={() => setRemoving(alias)}>
                        {t("mailAddresses.remove")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {full && <p class="hint">{t("mailAddresses.full", { count: data.limit })}</p>}
            <div class="form-buttons">
              <button type="button" disabled={full} onClick={() => setAdding(true)}>
                {t("mailAddresses.add")}
              </button>
            </div>
          </>
        )}
      </section>
      {shared && (
        <section class="settings-card">
          <h2>{t("mailAddresses.shared")}</h2>
          <ul class="rows">
            {data.groups.map((group) => (
              <li key={group.address} class="row">
                <div class="row-text">
                  <strong>{group.address}</strong>
                  <span class="hint">{t("mailAddresses.groupHint", { group: group.name })}</span>
                </div>
              </li>
            ))}
            {data.catch_all.map((domain) => (
              <li key={domain} class="row">
                <div class="row-text">
                  <strong>{t("mailAddresses.catchAll", { domain })}</strong>
                  <span class="hint">{t("mailAddresses.catchAllHint", { domain })}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {adding && (
        <AliasDialog
          title={t("mailAddresses.addTitle")}
          domains={data.domains}
          onClose={() => setAdding(false)}
          onAdd={async (address) => {
            await addAlias(address);
            setAdding(false);
            await changed(t("mailAddresses.added", { address }));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("mailAddresses.removeTitle", { address: removing })}
          body={t("mailAddresses.removeBody")}
          confirm={t("mailAddresses.removeConfirm")}
          onConfirm={async () => {
            try {
              await removeAlias(removing);
              const address = removing;
              setRemoving(null);
              await changed(t("mailAddresses.removed", { address }));
            } catch (problem) {
              setRemoving(null);
              setOutcome({ problem: problemText(problem) });
            }
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsPage>
  );
}

function splitAddress(address: string): [string, string] {
  const at = address.lastIndexOf("@");
  return [address.slice(0, at), address.slice(at + 1)];
}

/** Asks for an alias: what comes before the @, and which domain it's at.
 * `children` go under the address, such as who it's for. */
export function AliasDialog({
  title,
  domains,
  onAdd,
  onClose,
  children,
}: {
  title: string;
  /** The domains it can be at. */
  domains: readonly string[];
  onAdd: (address: string) => Promise<void>;
  onClose: () => void;
  children?: ComponentChildren;
}) {
  const [domain, setDomain] = useState(domains[0] ?? "");
  return (
    <FormDialog
      title={title}
      submit={t("mailAddresses.add")}
      onClose={onClose}
      onSubmit={async () => {
        const field = document.getElementById("mail-alias-name") as HTMLInputElement;
        await onAdd(`${field.value.trim()}@${domain}`);
      }}
    >
      <label for="mail-alias-name">{t("mailAddresses.addressLabel")}</label>
      <div class="mail-alias-field">
        <input
          id="mail-alias-name"
          required
          autocomplete="off"
          autocapitalize="none"
          spellcheck={false}
          maxLength={64}
          aria-describedby="mail-alias-at"
        />
        {domains.length > 1 ? (
          <select
            id="mail-alias-at"
            aria-label={t("mailAddresses.domainLabel")}
            value={domain}
            onChange={(event) => setDomain(event.currentTarget.value)}
          >
            {domains.map((one) => (
              <option key={one} value={one}>
                @{one}
              </option>
            ))}
          </select>
        ) : (
          <span id="mail-alias-at">@{domain}</span>
        )}
      </div>
      {children}
    </FormDialog>
  );
}
