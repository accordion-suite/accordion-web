// More fonts (decision 43), as in Google Docs: the font pack's fonts this
// server has, found by name, kind, and script, each shown in itself. The
// ones a person picks join their font menu, kept on their account. Fonts
// that come with the app are always in the menu.

import { useEffect, useRef, useState } from "preact/hooks";
import { CheckIcon, CloseIcon } from "../drive/icons.tsx";
import { t, type MessageKey } from "../i18n.ts";
import { Dialog } from "../shell/dialog.tsx";
import { followLink } from "../shell/router.ts";
import { changeSettings } from "./docs-api.ts";
import { partName } from "./font-parts.ts";
import { type FontChoice, type FontKind, FONTS, fontStack, packIsOn, readyParts, shownPackFonts } from "./fonts.ts";

/** The most pack fonts a person keeps in their menu, as the server keeps
 * them (accordion-docs' `MY_FONTS`). */
export const MY_FONTS = 200;

const KINDS: [FontKind, MessageKey][] = [
  ["sans-serif", "docs.kindSansSerif"],
  ["serif", "docs.kindSerif"],
  ["display", "docs.kindDisplay"],
  ["handwriting", "docs.kindHandwriting"],
  ["monospace", "docs.kindMonospace"],
];

/** The parts in Settings' order, for the script filter. */
const PART_ORDER = [
  "latin",
  "cyrillic",
  "greek",
  "arabic",
  "hebrew",
  "armenian",
  "georgian",
  "ethiopic",
  "devanagari",
  "bengali",
  "gujarati",
  "gurmukhi",
  "kannada",
  "malayalam",
  "oriya",
  "tamil",
  "telugu",
  "sinhala",
  "thai",
  "lao",
  "khmer",
  "myanmar",
  "tibetan",
  "japanese",
  "korean",
  "chinese",
  "other",
];

/** The parts a font has files in: the app's own fonts count as Latin. */
function partsOf(font: FontChoice): readonly string[] {
  return font.pack?.parts ?? ["latin"];
}

export function MoreFontsDialog({
  mine,
  admin,
  onSaved,
  onClose,
}: {
  /** The pack fonts in the person's menu now. */
  mine: readonly string[];
  /** Whether the reader can turn the pack on in Settings. */
  admin: boolean;
  onSaved: (fonts: string[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<string[]>(() => [...mine]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<FontKind | "">("");
  const [part, setPart] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pack = shownPackFonts();
  const ready = readyParts();

  if (!packIsOn() || pack.length === 0) {
    return (
      <Dialog title={t("docs.moreFontsTitle")} class="more-fonts-dialog" onClose={onClose}>
        <p class="hint">{t(packIsOn() ? "docs.moreFontsComing" : "docs.moreFontsOff")}</p>
        {admin && !packIsOn() && (
          <p>
            <a href="/settings/fonts" onClick={followLink}>
              {t("docs.moreFontsSettings")}
            </a>
          </p>
        )}
        <div class="dialog-buttons">
          <span class="spacer" />
          <button type="button" class="secondary" onClick={onClose}>
            {t("dialog.close")}
          </button>
        </div>
      </Dialog>
    );
  }

  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const listed = [...FONTS, ...pack]
    .filter((font) => words.every((word) => font.name.toLocaleLowerCase().includes(word)))
    .filter((font) => !kind || font.kind === kind)
    .filter((font) => !part || partsOf(font).includes(part))
    .sort((a, b) => a.name.localeCompare(b.name));
  const full = chosen.length >= MY_FONTS;
  const toggle = (name: string) =>
    setChosen((now) => (now.includes(name) ? now.filter((each) => each !== name) : now.length < MY_FONTS ? [...now, name] : now));
  const save = () => {
    setSaving(true);
    setError("");
    changeSettings({ fonts: chosen }).then(
      (settings) => {
        onSaved(settings.fonts);
        onClose();
      },
      () => {
        setSaving(false);
        setError(t("docs.moreFontsFailed"));
      },
    );
  };

  return (
    <Dialog title={t("docs.moreFontsTitle")} class="more-fonts-dialog" onClose={onClose}>
      <div class="more-fonts-filters">
        <input
          type="search"
          aria-label={t("docs.moreFontsSearch")}
          placeholder={t("docs.moreFontsSearch")}
          autoFocus
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <select
          aria-label={t("docs.moreFontsKind")}
          value={kind}
          onChange={(event) => setKind(event.currentTarget.value as FontKind | "")}
        >
          <option value="">{t("docs.kindAll")}</option>
          {KINDS.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
        <select aria-label={t("docs.moreFontsScript")} value={part} onChange={(event) => setPart(event.currentTarget.value)}>
          <option value="">{t("docs.scriptAll")}</option>
          {PART_ORDER.filter((each) => ready.has(each)).map((each) => (
            <option key={each} value={each}>
              {partName(each)}
            </option>
          ))}
        </select>
      </div>
      <div class="more-fonts-body">
        <div class="more-fonts-all">
          {listed.length === 0 ? (
            <p class="hint">{t("docs.moreFontsNoMatch")}</p>
          ) : (
            <ul class="more-fonts-list" aria-label={t("docs.moreFontsList")}>
              {listed.map((font) => {
                const own = !font.pack;
                const on = own || chosen.includes(font.name);
                return (
                  <li key={font.name}>
                    <button
                      type="button"
                      class="more-fonts-row"
                      aria-pressed={on}
                      aria-disabled={own || (full && !on) ? "true" : undefined}
                      title={own ? t("docs.moreFontsAlways") : undefined}
                      onClick={() => !own && (on || !full) && toggle(font.name)}
                    >
                      <span class="more-fonts-check" aria-hidden="true">
                        {on && <CheckIcon />}
                      </span>
                      <FontName name={font.name} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <section class="more-fonts-mine" aria-label={t("docs.moreFontsMine")}>
          <h3>{t("docs.moreFontsMine")}</h3>
          {chosen.length === 0 ? (
            <p class="hint">{t("docs.moreFontsNone")}</p>
          ) : (
            <ul>
              {chosen.map((name) => (
                <li key={name}>
                  <FontName name={name} />
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={t("docs.moreFontsRemove", { font: name })}
                    title={t("docs.moreFontsRemove", { font: name })}
                    onClick={() => toggle(name)}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {full && <p class="hint">{t("docs.moreFontsFull", { count: MY_FONTS })}</p>}
        </section>
      </div>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="dialog-buttons">
        <span class="spacer" />
        <button type="button" class="secondary" onClick={onClose}>
          {t("docs.cancel")}
        </button>
        <button type="button" class="primary" disabled={saving} onClick={save}>
          {t("docs.moreFontsSave")}
        </button>
      </div>
    </Dialog>
  );
}

/** Shows a font's name in that font once it scrolls into view, so the
 * list fetches only the fonts someone sees. */
function FontName({ name }: { name: string }) {
  const element = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const shown = element.current;
    if (!shown || seen) return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        watcher.disconnect();
      }
    });
    watcher.observe(shown);
    return () => watcher.disconnect();
  }, [seen]);
  return (
    <span ref={element} class="more-fonts-name" style={seen ? { fontFamily: fontStack(name) } : undefined}>
      {name}
    </span>
  );
}
