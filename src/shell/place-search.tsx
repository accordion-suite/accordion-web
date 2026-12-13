// The search box in an app's top bar, such as Notes' or Docs', which shows
// what was found on the app's search page, `{base}/search?q=`.

import { useEffect, useRef, useState } from "preact/hooks";

import { CloseIcon, SearchIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { navigate } from "./router.ts";

export function PlaceSearch({
  searched,
  label,
  base,
}: {
  /** The words searched for now, if any. */
  searched: string;
  /** What the box looks through, such as "Search notes". */
  label: string;
  /** The app's home, such as `/notes`, which an empty search goes back to. */
  base: string;
}) {
  const [words, setWords] = useState(searched);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setWords(searched), [searched]);
  return (
    <form
      class="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const q = words.trim();
        navigate(q ? `${base}/search?q=${encodeURIComponent(q)}` : `${base}/`);
      }}
    >
      <SearchIcon />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        autocomplete="off"
        value={words}
        onInput={(event) => setWords(event.currentTarget.value)}
      />
      {words && (
        <button
          type="button"
          class="icon-button search-clear"
          title={t("search.clear")}
          aria-label={t("search.clear")}
          onClick={() => {
            setWords("");
            input.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      )}
    </form>
  );
}
