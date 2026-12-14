// Choosing files in Drive, for another app to use, such as attaching them
// to a message. It browses the reader's places and what's shared with them,
// a folder at a time.

import { useEffect, useRef, useState } from "preact/hooks";

import { api } from "../api.ts";
import { formatSize, t } from "../i18n.ts";
import { Dialog, problemText } from "../shell/dialog.tsx";
import { ItemIcon } from "./icons.tsx";
import type { Item } from "./item.ts";
import { folderName, loadPlaces } from "./places.ts";

/** Where the reader is: a folder, or "Shared with me". */
type At = { folder: Item; from: At | null } | "shared";

export function FilePickerDialog({
  title,
  submit,
  onChosen,
  onClose,
}: {
  title: string;
  /** The button's text, by how many files are chosen. */
  submit: (count: number) => string;
  /** Uses the files, throwing to say why it couldn't. */
  onChosen: (files: Item[]) => Promise<void>;
  onClose: () => void;
}) {
  const [tops, setTops] = useState<Item[]>([]);
  const [at, setAt] = useState<At | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [chosen, setChosen] = useState<ReadonlyMap<string, Item>>(new Map());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const load = async () => {
      const top = await api<Item>("GET", "/api/drive/top");
      setAt({ folder: top, from: null });
      const places = await loadPlaces().catch(() => []);
      const others = places.filter((place) => place.id !== null && place.id !== top.id);
      setTops([top, ...(await Promise.all(others.map((place) => api<Item>("GET", `/api/drive/places/${place.place}`))))]);
    };
    load().catch((problem) => setError(problemText(problem)));
  }, []);

  useEffect(() => {
    if (!at) return;
    let left = false;
    setItems(null);
    setError("");
    const path = at === "shared" ? "/api/drive/shared" : `/api/drive/items/${at.folder.id}/children`;
    const collator = new Intl.Collator(undefined, { numeric: true });
    api<Item[]>("GET", path).then(
      (found) => {
        if (left) return;
        setItems(found.sort((a, b) => (a.kind === b.kind ? collator.compare(a.name, b.name) : a.kind === "folder" ? -1 : 1)));
      },
      (problem) => !left && setError(problemText(problem)),
    );
    return () => {
      left = true;
    };
  }, [at]);

  function go(next: At) {
    setAt(next);
    heading.current?.focus();
  }

  function toggle(item: Item) {
    const next = new Map(chosen);
    if (!next.delete(item.id)) next.set(item.id, item);
    setChosen(next);
  }

  async function use() {
    setBusy(true);
    setError("");
    try {
      await onChosen([...chosen.values()]);
    } catch (problem) {
      setError(problemText(problem));
      setBusy(false);
    }
  }

  const name = at === null ? "" : at === "shared" ? t("shared.title") : folderName(at.folder);
  const above = at !== null && at !== "shared" ? at.from : null;
  const places: { key: string; name: string; here: boolean; go: () => void }[] = [
    ...tops.map((top) => ({
      key: top.id,
      name: folderName(top),
      here: at !== null && at !== "shared" && at.folder.id === top.id,
      go: () => go({ folder: top, from: null }),
    })),
    { key: "shared", name: t("shared.title"), here: at === "shared", go: () => go("shared") },
  ];
  return (
    <Dialog title={title} class="file-picker" onClose={onClose}>
      <div class="file-picker-places">
        {places.map((place) => (
          <button key={place.key} type="button" class="secondary" aria-pressed={place.here} onClick={place.go}>
            {place.name}
          </button>
        ))}
      </div>
      <h3 ref={heading} tabIndex={-1}>
        {name}
      </h3>
      {above && (
        <button type="button" class="link" onClick={() => go(above)}>
          {t("drive.up", { name: above === "shared" ? t("shared.title") : folderName(above.folder) })}
        </button>
      )}
      {items === null ? (
        !error && <p class="loading">{t("shell.loading")}</p>
      ) : items.length === 0 ? (
        <p class="hint">{t("drive.pickerEmpty")}</p>
      ) : (
        <ul class="file-picker-items" aria-label={name}>
          {items.map((item) => (
            <li key={item.id}>
              {item.kind === "folder" ? (
                <button type="button" class="file-picker-item" onClick={() => go({ folder: item, from: at })}>
                  <ItemIcon item={item} />
                  <span>{item.name}</span>
                </button>
              ) : (
                <label class="file-picker-item">
                  <ItemIcon item={item} />
                  <span>{item.name}</span>
                  <small>{formatSize(item.size ?? 0)}</small>
                  <input type="checkbox" checked={chosen.has(item.id)} onChange={() => toggle(item)} />
                </label>
              )}
            </li>
          ))}
        </ul>
      )}
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" disabled={busy || chosen.size === 0} onClick={() => void use()}>
          {submit(chosen.size)}
        </button>
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}
