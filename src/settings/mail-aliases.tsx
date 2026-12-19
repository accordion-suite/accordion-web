// Every alias and group address at a domain, and its catch-all, for admins
// (decision 44).

import { useState } from "preact/hooks";

import { api } from "../api.ts";
import { t } from "../i18n.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import type { Group } from "./groups-card.tsx";
import { AliasDialog } from "./mail-addresses-page.tsx";
import { at, StepTitle } from "./mail-parts.tsx";
import { LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

interface DomainAliases {
  aliases: { name: string; person?: string; group?: string }[];
  /** Who gets mail for addresses nobody has, if anyone. */
  catch_all: string | null;
  /** Whether the domain's mail comes here, which a catch-all needs. */
  receiving: boolean;
  limit: number;
}

interface Someone {
  id: string;
  display_name: string;
}

export function AliasesStep({ domain, onBack }: { domain: string; onBack: () => void }) {
  const aliases = useLoad<DomainAliases>(`${at(domain)}/aliases`);
  const people = useLoad<{ people: Someone[] }>(`${at(domain)}/addresses`);
  const groups = useLoad<Group[]>("/api/groups");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setOutcome(null);
    try {
      await work();
      await aliases.reload();
      setOutcome({ done });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  const data = aliases.data;
  const everyone = people.data?.people ?? [];
  const allGroups = groups.data ?? [];
  const holder = (alias: DomainAliases["aliases"][number]) =>
    alias.person
      ? (everyone.find((one) => one.id === alias.person)?.display_name ?? "")
      : t("mailAliases.group", { name: allGroups.find((one) => one.id === alias.group)?.name ?? "" });

  return (
    <section class="settings-card">
      <StepTitle>{t("mailAliases.title", { domain })}</StepTitle>
      <p class="hint">{t("mailAliases.hint")}</p>
      <OutcomeLine outcome={outcome} />
      {data === null ? (
        <LoadState error={aliases.error} />
      ) : (
        <>
          {data.aliases.length === 0 ? (
            <p class="hint">{t("mailAliases.none")}</p>
          ) : (
            <ul class="rows">
              {data.aliases.map((alias) => (
                <li key={alias.name} class="row">
                  <div class="row-text">
                    <strong>
                      {alias.name}@{domain}
                    </strong>
                    <span class="hint">{holder(alias)}</span>
                  </div>
                  <div class="row-buttons">
                    <button type="button" class="secondary" onClick={() => setRemoving(alias.name)}>
                      {t("mailAddresses.remove")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div class="form-buttons">
            <button type="button" onClick={() => setAdding(true)}>
              {t("mailAddresses.add")}
            </button>
          </div>

          <h3>{t("mailAliases.catchAll")}</h3>
          <p class="hint">{t("mailAliases.catchAllHint", { domain })}</p>
          <label for="mail-catch-all">{t("mailAliases.catchAllLabel")}</label>
          <select
            id="mail-catch-all"
            value={data.catch_all ?? ""}
            onChange={(event) => {
              const person = event.currentTarget.value || null;
              const name = everyone.find((one) => one.id === person)?.display_name ?? "";
              void run(
                () => api("PUT", `${at(domain)}/catch-all`, { person }),
                person ? t("mailAliases.catchAllOn", { name, domain }) : t("mailAliases.catchAllOff", { domain }),
              );
            }}
          >
            <option value="">{t("mailAliases.nobody")}</option>
            {everyone.map((one) => (
              <option key={one.id} value={one.id}>
                {one.display_name}
              </option>
            ))}
          </select>
          {data.catch_all && !data.receiving && <p class="hint">{t("mailAliases.notReceiving", { domain })}</p>}
        </>
      )}
      <div class="form-buttons">
        <button type="button" class="secondary" onClick={onBack}>
          {t("mailSettings.back")}
        </button>
      </div>
      {adding && (
        <AliasForDialog
          domain={domain}
          people={everyone}
          groups={allGroups}
          onClose={() => setAdding(false)}
          onAdded={async (address) => {
            setAdding(false);
            await aliases.reload();
            setOutcome({ done: t("mailAddresses.added", { address }) });
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("mailAddresses.removeTitle", { address: `${removing}@${domain}` })}
          body={t("mailAliases.removeBody")}
          confirm={t("mailAddresses.removeConfirm")}
          onConfirm={async () => {
            const name = removing;
            setRemoving(null);
            await run(
              () => api("DELETE", `${at(domain)}/aliases/${encodeURIComponent(name)}`),
              t("mailAddresses.removed", { address: `${name}@${domain}` }),
            );
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

/** Asks for an alias and who it's for: someone, or a group. */
function AliasForDialog({
  domain,
  people,
  groups,
  onAdded,
  onClose,
}: {
  domain: string;
  people: readonly Someone[];
  groups: readonly Group[];
  onAdded: (address: string) => Promise<void>;
  onClose: () => void;
}) {
  const [holder, setHolder] = useState(people[0] ? `person:${people[0].id}` : "");
  return (
    <AliasDialog
      title={t("mailAliases.addTitle")}
      domains={[domain]}
      onClose={onClose}
      onAdd={async (address) => {
        const [kind, id] = holder.split(":");
        const name = address.slice(0, address.lastIndexOf("@"));
        await api("POST", `${at(domain)}/aliases`, kind === "group" ? { name, group: id } : { name, person: id });
        await onAdded(address);
      }}
    >
      <label for="mail-alias-for">{t("mailAliases.for")}</label>
      <select id="mail-alias-for" required value={holder} onChange={(event) => setHolder(event.currentTarget.value)}>
        <optgroup label={t("mailAliases.people")}>
          {people.map((one) => (
            <option key={one.id} value={`person:${one.id}`}>
              {one.display_name}
            </option>
          ))}
        </optgroup>
        {groups.length > 0 && (
          <optgroup label={t("mailAliases.groups")}>
            {groups.map((one) => (
              <option key={one.id} value={`group:${one.id}`}>
                {one.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <p class="hint">{t("mailAliases.forHint")}</p>
    </AliasDialog>
  );
}
