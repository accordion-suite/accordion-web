// A person in a circle: their picture, or their initial (decision 37).

import cat from "../pictures/cat.svg";
import fox from "../pictures/fox.svg";
import mountains from "../pictures/mountains.svg";
import owl from "../pictures/owl.svg";
import panda from "../pictures/panda.svg";
import planet from "../pictures/planet.svg";
import rings from "../pictures/rings.svg";
import shapes from "../pictures/shapes.svg";
import stripes from "../pictures/stripes.svg";
import sunset from "../pictures/sunset.svg";
import triangles from "../pictures/triangles.svg";
import wave from "../pictures/wave.svg";
import { initialOf, type Preset, pictureSource, usePictures } from "./pictures.ts";

export const PRESET_URLS: Record<Preset, string> = {
  fox,
  owl,
  cat,
  panda,
  mountains,
  wave,
  sunset,
  planet,
  rings,
  shapes,
  stripes,
  triangles,
};

/** What goes inside an avatar's circle: the person's picture, or `letters`
 * (their initial unless given). The circle itself is the caller's, so it
 * keeps its own size and color. */
export function Face({ user, name, letters }: { user: string | null | undefined; name: string; letters?: string }) {
  const pictures = usePictures();
  const source = user ? pictureSource(user, pictures.get(user), (preset) => PRESET_URLS[preset]) : null;
  if (source) return <img class="avatar-picture" src={source} alt="" draggable={false} />;
  return <span>{letters ?? initialOf(name)}</span>;
}
