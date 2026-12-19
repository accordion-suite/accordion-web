// How the reader's Mail looks, as its settings say: conversations or
// single messages, the reading pane, and how big writing starts. Loaded
// once a page, and again when the settings change, here or elsewhere.

import { useEffect, useState } from "preact/hooks";

import { useLive } from "../shell/live.ts";
import { type Look, loadLook } from "./mail-api.ts";

let loading: Promise<Look> | null = null;
const listeners = new Set<(look: Look) => void>();

/** How Mail looks until the reader chooses. */
const USUAL: Look = { single: false, pane: "off", writing: "window" };

function load(): Promise<Look> {
  // Without an answer, Mail looks as it usually does, and asks again next
  // time.
  loading ??= loadLook().catch(() => {
    loading = null;
    return USUAL;
  });
  return loading;
}

/** How the reader's Mail looks, once it's known. */
export function useLook(): Look | null {
  const [look, setLook] = useState<Look | null>(null);
  useEffect(() => {
    let live = true;
    void load().then((found) => live && setLook(found));
    listeners.add(setLook);
    return () => {
      live = false;
      listeners.delete(setLook);
    };
  }, []);
  // Changed in another browser.
  useLive("mail.view", () => {
    loading = null;
    void load().then(changedLook);
  });
  return look;
}

/** Tells pages that it changed. */
export function changedLook(look: Look): void {
  loading = Promise.resolve(look);
  for (const listener of listeners) listener(look);
}

/** Whether the screen is wide enough for a reading pane. */
export function useWide(): boolean {
  const query = "(min-width: 1000px)";
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const changed = () => setWide(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  return wide;
}
