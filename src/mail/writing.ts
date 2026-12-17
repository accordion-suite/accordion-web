// How the reader writes, as Mail's settings say: how long sending can be
// undone, and their signatures. Loaded once a page, and again when the
// settings change.

import { useEffect, useState } from "preact/hooks";

import { loadWriting, type Writing } from "./mail-api.ts";

let loading: Promise<Writing> | null = null;
const listeners = new Set<(writing: Writing) => void>();

function load(): Promise<Writing> {
  loading ??= loadWriting().catch((failed: unknown) => {
    loading = null;
    throw failed;
  });
  return loading;
}

/** How the reader writes, once it's known. */
export function useWriting(): Writing | null {
  const [writing, setWriting] = useState<Writing | null>(null);
  useEffect(() => {
    let live = true;
    load().then(
      (found) => live && setWriting(found),
      () => undefined,
    );
    listeners.add(setWriting);
    return () => {
      live = false;
      listeners.delete(setWriting);
    };
  }, []);
  return writing;
}

/** Tells pages that the settings changed. */
export function wroteSettings(writing: Writing): void {
  loading = Promise.resolve(writing);
  for (const listener of listeners) listener(writing);
}

/** The signature for an address the reader sends from: their own here
 * when `from` is null. */
export function signatureFor(writing: Writing | null, from: string | null | undefined): string {
  return writing?.signatures[from ?? ""] ?? "";
}
