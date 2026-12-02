// Groups, on the People page (decision 35): named sets of people, such as
// Kids or Parents. Admins make, rename, and delete them, and choose who's
// in them. Everyone is built in, has every account in it, and can't be
// changed.

import { useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { ConfirmDialog } from "../shell/dialog.tsx";
import { Menu, type MenuPlace } from "../shell/menu.tsx";
import { MoreIcon } from "../drive/icons.tsx";
import { FormDialog, LoadState, useLoad } from "./parts.tsx";

export interface Group {
  id: string;
  name: string;
  /** Whether it's the built-in Everyone. */
  everyone: boolean;
  /** Who's in it, by name. */
  members: string[];
  created_at: string;
  /** How many items are shared with it. */
  shared: number;
}

/** Someone who can be in a group. */
export interface GroupPerson {
  id: string;
  display_name: string;
}

type Open =
  { kind: "new" } | { kind: "rename"; group: Group } | { kind: "members"; group: Group } | { kind: "delete"; group: Group };

/** The card of groups. `change` sends a change, asking for the password
 * first if it's needed, and returns null if that was canceled. */
export function GroupsCard({
  people,
  you,
  change,
  onDone,
}: {
  people: GroupPerson[];
  you: string;
  change: <T>(method: string, path: string, body?: unknown) => Promise<T | null>;
  onDone: (message: string) => void;
}) {
  const groups = useLoad<Group[]>("/api/groups");
  const [open, setOpen] = useState<Open | null>(null);
  const [menu, setMenu] = useState<{ group: Group; place: MenuPlace; byKeyboard: boolean } | null>(null);

  const name = (id: string) => {
    const person = people.find((person) => person.id === id);
    if (!person) return null;
    return id === you ? t("people.you", { name: person.display_name }) : person.display_name;
  };
  const names = (group: Group) =>
    group.members
      .map(name)
      .filter((name) => name !== null)
      .join(", ");

  /** Sends a change, then reloads the groups. True when it went through. */
  async function send(method: string, path: string, body?: unknown): Promise<boolean> {
    const result = await change(method, path, body);
    await groups.reload();
    return result !== null;
  }

  return (
    <section class="settings-card">
      <div class="card-head">
        <h2>{t("groups.title")}</h2>
        <button type="button" onClick={() => setOpen({ kind: "new" })}>
          {t("groups.new")}
        </button>
      </div>
      <p class="hint">{t("groups.intro")}</p>
      {groups.data === null ? (
        <LoadState error={groups.error} />
      ) : (
        <ul class="rows">
          {groups.data.map((group) => (
            <li key={group.id} class="row">
              <span class="avatar small group-avatar" aria-hidden="true">
                <GroupIcon />
              </span>
              <div class="row-text">
                <strong>{group.name}</strong>
                <span class="hint">
                  {group.everyone ? t("groups.everyoneHint") : t("groups.count", { count: group.members.length })}
                </span>
                {!group.everyone && group.members.length > 0 && <span>{names(group)}</span>}
              </div>
              {!group.everyone && (
                <button
                  type="button"
                  class="icon-button"
                  aria-label={t("groups.actionsFor", { name: group.name })}
                  aria-haspopup="menu"
                  aria-expanded={menu?.group.id === group.id}
                  onClick={(event) => setMenu({ group, place: { under: event.currentTarget }, byKeyboard: event.detail === 0 })}
                >
                  <MoreIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {menu && (
        <Menu
          label={t("groups.actionsFor", { name: menu.group.name })}
          entries={[
            { label: t("groups.chooseMembers"), onSelect: () => setOpen({ kind: "members", group: menu.group }) },
            { label: t("groups.rename"), onSelect: () => setOpen({ kind: "rename", group: menu.group }) },
            { label: t("groups.delete"), onSelect: () => setOpen({ kind: "delete", group: menu.group }) },
          ]}
          place={menu.place}
          byKeyboard={menu.byKeyboard}
          align="end"
          onClose={() => setMenu(null)}
        />
      )}
      {open?.kind === "new" && (
        <GroupDialog
          title={t("groups.newTitle")}
          submit={t("groups.make")}
          people={people}
          you={you}
          onSave={async (name, members) => {
            if (await send("POST", "/api/groups", { name, members })) {
              setOpen(null);
              onDone(t("groups.made", { name: name.trim() }));
            }
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "members" && (
        <GroupDialog
          title={t("groups.membersTitle", { name: open.group.name })}
          submit={t("groups.saveMembers")}
          people={people}
          you={you}
          group={open.group}
          onSave={async (_name, members) => {
            if (await send("PUT", `/api/groups/${open.group.id}/members`, { members })) setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "rename" && (
        <RenameGroupDialog
          group={open.group}
          onRename={async (name) => {
            if (await send("PUT", `/api/groups/${open.group.id}/name`, { name })) setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "delete" && (
        <ConfirmDialog
          title={t("groups.deleteTitle", { name: open.group.name })}
          body={open.group.shared > 0 ? t("groups.deleteBodyShared", { count: open.group.shared }) : t("groups.deleteBody")}
          confirm={t("groups.deleteButton")}
          onConfirm={async () => {
            if (await send("DELETE", `/api/groups/${open.group.id}`)) {
              onDone(t("groups.deleted", { name: open.group.name }));
            }
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

/** Makes a group, with its name and members, or changes who's in one. */
function GroupDialog({
  title,
  submit,
  people,
  you,
  group,
  onSave,
  onClose,
}: {
  title: string;
  submit: string;
  people: GroupPerson[];
  you: string;
  /** The group whose members are being chosen, or none for a new group. */
  group?: Group;
  onSave: (name: string, members: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set(group?.members ?? []));
  return (
    <FormDialog title={title} submit={submit} onSubmit={() => onSave(name, [...chosen])} onClose={onClose}>
      {!group && (
        <>
          <label for="group-name">{t("groups.name")}</label>
          <p class="hint">{t("groups.nameHint")}</p>
          <input
            id="group-name"
            maxLength={50}
            required
            autofocus
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
          />
        </>
      )}
      <fieldset class="choices">
        <legend>{t("groups.members")}</legend>
        {people.map((person) => (
          <label class="choice" key={person.id}>
            <input
              type="checkbox"
              checked={chosen.has(person.id)}
              onChange={(event) => {
                const next = new Set(chosen);
                if (event.currentTarget.checked) next.add(person.id);
                else next.delete(person.id);
                setChosen(next);
              }}
            />
            <span class="choice-text">
              <strong>{person.id === you ? t("people.you", { name: person.display_name }) : person.display_name}</strong>
            </span>
          </label>
        ))}
      </fieldset>
    </FormDialog>
  );
}

function RenameGroupDialog({
  group,
  onRename,
  onClose,
}: {
  group: Group;
  onRename: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(group.name);
  return (
    <FormDialog
      title={t("groups.renameTitle", { name: group.name })}
      submit={t("groups.saveName")}
      onSubmit={() => onRename(name)}
      onClose={onClose}
    >
      <label for="rename-group">{t("groups.name")}</label>
      <input
        id="rename-group"
        maxLength={50}
        required
        autofocus
        value={name}
        onInput={(event) => setName(event.currentTarget.value)}
      />
    </FormDialog>
  );
}

/** Two people, for a group's row. */
function GroupIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c0-3.2 2.5-5.5 5.5-5.5s5.5 2.3 5.5 5.5" />
      <circle cx="16.5" cy="9" r="2.6" />
      <path d="M15.5 13.7c2.8-.4 5 1.7 5 4.8" />
    </svg>
  );
}
