// Transferring ownership and asking for access (decision 35).
//
// An owner offers an item from the Share dialog, and the person it's
// offered to accepts or declines it from Shared with me, where the bell
// leads. Copy link copies an item's address in Accordion, which opens it
// for anyone with access. Anyone else sees the same page whether it exists
// or not, and can ask for access.

import type { TargetedSubmitEvent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { api, ApiError } from "../api.ts";
import { formatSize, t } from "../i18n.ts";
import { Face } from "../shell/avatar.tsx";
import { Dialog } from "../shell/dialog.tsx";
import { PageTitle } from "../shell/page.tsx";
import { navigate, useQuery } from "../shell/router.ts";
import { ShareDialog } from "./dialogs.tsx";
import { folderPath } from "./item-actions.tsx";
import { canShare, type Item } from "./item.ts";
import { useDrive, useTarget } from "./layout.tsx";
import { isDocument } from "./open-with-docs.tsx";

/** Someone in an offer or a request. */
export interface OfferPerson {
  id: string;
  username: string;
  display_name: string;
}

/** An owner's offer of an item, as the Share dialog and Shared with me see
 * it. */
export interface OfferEntry {
  item: string;
  from: OfferPerson;
  to: OfferPerson;
  /** The space it takes in the new owner's storage. */
  size: number;
  created_at: string;
}

/** An offer waiting for the reader, with the item. */
export interface WaitingOffer extends OfferEntry {
  item_view: Item;
}

/** Someone's request for access, as its owner and managers see it. */
export interface RequestEntry {
  user: OfferPerson;
  message: string | null;
  created_at: string;
}

/** The longest message a request carries, as the server allows. */
export const MAX_REQUEST_MESSAGE = 500;

/** The address that opens an item in Accordion, for anyone with access. */
export function itemLink(item: Pick<Item, "id">): string {
  return `${location.origin}/drive/item/${item.id}`;
}

/** Where an item opens: a document in Docs, a folder's page, or a file in
 * the viewer over its folder, or over Shared with me when the reader can't
 * open its folder. */
export async function itemPath(item: Item): Promise<string> {
  if (item.kind === "folder") return folderPath(item);
  if (await isDocument(item)) return `/docs/d/${item.id}`;
  if (item.parent === null) return `/drive/shared?file=${item.id}`;
  try {
    const parent = await api<Item>("GET", `/api/drive/items/${item.parent}`);
    return `${folderPath(parent)}?file=${item.id}`;
  } catch {
    return `/drive/shared?file=${item.id}`;
  }
}

/** Whether a failed request means the reader can't see the item. */
export function hiddenItem(problem: unknown): boolean {
  return problem instanceof ApiError && problem.status === 404;
}

/** What someone sees for an item they can't open, or that doesn't exist,
 * with a way to ask for access. It says the same either way. */
export function RequestAccess({ item }: { item: string }) {
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("POST", `/api/drive/items/${item}/access-requests`, { message: message.trim() || null });
      setSent(true);
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  return (
    <div class="request-access">
      <PageTitle>{t("request.title")}</PageTitle>
      <p>{t("request.body")}</p>
      {sent ? (
        <p role="status">{t("request.sent")}</p>
      ) : (
        <form onSubmit={send} noValidate>
          <label for="request-message">{t("request.message")}</label>
          <textarea
            id="request-message"
            rows={3}
            maxLength={MAX_REQUEST_MESSAGE}
            value={message}
            onInput={(event) => setMessage(event.currentTarget.value)}
          />
          <div class="dialog-buttons">
            <button type="submit" disabled={busy}>
              {t("request.send")}
            </button>
          </div>
        </form>
      )}
      <p class="error" role="alert">
        {error}
      </p>
    </div>
  );
}

/** `/drive/item/{id}`, the address Copy link copies: opens the item where
 * it is, or with `?share`, its Share dialog, where a request for access
 * leads. */
export function ItemLinkPage({ id }: { id: string }) {
  const sharing = useQuery("share") !== null;
  const [item, setItem] = useState<Item | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState("");
  useTarget(null, false);

  useEffect(() => {
    let current = true;
    api<Item>("GET", `/api/drive/items/${id}`).then(
      async (found) => {
        if (!current) return;
        if (sharing && canShare(found.access)) {
          setItem(found);
          return;
        }
        const path = await itemPath(found);
        if (current) navigate(path, { replace: true });
      },
      (problem: unknown) => {
        if (!current) return;
        if (hiddenItem(problem)) setHidden(true);
        else setError((problem as Error).message);
      },
    );
    return () => {
      current = false;
    };
  }, [id, sharing]);

  if (hidden) {
    return (
      <main class="page narrow">
        <RequestAccess item={id} />
      </main>
    );
  }
  if (error) {
    return (
      <main class="page narrow">
        <p class="error" role="alert">
          {error}
        </p>
      </main>
    );
  }
  if (!item) {
    return (
      <main class="page">
        <p class="loading">{t("shell.loading")}</p>
      </main>
    );
  }
  return (
    <main class="page">
      <ShareDialog item={item} onClose={() => void itemPath(item).then((path) => navigate(path, { replace: true }))} />
    </main>
  );
}

/** Asks the reader whether to take an item someone offered them. */
export function OfferDialog({ offer, onClose }: { offer: WaitingOffer; onClose: (answered: boolean) => void }) {
  const drive = useDrive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = offer.item_view.name;

  async function answer(accept: boolean) {
    setBusy(true);
    setError("");
    try {
      if (accept) {
        const item = await api<Item>("POST", `/api/drive/items/${offer.item}/transfer/accept`);
        drive.notify({ message: t("offer.accepted", { name: item.name }) });
        onClose(true);
        navigate(await itemPath(item));
      } else {
        await api("POST", `/api/drive/items/${offer.item}/transfer/decline`);
        drive.notify({ message: t("offer.declined", { name }) });
        onClose(true);
      }
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={t("offer.title", { name })} onClose={() => onClose(false)}>
      <p>{t("offer.body", { who: offer.from.display_name, size: formatSize(offer.size) })}</p>
      <p class="error" role="alert">
        {error}
      </p>
      <div class="dialog-buttons">
        <button type="button" disabled={busy} onClick={() => void answer(true)}>
          {t("offer.accept")}
        </button>
        <button type="button" class="secondary" disabled={busy} onClick={() => void answer(false)}>
          {t("offer.decline")}
        </button>
        <button type="button" class="secondary" autofocus onClick={() => onClose(false)}>
          {t("offer.later")}
        </button>
      </div>
    </Dialog>
  );
}

/** The offers waiting for the reader, at the top of Shared with me. With
 * `?offer=`, where the bell leads, that offer's dialog opens. */
export function WaitingOffers() {
  const drive = useDrive();
  const wanted = useQuery("offer");
  const [offers, setOffers] = useState<WaitingOffer[]>([]);
  const [open, setOpen] = useState<WaitingOffer | null>(null);

  function load() {
    return api<WaitingOffer[]>("GET", "/api/drive/transfers").then(
      (waiting) => {
        setOffers(waiting);
        return waiting;
      },
      () => [] as WaitingOffer[],
    );
  }

  useEffect(() => {
    void load().then((waiting) => {
      if (!wanted) return;
      const offer = waiting.find((each) => each.item === wanted);
      if (offer) setOpen(offer);
      else {
        drive.notify({ message: t("offer.gone"), problem: true });
        navigate("/drive/shared", { replace: true });
      }
    });
  }, [wanted]);

  function closed(answered: boolean) {
    setOpen(null);
    if (wanted) navigate("/drive/shared", { replace: true });
    if (answered) void load();
  }

  return (
    <>
      {offers.length > 0 && (
        <ul class="share-people offers" aria-label={t("offer.listLabel")}>
          {offers.map((offer) => (
            <li key={offer.item}>
              <span class="avatar small" aria-hidden="true">
                <Face user={offer.from.id} name={offer.from.display_name} />
              </span>
              <span class="share-name">
                <span>{t("offer.waiting", { who: offer.from.display_name, name: offer.item_view.name })}</span>
                <span class="share-username">{formatSize(offer.size)}</span>
              </span>
              <button type="button" class="secondary" onClick={() => setOpen(offer)}>
                {t("offer.review")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <OfferDialog offer={open} onClose={closed} />}
    </>
  );
}
