// Choosing a picture (decision 37): a preset, a photo cropped to a circle,
// or back to the initial. Account uses it for the reader, and People's
// Change picture for someone an admin manages.

import { useId, useRef, useState } from "preact/hooks";

import { api, send } from "../api.ts";
import { t } from "../i18n.ts";
import { Face, PRESET_URLS } from "../shell/avatar.tsx";
import { problemText } from "../shell/dialog.tsx";
import { PRESETS, type PictureRef, type Preset, initialOf, showPicture, usePictures } from "../shell/pictures.ts";
import { CropDialog } from "./crop-dialog.tsx";

const PRESET_NAMES = {
  fox: "picture.fox",
  owl: "picture.owl",
  cat: "picture.cat",
  panda: "picture.panda",
  mountains: "picture.mountains",
  wave: "picture.wave",
  sunset: "picture.sunset",
  planet: "picture.planet",
  rings: "picture.rings",
  shapes: "picture.shapes",
  stripes: "picture.stripes",
  triangles: "picture.triangles",
} as const satisfies Record<Preset, string>;

/** Runs a change, such as asking for the admin's password first. Returns
 * null if it was canceled. */
type Run = <T>(change: () => Promise<T>) => Promise<T | null>;

const asIs: Run = (change) => change();

export function PictureChooser({
  user,
  name,
  path,
  run = asIs,
}: {
  user: string;
  name: string;
  /** Where changes go: `/api/account/picture`, or an admin's address for
   * someone else's. */
  path: string;
  run?: Run;
}) {
  const current = usePictures().get(user);
  const [error, setError] = useState("");
  const [cropping, setCropping] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const chosen = current === undefined ? "initial" : "preset" in current ? current.preset : null;

  async function choose(preset: Preset | null) {
    const before = current ?? null;
    setError("");
    // Drawn at once; the server's answer follows.
    showPicture(user, preset ? { preset } : null);
    try {
      const answer = await run(async () => {
        if (preset) return api<PictureRef>("PUT", path, { preset });
        await api<undefined>("DELETE", path);
        return "removed" as const;
      });
      // Null when an admin was asked for their password and canceled.
      if (answer === null) showPicture(user, before);
      else showPicture(user, answer === "removed" ? null : answer);
    } catch (problem) {
      showPicture(user, before);
      setError(problemText(problem));
    }
  }

  async function upload(picture: Blob) {
    setBusy(true);
    setUploadError("");
    try {
      const answer = await run(() => send<PictureRef>("PUT", path, { headers: { "Content-Type": picture.type }, body: picture }));
      if (answer) {
        showPicture(user, answer);
        setCropping(null);
      }
    } catch (problem) {
      setUploadError(problemText(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div class="picture-now">
        <span class="avatar large" aria-hidden="true">
          <Face user={user} name={name} />
        </span>
        <div class="picture-actions">
          <div class="picture-buttons">
            <button type="button" onClick={() => fileInput.current?.click()}>
              {t("picture.upload")}
            </button>
            <button type="button" class="secondary" disabled={current === undefined} onClick={() => void choose(null)}>
              {t("picture.remove")}
            </button>
          </div>
          <p class="hint">{t("picture.uploadHint")}</p>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            class="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) {
                setUploadError("");
                setCropping(file);
              }
            }}
          />
        </div>
      </div>
      <h3 id={titleId} class="picture-pick">
        {t("picture.orPick")}
      </h3>
      <fieldset class="picture-choices" aria-labelledby={titleId}>
        <label class="picture-choice" title={t("picture.initial")}>
          <input
            type="radio"
            name={`picture-${user}`}
            class="visually-hidden"
            aria-label={t("picture.initial")}
            checked={chosen === "initial"}
            onChange={() => void choose(null)}
          />
          <span class="avatar picture-swatch" aria-hidden="true">
            <span>{initialOf(name)}</span>
          </span>
        </label>
        {PRESETS.map((preset) => (
          <label key={preset} class="picture-choice" title={t(PRESET_NAMES[preset])}>
            <input
              type="radio"
              name={`picture-${user}`}
              class="visually-hidden"
              aria-label={t(PRESET_NAMES[preset])}
              checked={chosen === preset}
              onChange={() => void choose(preset)}
            />
            <img class="picture-swatch" src={PRESET_URLS[preset]} alt="" draggable={false} />
          </label>
        ))}
      </fieldset>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {cropping && (
        <CropDialog
          file={cropping}
          busy={busy}
          error={uploadError}
          onSave={(picture) => void upload(picture)}
          onClose={() => setCropping(null)}
        />
      )}
    </>
  );
}
