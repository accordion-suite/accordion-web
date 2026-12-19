// Each person's rules for new mail (decision 44), in the order they run, as
// in Outlook, and the addresses their rules can forward to. An address on
// another server confirms with a code first, as Gmail asks.

import { useEffect, useState } from "preact/hooks";

import { MoreIcon } from "../drive/icons.tsx";
import { formatMoment, t } from "../i18n.ts";
import {
  addForward,
  addRule,
  confirmForward,
  type Forward,
  loadMailboxes,
  type Mailbox,
  type NewRule,
  orderRules,
  removeForward,
  removeRule,
  type Rule,
  type Rules,
  runRule,
  saveRule,
  type Tab,
  TABS,
  undoChange,
} from "../mail/mail-api.ts";
import { ConfirmDialog, problemText } from "../shell/dialog.tsx";
import { useLive } from "../shell/live.ts";
import { Menu, type MenuEntry, type MenuPlace, SEPARATOR } from "../shell/menu.tsx";
import { SettingsPage } from "./layout.tsx";
import { describeThen, describeWhen, emptyRule, TAB_NAMES } from "./mail-rules.ts";
import { FormDialog, LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";

type Editing = { rule: Rule | null; start: NewRule };
type Opened = { kind: "rule"; rule: Rule } | { kind: "forward"; forward: Forward };

export function MailRulesPage() {
  const rules = useLoad<Rules>("/api/mail/rules");
  const [labels, setLabels] = useState<Mailbox[]>([]);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [undo, setUndo] = useState<unknown[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [menu, setMenu] = useState<{ opened: Opened; place: MenuPlace; byKeyboard: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [adding, setAdding] = useState(false);
  const [entering, setEntering] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  useLive("mail.rules", () => void rules.reload());

  useEffect(() => {
    loadMailboxes()
      .then((found) => setLabels(found.mailboxes.filter((one) => one.role === null && !one.account)))
      .catch(() => setLabels([]));
    // Mail's **Make a rule like this** comes here with who it's from.
    const from = new URLSearchParams(location.search).get("from");
    if (from) {
      setEditing({ rule: null, start: emptyRule(from) });
      history.replaceState(history.state, "", location.pathname);
    }
  }, []);

  async function run(work: () => Promise<unknown>, done: string) {
    setOutcome(null);
    setUndo(null);
    try {
      await work();
      await rules.reload();
      setOutcome({ done });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  async function runNow(rule: Rule) {
    setOutcome(null);
    setUndo(null);
    try {
      const ran = await runRule(rule.id);
      setOutcome({
        done:
          ran.matched === 0
            ? t("mailRules.ranNone", { name: rule.name })
            : t("mailRules.ran", { name: rule.name, count: ran.matched }),
      });
      if (ran.matched > 0 && ran.was !== null) setUndo(ran.was);
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    }
  }

  const data = rules.data;
  if (data === null) {
    return (
      <SettingsPage title={t("settings.mailRules")}>
        <LoadState error={rules.error} />
      </SettingsPage>
    );
  }
  const labelName = (id: string) => labels.find((one) => one.id === id)?.name ?? null;

  function move(rule: Rule, by: -1 | 1) {
    const ids = data!.rules.map((one) => one.id).filter((id) => id !== rule.id);
    const at = data!.rules.findIndex((one) => one.id === rule.id);
    ids.splice(at + by, 0, rule.id);
    void run(() => orderRules(ids), t("mailRules.moved", { name: rule.name }));
  }

  function entries(opened: Opened): MenuEntry[] {
    if (opened.kind === "forward") {
      const { forward } = opened;
      return [
        ...(forward.confirmed
          ? []
          : [
              { label: t("mailRules.enterCode"), onSelect: () => setEntering(forward.address) },
              {
                label: t("mailRules.sendAgain"),
                onSelect: () =>
                  void run(() => addForward(forward.address), t("mailRules.codeSent", { address: forward.address })),
              },
              SEPARATOR,
            ]),
        { label: t("mailRules.remove"), onSelect: () => setRemoving(forward.address) },
      ];
    }
    const { rule } = opened;
    const at = data!.rules.findIndex((one) => one.id === rule.id);
    return [
      { label: t("mailRules.edit"), onSelect: () => setEditing({ rule, start: rule }) },
      ...(at > 0 ? [{ label: t("mailRules.moveUp"), onSelect: () => move(rule, -1) }] : []),
      ...(at < data!.rules.length - 1 ? [{ label: t("mailRules.moveDown"), onSelect: () => move(rule, 1) }] : []),
      { label: t("mailRules.run"), onSelect: () => void runNow(rule) },
      SEPARATOR,
      { label: t("mailRules.delete"), onSelect: () => setDeleting(rule) },
    ];
  }

  return (
    <SettingsPage title={t("settings.mailRules")}>
      <OutcomeLine outcome={outcome} />
      {undo && (
        <div class="form-buttons mail-rules-undo">
          <button
            type="button"
            class="secondary"
            onClick={() => {
              const was = undo;
              void run(() => undoChange({ was }), t("mailRules.undone"));
            }}
          >
            {t("mailRules.undo")}
          </button>
        </div>
      )}
      <section class="settings-card">
        <div class="card-head">
          <h2>{t("mailRules.title")}</h2>
          <button type="button" onClick={() => setEditing({ rule: null, start: emptyRule() })}>
            {t("mailRules.new")}
          </button>
        </div>
        <p class="hint">{t("mailRules.hint")}</p>
        {data.rules.length === 0 ? (
          <p class="hint">{t("mailRules.none")}</p>
        ) : (
          <ol class="rows mail-rules">
            {data.rules.map((rule) => (
              <li key={rule.id} class={`row${rule.on ? "" : " off"}`}>
                <div class="row-text">
                  <strong>{rule.name}</strong>
                  <span class="hint">{describeWhen(rule.when)}</span>
                  <span>{describeThen(rule.then, rule.stop, labelName)}</span>
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  class="switch"
                  aria-label={rule.name}
                  checked={rule.on}
                  onChange={() =>
                    void run(
                      () => saveRule(rule.id, { ...rule, on: !rule.on }),
                      t(rule.on ? "mailRules.turnedOff" : "mailRules.turnedOn", { name: rule.name }),
                    )
                  }
                />
                <button
                  type="button"
                  class="icon-button"
                  aria-label={t("mailRules.actionsFor", { name: rule.name })}
                  aria-haspopup="menu"
                  aria-expanded={menu?.opened.kind === "rule" && menu.opened.rule.id === rule.id}
                  onClick={(event) =>
                    setMenu({
                      opened: { kind: "rule", rule },
                      place: { under: event.currentTarget },
                      byKeyboard: event.detail === 0,
                    })
                  }
                >
                  <MoreIcon />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section class="settings-card">
        <div class="card-head">
          <h2>{t("mailRules.forwardsTitle")}</h2>
          <button type="button" class="secondary" onClick={() => setAdding(true)}>
            {t("mailRules.addForward")}
          </button>
        </div>
        <p class="hint">{t("mailRules.forwardsHint")}</p>
        {data.forwards.length === 0 ? (
          <p class="hint">{t("mailRules.noForwards")}</p>
        ) : (
          <ul class="rows">
            {data.forwards.map((forward) => (
              <li key={forward.address} class="row">
                <div class="row-text">
                  <strong>{forward.address}</strong>
                  <span class="hint">
                    {forward.confirmed || forward.asked_at === null
                      ? t("mailRules.confirmed")
                      : t("mailRules.waiting", { when: formatMoment(forward.asked_at) })}
                  </span>
                </div>
                {!forward.confirmed && (
                  <button type="button" class="secondary" onClick={() => setEntering(forward.address)}>
                    {t("mailRules.enterCode")}
                  </button>
                )}
                <button
                  type="button"
                  class="icon-button"
                  aria-label={t("mailRules.forwardActions", { address: forward.address })}
                  aria-haspopup="menu"
                  aria-expanded={menu?.opened.kind === "forward" && menu.opened.forward.address === forward.address}
                  onClick={(event) =>
                    setMenu({
                      opened: { kind: "forward", forward },
                      place: { under: event.currentTarget },
                      byKeyboard: event.detail === 0,
                    })
                  }
                >
                  <MoreIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {menu && (
        <Menu
          label={
            menu.opened.kind === "rule"
              ? t("mailRules.actionsFor", { name: menu.opened.rule.name })
              : t("mailRules.forwardActions", { address: menu.opened.forward.address })
          }
          entries={entries(menu.opened)}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          align="end"
          onClose={() => setMenu(null)}
        />
      )}
      {editing && (
        <RuleDialog
          editing={editing}
          labels={labels}
          forwards={data.forwards.filter((one) => one.confirmed).map((one) => one.address)}
          onSave={async (rule) => {
            const saved = editing.rule ? await saveRule(editing.rule.id, rule) : await addRule(rule);
            setEditing(null);
            await run(async () => {}, t(editing.rule ? "mailRules.saved" : "mailRules.made", { name: saved.name }));
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t("mailRules.deleteTitle", { name: deleting.name })}
          body={t("mailRules.deleteBody")}
          confirm={t("mailRules.delete")}
          onConfirm={async () => {
            await removeRule(deleting.id);
            setDeleting(null);
            await run(async () => {}, t("mailRules.deleted", { name: deleting.name }));
          }}
          onClose={() => setDeleting(null)}
        />
      )}
      {adding && (
        <FormDialog
          title={t("mailRules.addForwardTitle")}
          submit={t("mailRules.add")}
          onClose={() => setAdding(false)}
          onSubmit={async () => {
            const field = document.getElementById("mail-forward-address") as HTMLInputElement;
            const forward = await addForward(field.value.trim());
            setAdding(false);
            await run(
              async () => {},
              forward.confirmed
                ? t("mailRules.added", { address: forward.address })
                : t("mailRules.codeSent", { address: forward.address }),
            );
            if (!forward.confirmed) setEntering(forward.address);
          }}
        >
          <label for="mail-forward-address">{t("mailRules.addressLabel")}</label>
          <input
            id="mail-forward-address"
            type="email"
            required
            autocomplete="off"
            autocapitalize="none"
            spellcheck={false}
            aria-describedby="mail-forward-hint"
          />
          <p class="hint" id="mail-forward-hint">
            {t("mailRules.addForwardHint")}
          </p>
        </FormDialog>
      )}
      {entering && (
        <FormDialog
          title={t("mailRules.codeTitle")}
          submit={t("mailRules.confirm")}
          onClose={() => setEntering(null)}
          onSubmit={async () => {
            const field = document.getElementById("mail-forward-code") as HTMLInputElement;
            await confirmForward(entering, field.value);
            const address = entering;
            setEntering(null);
            await run(async () => {}, t("mailRules.confirmedDone", { address }));
          }}
        >
          <label for="mail-forward-code">{t("mailRules.codeLabel", { address: entering })}</label>
          <input
            id="mail-forward-code"
            required
            inputMode="numeric"
            autocomplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={16}
          />
        </FormDialog>
      )}
      {removing && (
        <ConfirmDialog
          title={t("mailRules.removeTitle", { address: removing })}
          body={t("mailRules.removeBody")}
          confirm={t("mailRules.remove")}
          onConfirm={async () => {
            await removeForward(removing);
            const address = removing;
            setRemoving(null);
            await run(async () => {}, t("mailRules.removed", { address }));
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsPage>
  );
}

/** Asks for a rule: its name, which messages it's for, and what it does. */
function RuleDialog({
  editing,
  labels,
  forwards,
  onSave,
  onClose,
}: {
  editing: Editing;
  labels: readonly Mailbox[];
  /** The confirmed addresses it can forward to. */
  forwards: readonly string[];
  onSave: (rule: NewRule) => Promise<void>;
  onClose: () => void;
}) {
  const [rule, setRule] = useState<NewRule>(() => structuredClone(editing.start));
  const when = <K extends keyof NewRule["when"]>(key: K, value: NewRule["when"][K]) =>
    setRule((now) => ({ ...now, when: { ...now.when, [key]: value } }));
  const then = <K extends keyof NewRule["then"]>(key: K, value: NewRule["then"][K]) =>
    setRule((now) => ({ ...now, then: { ...now.then, [key]: value } }));
  // A forward that's gone from the list still shows, so saving keeps it.
  const forwardChoices = rule.then.forward && !forwards.includes(rule.then.forward) ? [rule.then.forward, ...forwards] : forwards;

  const text = (key: "from" | "to" | "subject" | "words" | "without", label: string, hint?: string) => (
    <>
      <label for={`mail-rule-${key}`}>{label}</label>
      <input
        id={`mail-rule-${key}`}
        autocomplete="off"
        maxLength={1000}
        value={rule.when[key]}
        aria-describedby={hint ? `mail-rule-${key}-hint` : undefined}
        onInput={(event) => when(key, event.currentTarget.value)}
      />
      {hint && (
        <p class="hint" id={`mail-rule-${key}-hint`}>
          {hint}
        </p>
      )}
    </>
  );
  const check = (key: "archive" | "read" | "star" | "trash" | "not_spam", label: string, hint?: string) => (
    <label class="choice">
      <input type="checkbox" checked={rule.then[key]} onChange={(event) => then(key, event.currentTarget.checked)} />
      <span class="choice-text">
        {label}
        {hint && <span class="hint">{hint}</span>}
      </span>
    </label>
  );

  return (
    <FormDialog
      title={editing.rule ? t("mailRules.editTitle") : t("mailRules.newTitle")}
      submit={editing.rule ? t("mailRules.save") : t("mailRules.make")}
      onClose={onClose}
      onSubmit={() => onSave(rule)}
    >
      <label for="mail-rule-name">{t("mailRules.nameLabel")}</label>
      <input
        id="mail-rule-name"
        required
        autocomplete="off"
        maxLength={100}
        value={rule.name}
        onInput={(event) => {
          const name = event.currentTarget.value;
          setRule((now) => ({ ...now, name }));
        }}
      />
      <fieldset class="choices mail-rule-part">
        <legend>{t("mailRules.whenTitle")}</legend>
        <p class="hint">{t("mailRules.whenHint")}</p>
        {text("from", t("mailRules.fromLabel"), t("mailRules.fromHint"))}
        {text("to", t("mailRules.toLabel"))}
        {text("subject", t("mailRules.subjectLabel"))}
        {text("words", t("mailRules.wordsLabel"))}
        {text("without", t("mailRules.withoutLabel"))}
        <label class="choice">
          <input type="checkbox" checked={rule.when.files} onChange={(event) => when("files", event.currentTarget.checked)} />
          {t("mailRules.filesLabel")}
        </label>
      </fieldset>
      <fieldset class="choices mail-rule-part">
        <legend>{t("mailRules.thenTitle")}</legend>
        {check("not_spam", t("mailRules.notSpamLabel"), t("mailRules.notSpamHint"))}
        <label for="mail-rule-label">{t("mailRules.labelLabel")}</label>
        <select
          id="mail-rule-label"
          value={rule.then.label ?? ""}
          onChange={(event) => then("label", event.currentTarget.value || null)}
        >
          <option value="">{t("mailRules.noLabel")}</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
        <label for="mail-rule-tab">{t("mailRules.tabLabel")}</label>
        <select
          id="mail-rule-tab"
          value={rule.then.tab ?? ""}
          onChange={(event) => then("tab", (event.currentTarget.value || null) as Tab | null)}
        >
          <option value="">{t("mailRules.noTab")}</option>
          {TABS.map((tab) => (
            <option key={tab} value={tab}>
              {t(TAB_NAMES[tab])}
            </option>
          ))}
        </select>
        {check("archive", t("mailRules.archiveLabel"))}
        {check("read", t("mailRules.readLabel"))}
        {check("star", t("mailRules.starLabel"))}
        {check("trash", t("mailRules.trashLabel"))}
        {forwardChoices.length === 0 ? (
          <p class="hint">{t("mailRules.forwardNone")}</p>
        ) : (
          <>
            <label for="mail-rule-forward">{t("mailRules.forwardLabel")}</label>
            <select
              id="mail-rule-forward"
              value={rule.then.forward ?? ""}
              aria-describedby="mail-rule-forward-hint"
              onChange={(event) => then("forward", event.currentTarget.value || null)}
            >
              <option value="">{t("mailRules.noForward")}</option>
              {forwardChoices.map((address) => (
                <option key={address} value={address}>
                  {address}
                </option>
              ))}
            </select>
            <p class="hint" id="mail-rule-forward-hint">
              {t("mailRules.forwardHint")}
            </p>
          </>
        )}
      </fieldset>
      <label class="choice mail-rule-stop">
        <input
          type="checkbox"
          checked={rule.stop}
          onChange={(event) => {
            const stop = event.currentTarget.checked;
            setRule((now) => ({ ...now, stop }));
          }}
        />
        {t("mailRules.stopLabel")}
      </label>
    </FormDialog>
  );
}
