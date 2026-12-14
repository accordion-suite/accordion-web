// Drive's dialogs: naming a new folder or renaming, choosing where to move
// to or a folder to search in, choosing what an upload does to items with
// its names, a file's versions, and sharing.

import type { ComponentChildren, Ref, TargetedSubmitEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { ApiError, api } from "../api.ts";
import { formatDate, formatList, formatSize, type MessageKey, t } from "../i18n.ts";
import { GroupIcon } from "../settings/icons.tsx";
import { Face } from "../shell/avatar.tsx";
import { ConfirmDialog, Dialog, problemText as message } from "../shell/dialog.tsx";
import type { Child } from "./folder-upload.ts";
import {
  FOLDER_COLORS,
  type FolderColor,
  type GroupShareEntry,
  type Item,
  type ShareEntry,
  canShare,
  levelKey,
  shareLevels,
} from "./item.ts";
import { ItemIcon } from "./icons.tsx";
import { LinksSection } from "./links.tsx";
import { isDocument } from "./open-with-docs.tsx";
import { type Access, type GroupAccess, groupsWith, pathTo, whoHasAccess } from "./store.ts";
import { keptFor, useRetention } from "./retention.ts";
import { extensionChange, freeName, stemLength } from "./names.ts";
import { type Consent, type Person as Leaving, askToMove, everyone, moveWithConsent } from "./move-check.tsx";
import { folderName, isAppPlace, loadPlaces } from "./places.ts";
import { itemLink, type OfferEntry, type RequestEntry } from "./transfers.tsx";

/** Asks for a name, such as for a new folder. `onSubmit` throws to show a
 * problem, such as a name that's taken, and leaves the dialog open. */
export function NameDialog({
  title,
  submit,
  initial = "",
  file = false,
  askExtension = false,
  children,
  onSubmit,
  onClose,
}: {
  title: string;
  submit: string;
  initial?: string;
  /** Selects only the part before the extension. */
  file?: boolean;
  /** Asks before removing or changing the extension `initial` has, since
   * the file might then open in a different app. */
  askExtension?: boolean;
  /** More choices, under the name box. */
  children?: ComponentChildren;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<ReturnType<typeof extensionChange>>(null);
  const input = useRef<HTMLInputElement>(null);
  const keep = useRef<HTMLButtonElement>(null);

  // Runs again after the question, so the name box has focus once more.
  useEffect(() => {
    if (asking) {
      keep.current?.focus();
      return;
    }
    input.current?.focus();
    input.current?.setSelectionRange(0, file ? stemLength(name) : name.length);
  }, [asking]);

  async function save(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("drive.nameNeeded"));
      return;
    }
    const change = askExtension ? extensionChange(initial, name.trim()) : null;
    if (change) {
      setError("");
      setAsking(change);
      return;
    }
    await finish();
  }

  async function finish() {
    setBusy(true);
    setError("");
    try {
      await onSubmit(name.trim());
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
      setAsking(null);
    }
  }

  if (asking) {
    const { kind, before, after } = asking;
    return (
      <Dialog title={title} onClose={onClose}>
        <p>
          {kind === "removed"
            ? t("drive.extensionRemoveAsk", { name: name.trim(), before })
            : t("drive.extensionChangeAsk", { before, after })}
        </p>
        <p>{t("drive.extensionHelp")}</p>
        <div class="dialog-buttons">
          <button type="button" disabled={busy} onClick={finish}>
            {kind === "removed" ? t("drive.extensionRemove", { before }) : t("drive.extensionUse", { after })}
          </button>
          {/* Focus starts on the choice that keeps the file opening as it
              did. It puts the old extension back in place of the new one,
              or at the end if there's none, then goes back to the name box,
              so nothing is renamed until it's checked. */}
          <button
            ref={keep}
            type="button"
            class="secondary"
            disabled={busy}
            onClick={() => {
              const typed = name.trim();
              setName((kind === "changed" ? typed.slice(0, stemLength(typed)) : typed) + before);
              setAsking(null);
            }}
          >
            {t("drive.extensionKeep", { before })}
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <label for="item-name">{t("drive.name")}</label>
        <input
          ref={input}
          id="item-name"
          value={name}
          maxLength={255}
          autocomplete="off"
          aria-describedby="item-name-error"
          onInput={(event) => setName(event.currentTarget.value)}
        />
        <p id="item-name-error" class="error" role="alert">
          {error}
        </p>
        {children}
        <div class="dialog-buttons">
          <button type="submit" disabled={busy}>
            {submit}
          </button>
          <button type="button" class="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asks whether uploads replace the items that have their names, or keep
 * both, as Google Drive's upload options do. */
export function ClashDialog({
  clashes,
  onChoose,
  onClose,
}: {
  clashes: readonly Child[];
  onChoose: (replace: boolean) => void;
  onClose: () => void;
}) {
  const first = clashes[0]!;
  const files = clashes.filter((child) => child.kind === "file").length;
  const folders = clashes.length - files;
  const taken = new Set(clashes.map((child) => child.name));
  const said =
    clashes.length > 1
      ? t("drive.clashMany", { count: clashes.length })
      : t(first.kind === "file" ? "drive.clashFile" : "drive.clashFolder", { name: first.name });

  return (
    <Dialog title={t("drive.clashTitle")} onClose={onClose}>
      <p>{said}</p>
      {files > 0 && <p>{t("drive.replaceFiles", { count: files })}</p>}
      {folders > 0 && <p>{t("drive.replaceFolders", { count: folders })}</p>}
      <p>{t("drive.keepBothHelp", { example: freeName(first.name, taken) })}</p>
      <div class="dialog-buttons">
        <button type="button" onClick={() => onChoose(true)}>
          {t("drive.replace")}
        </button>
        {/* Focus starts on the choice that changes nothing that's there. */}
        <button type="button" class="secondary" autofocus onClick={() => onChoose(false)}>
          {t("drive.keepBoth")}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

interface Place {
  folder: Item;
  parent: Item | null;
  folders: Item[];
  /** At one of the reader's top folders: their others, such as Notes from
   * My Drive (decision 32). */
  others: Item[];
}

/** The reader's top folders other than `folder`, when it's one of theirs. */
async function otherTops(folder: Item): Promise<Item[]> {
  if (folder.parent !== null || folder.access !== "owner") return [];
  const places = await loadPlaces().catch(() => []);
  const wanted = [
    ...(isAppPlace(folder) ? ["drive"] : []),
    ...places.filter((place) => place.id !== null && place.id !== folder.id).map((place) => place.place),
  ];
  return Promise.all(wanted.map((place) => api<Item>("GET", `/api/drive/places/${place}`)));
}

/** The folder `id` is in, or null if the reader can't open it, such as
 * above a folder someone shared with them. */
async function parentOf(folder: Item): Promise<Item | null> {
  if (folder.parent === null) return null;
  try {
    return await api<Item>("GET", `/api/drive/items/${folder.parent}`);
  } catch (problem) {
    if (problem instanceof ApiError && problem.status === 404) return null;
    throw problem;
  }
}

/** A folder to browse. Without `elsewhere`, the reader's other top folders
 * aren't offered, so they stay in My Drive. */
async function place(id: string | null, moving: ReadonlySet<string>, elsewhere = true): Promise<Place> {
  const folder = await api<Item>("GET", id === null ? "/api/drive/top" : `/api/drive/items/${id}`);
  const [parent, children, others] = await Promise.all([
    parentOf(folder),
    api<Item[]>("GET", `/api/drive/items/${folder.id}/children`),
    elsewhere ? otherTops(folder) : [],
  ]);
  const collator = new Intl.Collator(undefined, { numeric: true });
  // A folder can't move into itself, so the folders being moved aren't
  // offered.
  const folders = children
    .filter((child) => child.kind === "folder" && !moving.has(child.id))
    .sort((a, b) => collator.compare(a.name, b.name));
  return { folder, parent, folders, others };
}

/** Lets the reader browse to a folder, then moves `items` into it. Items
 * can only move within their owner's storage, so for someone else's items
 * it starts in the folder they're in. */
export function MoveDialog({
  items,
  onMoved,
  onClose,
}: {
  items: readonly Item[];
  /** With the folder's name and ID, what the reader agreed to, and who
   * can't open the items anymore. */
  onMoved: (to: string, id: string, consent: Consent, lost: Leaving[]) => void;
  onClose: () => void;
}) {
  const moving = new Set(items.map((item) => item.id));
  const first = items[0]!;
  const [at, setAt] = useState<string | null>(first.access === "owner" ? null : first.parent);
  const [shown, setShown] = useState<Place | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const location = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setError("");
    place(at, moving).then(setShown, (problem) => setError(message(problem)));
  }, [at]);

  const name = folderName;
  const here = shown?.folder;
  // Moving to where everything already is would change nothing.
  const already = here !== undefined && items.every((item) => item.parent === here.id);

  async function move() {
    if (!here) return;
    setBusy(true);
    setError("");
    try {
      // Moving where more people can open them asks first.
      const consent = await askToMove(items, { id: here.id, name: name(here) });
      if (!consent) {
        setBusy(false);
        return;
      }
      const lost: Leaving[][] = [];
      for (const item of items) {
        if (item.parent !== here.id) {
          const gone = await moveWithConsent(item, { parent: here.id }, consent, name(here));
          if (!gone) {
            setBusy(false);
            return;
          }
          lost.push(gone);
        }
      }
      onMoved(name(here), here.id, consent, everyone(lost));
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  function open(id: string) {
    setAt(id);
    // The button that was selected goes away with its list, so focus moves
    // to the new folder's name, which screen readers then read out.
    location.current?.focus();
  }

  const title =
    items.length === 1 ? t("drive.moveOne", { name: items[0]!.name }) : t("drive.moveMany", { count: items.length });

  return (
    <Dialog title={title} onClose={onClose}>
      <FolderBrowser shown={shown} error={error} heading={location} name={name} open={open} />
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" disabled={busy || !shown || already} onClick={move}>
          {shown ? t("drive.moveHere", { name: name(shown.folder) }) : t("drive.move")}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

/** A folder's name, and the folders in it to open, for choosing one. */
function FolderBrowser({
  shown,
  error,
  heading,
  name,
  open,
}: {
  shown: Place | null;
  error: string;
  heading: Ref<HTMLHeadingElement>;
  name: (folder: Item) => string;
  open: (id: string) => void;
}) {
  if (!shown) return !error ? <p class="loading">{t("shell.loading")}</p> : null;
  return (
    <>
      <h3 ref={heading} tabIndex={-1} class="move-location">
        {name(shown.folder)}
      </h3>
      {shown.parent && (
        <button type="button" class="link" onClick={() => open(shown.parent!.id)}>
          {t("drive.up", { name: name(shown.parent) })}
        </button>
      )}
      {shown.folders.length === 0 ? (
        <p class="hint">{t("drive.noSubfolders")}</p>
      ) : (
        <ul class="move-folders" aria-label={t("drive.foldersIn", { name: name(shown.folder) })}>
          {shown.folders.map((folder) => (
            <li key={folder.id}>
              <button type="button" class="link" onClick={() => open(folder.id)}>
                {folder.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.others.length > 0 && <p class="hint">{t("drive.otherPlaces")}</p>}
      {shown.others.length > 0 && (
        <ul class="move-folders" aria-label={t("drive.otherPlaces")}>
          {shown.others.map((top) => (
            <li key={top.id}>
              <button type="button" class="link" onClick={() => open(top.id)}>
                {name(top)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Lets the reader browse to one of their folders, for a search to look
 * in it and the folders inside it. */
export function ChooseFolderDialog({
  onChosen,
  onClose,
}: {
  onChosen: (id: string, name: string) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState<string | null>(null);
  const [shown, setShown] = useState<Place | null>(null);
  const [error, setError] = useState("");
  const location = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setError("");
    place(at, new Set()).then(setShown, (problem) => setError(message(problem)));
  }, [at]);

  const name = folderName;

  function open(id: string) {
    setAt(id);
    location.current?.focus();
  }

  return (
    <Dialog title={t("search.chooseFolder")} onClose={onClose}>
      <FolderBrowser shown={shown} error={error} heading={location} name={name} open={open} />
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" disabled={!shown} onClick={() => shown && onChosen(shown.folder.id, name(shown.folder))}>
          {shown ? t("search.searchIn", { name: name(shown.folder) }) : t("search.search")}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

/** Lets the reader browse My Drive to one of their folders, for a shortcut
 * to go in: to add one, or to move one. Shortcuts go only there. */
export function ShortcutFolderDialog({
  title,
  start,
  submit,
  current,
  onChosen,
  onClose,
}: {
  title: string;
  /** The folder to start in, or null for My Drive. */
  start: string | null;
  /** The button's text, with the folder's name. */
  submit: (name: string) => string;
  /** The folder the shortcut is in already, which isn't offered. */
  current?: string;
  /** Adds or moves the shortcut, throwing to say why it couldn't. */
  onChosen: (id: string, name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [at, setAt] = useState<string | null>(start);
  const [shown, setShown] = useState<Place | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const location = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setError("");
    place(at, new Set(), false).then(setShown, (problem) => setError(message(problem)));
  }, [at]);

  const name = folderName;
  const here = shown?.folder;

  function open(id: string) {
    setAt(id);
    location.current?.focus();
  }

  async function choose() {
    if (!here) return;
    setBusy(true);
    setError("");
    try {
      await onChosen(here.id, name(here));
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <FolderBrowser shown={shown} error={error} heading={location} name={name} open={open} />
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" disabled={busy || !here || here.id === current} onClick={choose}>
          {here ? submit(name(here)) : submit(t("drive.myDrive"))}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

/** A saved version of a file, as `/api/drive/items/{id}/versions` lists it. */
export interface Version {
  id: string;
  number: number;
  size: number;
  sha256: string;
  created_at: string;
  /** A named version is kept past the retention period. */
  name: string | null;
  /** Whose changes went into it, in the order they first made them. */
  people: { user: string; display_name: string }[];
}

/** The longest version name, in characters, as core allows. */
export const MAX_VERSION_NAME = 100;

/** A file's saved versions, newest first, to download one or make it the
 * current version again. */
export function VersionsDialog({
  item,
  onRestored,
  onClose,
}: {
  item: Item;
  onRestored: (number: number) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const retention = useRetention();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The version whose name is being edited, and the name so far. */
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    api<Version[]>("GET", `/api/drive/items/${item.id}/versions`).then(setVersions, (problem) =>
      setError(message(problem)),
    );
  }, [item.id]);

  async function saveName(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!naming) return;
    setBusy(true);
    setError("");
    const path = `/api/drive/items/${item.id}/versions/${naming.id}/name`;
    const name = naming.name.trim();
    try {
      const named = name ? await api<Version>("PUT", path, { name }) : await api<Version>("DELETE", path);
      setVersions((list) => list && list.map((version) => (version.id === named.id ? named : version)));
      setNaming(null);
    } catch (problem) {
      setError(message(problem));
    } finally {
      setBusy(false);
    }
  }

  async function restore(version: Version) {
    setBusy(true);
    setError("");
    try {
      await api("POST", `/api/drive/items/${item.id}/versions/${version.id}/restore`);
      onRestored(version.number);
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  const current = versions?.[0];
  return (
    <Dialog
      title={t("drive.versionsOf", { name: item.name })}
      class="versions-dialog"
      // Escape while naming leaves the name as it was, and the dialog open.
      onClose={() => (naming ? setNaming(null) : onClose())}
    >
      {retention && (
        <p class="hint">
          {retention === "unknown"
            ? t("drive.versionsHintUnknown")
            : t("drive.versionsHint", { time: keptFor(retention.version_days) })}
        </p>
      )}
      {versions ? (
        <ul class="versions">
          {versions.map((version) =>
            naming?.id === version.id ? (
              <li key={version.id}>
                <form class="version-naming" onSubmit={saveName}>
                  <label for="version-name">{t("drive.versionNameLabel", { number: version.number })}</label>
                  <input
                    id="version-name"
                    type="text"
                    maxLength={MAX_VERSION_NAME}
                    value={naming.name}
                    autoFocus
                    onInput={(event) => setNaming({ id: version.id, name: event.currentTarget.value })}
                  />
                  <p class="hint">{t("drive.versionNameHint")}</p>
                  <div class="version-naming-buttons">
                    <button type="submit" disabled={busy}>
                      {t("drive.versionNameSave")}
                    </button>
                    <button type="button" class="secondary" onClick={() => setNaming(null)}>
                      {t("dialog.cancel")}
                    </button>
                  </div>
                </form>
              </li>
            ) : (
              <li key={version.id}>
                <div class="version-about">
                  <span class="version-name">
                    {version.name ??
                      (version === current
                        ? t("drive.versionCurrent", { number: version.number })
                        : t("drive.version", { number: version.number }))}
                  </span>
                  <span class="version-detail">
                    {version.name
                      ? t(version === current ? "drive.versionAboutNamedCurrent" : "drive.versionAboutNamed", {
                          number: version.number,
                          date: formatDate(version.created_at),
                          size: formatSize(version.size),
                        })
                      : t("drive.versionAbout", { date: formatDate(version.created_at), size: formatSize(version.size) })}
                  </span>
                  {version.people.length > 0 && (
                    <span class="version-detail version-people">
                      {formatList(version.people.map((person) => person.display_name))}
                    </span>
                  )}
                </div>
                <div class="version-actions">
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy}
                    aria-label={t(version.name ? "drive.renameVersionNamed" : "drive.nameVersionNamed", {
                      number: version.number,
                    })}
                    onClick={() => setNaming({ id: version.id, name: version.name ?? "" })}
                  >
                    {t(version.name ? "drive.renameVersion" : "drive.nameVersion")}
                  </button>
                  <a
                    class="button secondary"
                    href={`/api/drive/items/${item.id}/versions/${version.id}/content`}
                    download={item.name}
                    aria-label={t("drive.downloadVersion", { number: version.number })}
                  >
                    {t("viewer.download")}
                  </a>
                  {/* Restoring what's already current would change nothing. */}
                  {version.sha256 !== current?.sha256 && (
                    <button
                      type="button"
                      class="secondary"
                      disabled={busy}
                      aria-label={t("drive.restoreVersionNamed", { number: version.number })}
                      onClick={() => restore(version)}
                    >
                      {t("drive.restoreVersion")}
                    </button>
                  )}
                </div>
              </li>
            ),
          )}
        </ul>
      ) : (
        !error && <p class="loading">{t("shell.loading")}</p>
      )}
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" onClick={onClose}>
          {t("dialog.close")}
        </button>
      </div>
    </Dialog>
  );
}

/** Someone on the server, as `/api/directory` lists them. */
export interface Person {
  id: string;
  username: string;
  display_name: string;
  you: boolean;
}

/** A group on the server, as `/api/groups` lists them. */
interface ServerGroup {
  id: string;
  name: string;
  everyone: boolean;
  members: string[];
}

/** Who can open an item, to share it with more people or groups, change
 * what each may do, or stop sharing, and its links. The owner and managers
 * share with people and groups, so an editor sees only the links. Only the
 * owner makes managers or changes them. `onClose` says whether anything
 * changed, so lists can show the item as shared. */
export function ShareDialog({ item, onClose }: { item: Item; onClose: (changed: boolean) => void }) {
  const [shares, setShares] = useState<ShareEntry[] | null>(null);
  const [groupShares, setGroupShares] = useState<GroupShareEntry[]>([]);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [groups, setGroups] = useState<ServerGroup[]>([]);
  // People and groups who can open it through a folder above it, which the
  // folder's own sharing changes.
  const [through, setThrough] = useState<Access[]>([]);
  const [throughGroups, setThroughGroups] = useState<GroupAccess[]>([]);
  const [adding, setAdding] = useState("");
  const [level, setLevel] = useState<ShareEntry["level"]>("viewer");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [commentable, setCommentable] = useState(false);
  // The owner's offer of it to someone, waiting for them to accept.
  const [offer, setOffer] = useState<OfferEntry | null>(null);
  const [offering, setOffering] = useState<ShareEntry | null>(null);
  const [requests, setRequests] = useState<RequestEntry[]>([]);
  // The level chosen for each request, by who asked.
  const [requestLevels, setRequestLevels] = useState<Record<string, ShareEntry["level"]>>({});
  const changed = useRef(false);
  const owner = item.access === "owner";
  const manages = canShare(item.access);

  async function load() {
    const [nextShares, nextGroupShares, nextPeople, nextGroups, access, nextOffer, nextRequests] = await Promise.all([
      api<ShareEntry[]>("GET", `/api/drive/items/${item.id}/shares`),
      api<GroupShareEntry[]>("GET", `/api/drive/items/${item.id}/group-shares`),
      people ? Promise.resolve(people) : api<Person[]>("GET", "/api/directory"),
      api<ServerGroup[]>("GET", "/api/groups"),
      pathTo(item).then(whoHasAccess),
      owner ? api<OfferEntry | null>("GET", `/api/drive/items/${item.id}/transfer`) : Promise.resolve(null),
      api<RequestEntry[]>("GET", `/api/drive/items/${item.id}/access-requests`),
    ]);
    setOffer(nextOffer);
    setRequests(nextRequests);
    setShares(nextShares);
    setGroupShares(nextGroupShares);
    setPeople(nextPeople);
    setGroups(nextGroups);
    setThrough(access.people.filter((each) => each.from !== null));
    setThroughGroups(access.groups.filter((each) => each.from !== null));
  }

  useEffect(() => {
    if (!manages) return;
    load().catch((problem) => setError(message(problem)));
    setCommentable(false);
    void isDocument(item).then(setCommentable);
  }, [item.id]);

  /** Runs a change, then lists who has access again. */
  async function change(run: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await run();
      changed.current = true;
      await load();
      setStatus(said);
    } catch (problem) {
      setError(message(problem));
    }
    setBusy(false);
  }

  const you = people?.find((person) => person.you);
  const ownerId = owner ? you?.id : item.owner_id;
  const ownerUsername = people?.find((person) => person.id === ownerId)?.username;
  const sharedWith = new Set(shares?.map((share) => share.user));
  const others = people?.filter((person) => !person.you && person.id !== ownerId && !sharedWith.has(person.id)) ?? [];
  const sharedWithGroups = new Set(groupShares.map((share) => share.group));
  // A group of only the owner gives nobody anything.
  const otherGroups = groups.filter(
    (group) => !sharedWithGroups.has(group.id) && group.members.some((member) => member !== ownerId),
  );
  const allGroups = [...groupShares, ...throughGroups.map((each) => each.share)];
  /** The groups that also give `user` access, for their row. */
  const alsoThrough = (user: string) => groupsWith(user, allGroups);
  const levelName = (value: ShareEntry["level"]) => t(levelKey(value));
  const levels = shareLevels(commentable, undefined, owner);
  /** Whether the reader may change a share at `level`: a manager's is the
   * owner's to change. */
  const changeable = (level: ShareEntry["level"]) => owner || level !== "manager";
  const help = [
    t(item.kind === "folder" ? "share.help" : levels.includes("commenter") ? "share.helpDocument" : "share.helpFile"),
    ...(owner ? [t("share.helpManager"), t(item.kind === "folder" ? "share.storageFolder" : "share.storageFile")] : []),
  ].join(" ");

  function linksChanged() {
    changed.current = true;
  }

  function share(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const [kind, id] = adding.split(":");
    const group = kind === "group" ? otherGroups.find((other) => other.id === id) : undefined;
    const person = kind === "user" ? others.find((other) => other.id === id) : undefined;
    if (group) {
      void change(
        () => api("PUT", `/api/drive/items/${item.id}/group-shares/${group.id}`, { level }),
        t("share.shared", { item: item.name, name: group.name }),
      ).then(() => setAdding(""));
    } else if (person) {
      void change(
        () => api("PUT", `/api/drive/items/${item.id}/shares/${person.id}`, { level }),
        t("share.shared", { item: item.name, name: person.display_name }),
      ).then(() => setAdding(""));
    }
  }

  async function copyLink() {
    setError("");
    try {
      await navigator.clipboard.writeText(itemLink(item));
      setStatus(t("share.linkCopied"));
    } catch (problem) {
      setError(message(problem));
    }
  }

  /** What a group's row says under its name. */
  const groupHint = (group: GroupShareEntry) =>
    group.everyone ? t("share.everyoneGroup") : t("share.groupCount", { count: group.members.length });

  return (
    <Dialog title={t("share.title", { name: item.name })} class="share-dialog" onClose={() => onClose(changed.current)}>
      {!manages ? (
        <>
          <p class="hint">{t("share.ownerOnly", { name: item.owner ?? "" })}</p>
          <LinksSection item={item} onChanged={linksChanged} />
        </>
      ) : shares && people ? (
        <>
          {requests.length > 0 && (
            <>
              <h3 class="share-heading">{t("share.requests")}</h3>
              <ul class="share-people share-requests">
                {requests.map((request) => {
                  const name = request.user.display_name;
                  const chosen = requestLevels[request.user.id] ?? "viewer";
                  return (
                    <li key={request.user.id}>
                      <span class="avatar small" aria-hidden="true">
                        <Face user={request.user.id} name={name} />
                      </span>
                      <span class="share-name">
                        <span>{name}</span>
                        <span class="share-username">{request.user.username}</span>
                        {request.message && <span class="share-message">{request.message}</span>}
                      </span>
                      <select
                        class="short"
                        aria-label={t("share.levelForRequest", { name })}
                        value={chosen}
                        disabled={busy}
                        onChange={(event) =>
                          setRequestLevels({
                            ...requestLevels,
                            [request.user.id]: event.currentTarget.value as ShareEntry["level"],
                          })
                        }
                      >
                        {shareLevels(commentable, undefined, false).map((each) => (
                          <option key={each} value={each}>
                            {levelName(each)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={t("share.shareNamed", { name })}
                        onClick={() =>
                          void change(
                            () => api("PUT", `/api/drive/items/${item.id}/shares/${request.user.id}`, { level: chosen }),
                            t("share.shared", { item: item.name, name }),
                          )
                        }
                      >
                        {t("share.submit")}
                      </button>
                      <button
                        type="button"
                        class="secondary"
                        disabled={busy}
                        aria-label={t("share.declineNamed", { name })}
                        onClick={() =>
                          void change(
                            () => api("DELETE", `/api/drive/items/${item.id}/access-requests/${request.user.id}`),
                            t("share.declined", { name }),
                          )
                        }
                      >
                        {t("share.decline")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {others.length === 0 && otherGroups.length === 0 ? (
            <p class="hint">{t(people.some((person) => !person.you) ? "share.everyone" : "share.noOthers")}</p>
          ) : (
            <form class="share-add" onSubmit={share} noValidate>
              <div class="share-field">
                <label for="share-person">{t("share.person")}</label>
                <select id="share-person" value={adding} onChange={(event) => setAdding(event.currentTarget.value)}>
                  <option value="">{t("share.choose")}</option>
                  {otherGroups.length > 0 && (
                    <optgroup label={t("share.groups")}>
                      {otherGroups.map((group) => (
                        <option key={group.id} value={`group:${group.id}`}>
                          {group.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {others.length > 0 && (
                    <optgroup label={t("share.people")}>
                      {others.map((person) => (
                        <option key={person.id} value={`user:${person.id}`}>
                          {person.display_name} ({person.username})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div class="share-field">
                <label for="share-level">{t("share.level")}</label>
                <select
                  id="share-level"
                  value={level}
                  onChange={(event) => setLevel(event.currentTarget.value as ShareEntry["level"])}
                >
                  {levels.map((each) => (
                    <option key={each} value={each}>
                      {levelName(each)}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={busy || !adding}>
                {t("share.submit")}
              </button>
            </form>
          )}
          <p class="hint">{help}</p>
          <h3 class="share-heading">{t("share.who")}</h3>
          <ul class="share-people">
            {owner && you && (
              <li>
                <span class="avatar small" aria-hidden="true">
                  <Face user={you.id} name={you.display_name} />
                </span>
                <span class="share-name">
                  <span>{t("share.ownerYou", { name: you.display_name })}</span>
                  <span class="share-username">{you.username}</span>
                </span>
                <span class="share-role">{t("share.ownerRole")}</span>
              </li>
            )}
            {!owner && (
              <li>
                <span class="avatar small" aria-hidden="true">
                  <Face user={item.owner_id} name={item.owner ?? ""} />
                </span>
                <span class="share-name">
                  <span>{item.owner}</span>
                  {ownerUsername && <span class="share-username">{ownerUsername}</span>}
                </span>
                <span class="share-role">{t("share.ownerRole")}</span>
              </li>
            )}
            {groupShares.map((entry) => (
              <li key={`group-${entry.group}`}>
                <span class="avatar small group-avatar" aria-hidden="true">
                  <GroupIcon />
                </span>
                <span class="share-name">
                  <span>{entry.name}</span>
                  <span class="share-username">{groupHint(entry)}</span>
                </span>
                {changeable(entry.level) ? (
                  <>
                    <select
                      class="short"
                      aria-label={t("share.levelFor", { name: entry.name })}
                      value={entry.level}
                      disabled={busy}
                      onChange={(event) => {
                        const next = event.currentTarget.value as ShareEntry["level"];
                        void change(
                          () => api("PUT", `/api/drive/items/${item.id}/group-shares/${entry.group}`, { level: next }),
                          t("share.changedGroup", { name: entry.name, level: levelName(next).toLowerCase(), item: item.name }),
                        );
                      }}
                    >
                      {shareLevels(commentable, entry.level, owner).map((each) => (
                        <option key={each} value={each}>
                          {levelName(each)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      class="secondary"
                      disabled={busy}
                      aria-label={t("share.removeNamed", { name: entry.name })}
                      onClick={() =>
                        void change(
                          () => api("DELETE", `/api/drive/items/${item.id}/group-shares/${entry.group}`),
                          t("share.removed", { item: item.name, name: entry.name }),
                        )
                      }
                    >
                      {t("share.remove")}
                    </button>
                  </>
                ) : (
                  <span class="share-role">{levelName(entry.level)}</span>
                )}
              </li>
            ))}
            {shares.map((entry) => (
              <li key={entry.user}>
                <span class="avatar small" aria-hidden="true">
                  <Face user={entry.user} name={entry.display_name} />
                </span>
                <span class="share-name">
                  <span>{entry.display_name}</span>
                  <span class="share-username">{entry.username}</span>
                  {alsoThrough(entry.user).length > 0 && (
                    <span class="share-username">{t("share.alsoThrough", { groups: formatList(alsoThrough(entry.user)) })}</span>
                  )}
                  {offer?.to.id === entry.user && (
                    <span class="share-username share-offer">
                      {t("share.offerWaiting")}{" "}
                      <button
                        type="button"
                        class="link"
                        disabled={busy}
                        onClick={() =>
                          void change(
                            () => api("DELETE", `/api/drive/items/${item.id}/transfer`),
                            t("share.offerCanceled", { name: entry.display_name }),
                          )
                        }
                      >
                        {t("share.cancelOffer")}
                      </button>
                    </span>
                  )}
                </span>
                {changeable(entry.level) ? (
                  <>
                    <select
                      class="short"
                      aria-label={t("share.levelFor", { name: entry.display_name })}
                      value={entry.level}
                      disabled={busy}
                      onChange={(event) => {
                        if (event.currentTarget.value === "owner") {
                          // Making someone the owner asks first, and the
                          // select stays on their level meanwhile.
                          event.currentTarget.value = entry.level;
                          setOffering(entry);
                          return;
                        }
                        const next = event.currentTarget.value as ShareEntry["level"];
                        void change(
                          () => api("PUT", `/api/drive/items/${item.id}/shares/${entry.user}`, { level: next }),
                          t("share.changed", { name: entry.display_name, level: levelName(next).toLowerCase(), item: item.name }),
                        );
                      }}
                    >
                      {shareLevels(commentable, entry.level, owner).map((each) => (
                        <option key={each} value={each}>
                          {levelName(each)}
                        </option>
                      ))}
                      {owner && offer?.to.id !== entry.user && <option value="owner">{t("share.makeOwner")}</option>}
                    </select>
                    <button
                      type="button"
                      class="secondary"
                      disabled={busy}
                      aria-label={t("share.removeNamed", { name: entry.display_name })}
                      onClick={() =>
                        void change(
                          () => api("DELETE", `/api/drive/items/${item.id}/shares/${entry.user}`),
                          t("share.removed", { item: item.name, name: entry.display_name }),
                        )
                      }
                    >
                      {t("share.remove")}
                    </button>
                  </>
                ) : (
                  <span class="share-role">{levelName(entry.level)}</span>
                )}
              </li>
            ))}
          </ul>
          {(through.length > 0 || throughGroups.length > 0) && (
            <ul class="share-people">
              {throughGroups.map(({ share: entry, from }) => (
                <li key={`group-${entry.group}-through`}>
                  <span class="share-name">
                    <span>{entry.name}</span>
                    <span class="share-username">{t("details.groupFrom", { folder: from!.name })}</span>
                  </span>
                  <span class="share-role">{levelName(entry.level)}</span>
                </li>
              ))}
              {through.map(({ share: entry, from }) => (
                <li key={`${entry.user}-through`}>
                  <span class="share-name">
                    <span>{entry.display_name}</span>
                    <span class="share-username">{t("details.from", { folder: from!.name })}</span>
                  </span>
                  <span class="share-role">{levelName(entry.level)}</span>
                </li>
              ))}
            </ul>
          )}
          {shares.length === 0 && groupShares.length === 0 && through.length === 0 && throughGroups.length === 0 && (
            <p class="hint">{t("share.nobody")}</p>
          )}
          <LinksSection item={item} onChanged={linksChanged} />
        </>
      ) : (
        !error && <p class="loading">{t("shell.loading")}</p>
      )}
      <p class="share-status" role="status">
        {status}
      </p>
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" onClick={() => onClose(changed.current)}>
          {t("dialog.done")}
        </button>
        <button type="button" class="secondary share-copy" onClick={() => void copyLink()}>
          {t("share.copyLink")}
        </button>
      </div>
      {offering && (
        <ConfirmDialog
          title={t("share.offerTitle", { name: offering.display_name })}
          body={t("share.offerBody")}
          confirm={t("share.offerSend")}
          safe
          onConfirm={async () => {
            const to = offering;
            setOffering(null);
            await change(
              () => api("PUT", `/api/drive/items/${item.id}/transfer`, { to: to.user }),
              t("share.offered", { name: to.display_name, item: item.name }),
            );
          }}
          onClose={() => setOffering(null)}
        />
      )}
    </Dialog>
  );
}

/** Keys pressed together, such as "Ctrl+A"; one after the other, such as
 * Alt+C then F; or either of two. */
export type Keys = string | { then: readonly [string, string] } | { or: readonly [Keys, Keys] };

/** A group of shortcuts with its heading, such as Docs' text formatting. */
export interface ShortcutGroup {
  title: string;
  shortcuts: readonly (readonly [Keys, string])[];
}

/** Drive's keyboard shortcuts, by what they're for. They follow Google
 * Drive's, and file managers' where Drive has none. Ctrl is Cmd on a Mac,
 * and Alt is Option. */
const SHORTCUTS: readonly [MessageKey, readonly [Keys, MessageKey][]][] = [
  [
    "shortcuts.anywhere",
    [
      ["/", "shortcuts.search"],
      [{ or: ["?", "Ctrl+/"] }, "shortcuts.help"],
      ["Ctrl+Z", "shortcuts.undo"],
      [{ or: ["Ctrl+Y", "Ctrl+Shift+Z"] }, "shortcuts.redo"],
      ["Alt+↑", "shortcuts.up"],
    ],
  ],
  [
    "shortcuts.creating",
    [
      ["Alt+N", "shortcuts.newMenu"],
      [{ then: ["Alt+C", "F"] }, "shortcuts.newFolder"],
      [{ then: ["Alt+C", "T"] }, "shortcuts.newText"],
      [{ then: ["Alt+C", "U"] }, "shortcuts.upload"],
      [{ then: ["Alt+C", "I"] }, "shortcuts.uploadFolder"],
    ],
  ],
  [
    "shortcuts.going",
    [
      [{ or: [{ then: ["Alt+G", "N"] }, { then: ["Alt+G", "F"] }] }, "shortcuts.toSidebar"],
      [{ then: ["Alt+G", "I"] }, "shortcuts.toItems"],
      ["Alt+Shift+A", "shortcuts.toFolder"],
      [{ then: ["Alt+G", "D"] }, "shortcuts.toDetails"],
      [{ then: ["Alt+V", "D"] }, "shortcuts.details"],
      [{ then: ["Alt+V", "A"] }, "shortcuts.activity"],
      [{ then: ["Alt+G", "U"] }, "shortcuts.toUploads"],
      [{ then: ["Alt+V", "L"] }, "shortcuts.layout"],
    ],
  ],
  [
    "shortcuts.inSidebar",
    [
      ["↑ ↓", "shortcuts.sidebarStep"],
      [{ or: ["→", "←"] }, "shortcuts.sidebarOpen"],
      [{ or: ["Home", "End"] }, "shortcuts.sidebarEnds"],
      ["Enter", "shortcuts.sidebarGo"],
    ],
  ],
  [
    "shortcuts.inPath",
    [
      ["← →", "shortcuts.pathStep"],
      ["Enter", "shortcuts.pathGo"],
      ["↓", "shortcuts.pathDown"],
    ],
  ],
  [
    "shortcuts.choosing",
    [
      ["A–Z", "shortcuts.typeAhead"],
      ["↑ ↓ ← →", "shortcuts.move"],
      ["Shift+↑ ↓ ← →", "shortcuts.extend"],
      ["Ctrl+↑ ↓ ← →", "shortcuts.focus"],
      [{ or: ["Home", "End"] }, "shortcuts.ends"],
      [{ or: ["Shift+Home", "Shift+End"] }, "shortcuts.extendEnds"],
      ["Space", "shortcuts.toggle"],
      ["Ctrl+A", "shortcuts.all"],
      ["Esc", "shortcuts.clear"],
    ],
  ],
  [
    "shortcuts.acting",
    [
      ["Enter", "shortcuts.open"],
      ["Ctrl+Enter", "shortcuts.newTab"],
      ["Ctrl+Alt+P", "shortcuts.preview"],
      [{ or: ["Alt+A", "Shift+F10"] }, "shortcuts.menu"],
      ["F2", "shortcuts.rename"],
      ["Ctrl+Alt+A", "shortcuts.share"],
      ["Ctrl+Alt+M", "shortcuts.moveTo"],
      ["Ctrl+Alt+S", "shortcuts.star"],
      ["Ctrl+X", "shortcuts.cut"],
      ["Ctrl+C", "shortcuts.copy"],
      ["Ctrl+V", "shortcuts.paste"],
      ["Ctrl+Shift+C", "shortcuts.copyNames"],
      [{ or: ["Delete", "#"] }, "shortcuts.trash"],
    ],
  ],
  [
    "shortcuts.viewing",
    [
      ["← →", "shortcuts.step"],
      ["Space", "shortcuts.play"],
      ["Esc", "shortcuts.close"],
    ],
  ],
];

function KeysShown({ keys }: { keys: Keys }) {
  if (typeof keys === "string") return <kbd>{keys}</kbd>;
  if ("then" in keys) {
    return (
      <span class="keys">
        <kbd>{keys.then[0]}</kbd> {t("shortcuts.then")} <kbd>{keys.then[1]}</kbd>
      </span>
    );
  }
  return (
    <>
      <KeysShown keys={keys.or[0]} /> {t("shortcuts.or")} <KeysShown keys={keys.or[1]} />
    </>
  );
}

/** Lists keyboard shortcuts: Drive's, or another app's `groups`. */
export function ShortcutsDialog({
  groups,
  onClose,
  children,
}: {
  groups?: readonly ShortcutGroup[];
  onClose: () => void;
  /** What stands over the list, such as a switch for the shortcuts. */
  children?: ComponentChildren;
}) {
  const shown =
    groups ??
    SHORTCUTS.map(([title, keys]) => ({ title: t(title), shortcuts: keys.map(([key, does]) => [key, t(does)] as const) }));
  return (
    <Dialog title={t("shortcuts.title")} class="shortcuts" onClose={onClose}>
      {children}
      <p class="hint">{t("shortcuts.mac")}</p>
      {shown.map(({ title, shortcuts }) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {shortcuts.map(([key, does]) => (
              <div key={does}>
                <dt>
                  <KeysShown keys={key} />
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div class="dialog-buttons">
        <button type="button" onClick={onClose}>
          {t("dialog.close")}
        </button>
      </div>
    </Dialog>
  );
}

/** Picks a folder's color, for the reader only, as in Google Drive. */
export function ColorDialog({ item, onChosen, onClose }: { item: Item; onChosen: () => void; onClose: () => void }) {
  const [error, setError] = useState("");
  async function choose(color: FolderColor | null) {
    setError("");
    try {
      if (color) await api("PUT", `/api/drive/items/${item.id}/color`, { color });
      else await api("DELETE", `/api/drive/items/${item.id}/color`);
      onChosen();
    } catch (problem) {
      setError(message(problem));
    }
  }
  return (
    <Dialog title={t("color.title", { name: item.name })} class="color-dialog" onClose={onClose}>
      <p class="hint">{t("color.onlyYou")}</p>
      <div class="swatches" role="radiogroup" aria-label={t("color.label")}>
        {[null, ...FOLDER_COLORS].map((color) => (
          <button
            key={color ?? "none"}
            type="button"
            role="radio"
            aria-checked={item.color === color}
            class="swatch"
            title={t(color ? `color.${color}` : "color.none")}
            onClick={() => void choose(color)}
          >
            <ItemIcon item={{ kind: "folder", name: item.name, color }} />
            <span class="visually-hidden">{t(color ? `color.${color}` : "color.none")}</span>
          </button>
        ))}
      </div>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="dialog-buttons">
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}
