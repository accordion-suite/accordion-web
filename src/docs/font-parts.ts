// The font pack's parts (decision 43), named in the reader's language with
// the browser's own names for scripts and languages, so no translations
// ship for them. Settings and Docs' More fonts both name them.

import { getLocale, t } from "../i18n.ts";

/** Each part's ISO 15924 script, or the language its fonts are for. */
const NAMES: Record<string, { script: string } | { language: string }> = {
  latin: { script: "Latn" },
  cyrillic: { script: "Cyrl" },
  greek: { script: "Grek" },
  arabic: { script: "Arab" },
  hebrew: { script: "Hebr" },
  armenian: { script: "Armn" },
  georgian: { script: "Geor" },
  ethiopic: { script: "Ethi" },
  devanagari: { script: "Deva" },
  bengali: { script: "Beng" },
  gujarati: { script: "Gujr" },
  gurmukhi: { script: "Guru" },
  kannada: { script: "Knda" },
  malayalam: { script: "Mlym" },
  oriya: { script: "Orya" },
  tamil: { script: "Taml" },
  telugu: { script: "Telu" },
  sinhala: { script: "Sinh" },
  thai: { script: "Thai" },
  lao: { script: "Laoo" },
  khmer: { script: "Khmr" },
  myanmar: { script: "Mymr" },
  tibetan: { script: "Tibt" },
  japanese: { language: "ja" },
  korean: { language: "ko" },
  chinese: { language: "zh" },
};

/** A part's name, such as "Cyrillic" or "Japanese". */
export function partName(part: string): string {
  const name = NAMES[part];
  if (!name) return t("fonts.otherScripts");
  try {
    const names =
      "script" in name
        ? new Intl.DisplayNames([getLocale()], { type: "script" })
        : new Intl.DisplayNames([getLocale()], { type: "language" });
    return names.of("script" in name ? name.script : name.language) ?? part;
  } catch {
    return part;
  }
}
