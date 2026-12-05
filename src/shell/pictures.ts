// People's pictures (decision 37): everyone's, fetched once and again
// whenever someone changes theirs, so every place a person shows draws the
// same. A person without one shows their initial.

import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";

/** The presets, in the order the picker shows them. */
export const PRESETS = [
  "fox",
  "owl",
  "cat",
  "panda",
  "mountains",
  "wave",
  "sunset",
  "planet",
  "rings",
  "shapes",
  "stripes",
  "triangles",
] as const;
export type Preset = (typeof PRESETS)[number];

export function isPreset(name: string): name is Preset {
  return (PRESETS as readonly string[]).includes(name);
}

/** A picture as the server lists it: a preset's name, or an uploaded
 * picture's version. */
export type PictureRef = { preset: string } | { version: string };

let pictures: ReadonlyMap<string, PictureRef> = new Map();
const listeners = new Set<() => void>();

function update(next: ReadonlyMap<string, PictureRef>) {
  pictures = next;
  for (const listener of listeners) listener();
}

/** Fetches everyone's pictures. A failure keeps the ones already shown. */
export async function loadPictures(): Promise<void> {
  try {
    update(new Map(Object.entries(await api<Record<string, PictureRef>>("GET", "/api/pictures"))));
  } catch {
    // Initials, or the pictures from before, until the next change.
  }
}

/** Draws a person's new picture at once, before the server's list says so. */
export function showPicture(user: string, picture: PictureRef | null): void {
  const next = new Map(pictures);
  if (picture) next.set(user, picture);
  else next.delete(user);
  update(next);
}

/** Everyone's pictures, redrawn when they change. */
export function usePictures(): ReadonlyMap<string, PictureRef> {
  const [now, setNow] = useState(pictures);
  useEffect(() => {
    const listener = () => setNow(pictures);
    listeners.add(listener);
    listener();
    return () => void listeners.delete(listener);
  }, []);
  return now;
}

/** Where a person's picture is, or null for their initial, as for a preset
 * this web app doesn't have. */
export function pictureSource(
  user: string,
  picture: PictureRef | undefined,
  presetUrl: (preset: Preset) => string,
): string | null {
  if (!picture) return null;
  if ("preset" in picture) return isPreset(picture.preset) ? presetUrl(picture.preset) : null;
  return `/api/pictures/${encodeURIComponent(user)}?v=${encodeURIComponent(picture.version)}`;
}

/** A name's first letter, as people without a picture show. */
export function initialOf(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}
