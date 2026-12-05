// Crop your picture: a photo under a circle, moved by dragging or the arrow
// keys and zoomed with a slider. The browser draws what's in the circle at
// 512 pixels and only that is sent; the server checks it and makes its own
// copy (decision 37).
//
// The photo is drawn on a canvas from the file itself, so nothing needs an
// address the page's security policy would refuse.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { t } from "../i18n.ts";
import { Dialog } from "../shell/dialog.tsx";

/** The circle's size on screen, in CSS pixels. */
const VIEW = 288;
/** The size the browser sends. */
const SENT = 512;
const MAX_ZOOM = 4;

type Offset = { x: number; y: number };

export function CropDialog({
  file,
  busy,
  error,
  onSave,
  onClose,
}: {
  file: File;
  busy: boolean;
  /** Why the server refused the last try, if it did. */
  error: string;
  onSave: (picture: Blob) => void;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const drag = useRef<{ pointer: number; from: Offset; start: Offset } | null>(null);

  useEffect(() => {
    let gone = false;
    let made: ImageBitmap | null = null;
    createImageBitmap(file).then(
      (picture) => {
        made = picture;
        if (gone) picture.close();
        else setBitmap(picture);
      },
      () => !gone && setUnreadable(true),
    );
    return () => {
      gone = true;
      made?.close();
    };
  }, [file]);

  // The shorter side fills the circle at the smallest zoom.
  const scale = bitmap ? (VIEW / Math.min(bitmap.width, bitmap.height)) * zoom : 1;
  const clamp = (wanted: Offset): Offset => {
    if (!bitmap) return wanted;
    const x = (bitmap.width * scale - VIEW) / 2;
    const y = (bitmap.height * scale - VIEW) / 2;
    return { x: Math.max(-x, Math.min(x, wanted.x)), y: Math.max(-y, Math.min(y, wanted.y)) };
  };
  // Zooming out can leave the photo short of the circle, so it's kept in.
  const at = clamp(offset);

  useLayoutEffect(() => {
    const view = canvas.current;
    if (!view || !bitmap) return;
    const ratio = devicePixelRatio || 1;
    view.width = Math.round(VIEW * ratio);
    view.height = Math.round(VIEW * ratio);
    const g = view.getContext("2d");
    if (!g) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, VIEW, VIEW);
    draw(g, bitmap, scale, at);
    // Shaded outside the circle, which is what's kept.
    g.fillStyle = "rgb(0 0 0 / 0.55)";
    g.beginPath();
    g.rect(0, 0, VIEW, VIEW);
    g.arc(VIEW / 2, VIEW / 2, VIEW / 2, 0, Math.PI * 2);
    g.fill("evenodd");
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 1, 0, Math.PI * 2);
    g.stroke();
  });

  function save() {
    if (!bitmap) return;
    const out = document.createElement("canvas");
    out.width = SENT;
    out.height = SENT;
    const g = out.getContext("2d");
    if (!g) return;
    // Photos go as JPEG, which has no see-through parts, so they get white
    // behind them. Others stay PNG, as drawings and screenshots do.
    const jpeg = file.type === "image/jpeg";
    if (jpeg) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, SENT, SENT);
    }
    g.scale(SENT / VIEW, SENT / VIEW);
    draw(g, bitmap, scale, at);
    out.toBlob((picture) => picture && onSave(picture), jpeg ? "image/jpeg" : "image/png", 0.92);
  }

  function move(by: Offset) {
    setOffset(clamp({ x: at.x + by.x, y: at.y + by.y }));
  }

  return (
    <Dialog title={t("picture.cropTitle")} class="crop-dialog" onClose={onClose}>
      {unreadable ? (
        <p class="error" role="alert">
          {t("picture.unreadable")}
        </p>
      ) : (
        <>
          <canvas
            ref={canvas}
            class="crop-view"
            tabIndex={0}
            role="img"
            aria-label={t("picture.cropArea")}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, start: at };
            }}
            onPointerMove={(event) => {
              const now = drag.current;
              if (!now || now.pointer !== event.pointerId) return;
              // On a narrow screen the circle is drawn smaller than VIEW.
              const ratio = VIEW / (event.currentTarget.clientWidth || VIEW);
              setOffset(
                clamp({
                  x: now.start.x + (event.clientX - now.from.x) * ratio,
                  y: now.start.y + (event.clientY - now.from.y) * ratio,
                }),
              );
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 32 : 8;
              const moves: Record<string, Offset> = {
                ArrowLeft: { x: -step, y: 0 },
                ArrowRight: { x: step, y: 0 },
                ArrowUp: { x: 0, y: -step },
                ArrowDown: { x: 0, y: step },
              };
              const by = moves[event.key];
              if (by) {
                event.preventDefault();
                move(by);
              } else if (event.key === "+" || event.key === "=") {
                setZoom((now) => Math.min(MAX_ZOOM, now + 0.1));
              } else if (event.key === "-") {
                setZoom((now) => Math.max(1, now - 0.1));
              }
            }}
          />
          <p class="hint">{t("picture.cropHint")}</p>
          <div class="crop-zoom">
            <ZoomIcon plus={false} />
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              aria-label={t("picture.zoom")}
              onInput={(event) => setZoom(Number(event.currentTarget.value))}
            />
            <ZoomIcon plus />
          </div>
        </>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="dialog-buttons">
        {!unreadable && (
          <button type="button" disabled={busy || !bitmap} onClick={save}>
            {busy ? t("picture.saving") : t("picture.save")}
          </button>
        )}
        <button type="button" class="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </button>
      </div>
    </Dialog>
  );
}

/** Draws the photo at `scale`, its middle `at` from the circle's. */
function draw(g: CanvasRenderingContext2D, bitmap: ImageBitmap, scale: number, at: Offset) {
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  g.drawImage(bitmap, VIEW / 2 - width / 2 + at.x, VIEW / 2 - height / 2 + at.y, width, height);
}

function ZoomIcon({ plus }: { plus: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="11" cy="11" r="7" />
        <path d={plus ? "M8 11h6M11 8v6M20 20l-4-4" : "M8 11h6M20 20l-4-4"} />
      </g>
    </svg>
  );
}
