// The search box in Settings' top bar. It lists matching pages and cards
// as the reader types, and choosing one opens its page with the card
// scrolled to and marked.

import { useEffect, useRef, useState } from "preact/hooks";

import { CloseIcon, SearchIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { navigate, onAddressChange } from "../shell/router.ts";
import { findSettings, type Found, type Page } from "./search.ts";

/** The card a page was opened for, kept with the address's history entry. */
export interface FindState {
  find: string;
}

export function SettingsSearch({ pages }: { pages: readonly Page[] }) {
  const [words, setWords] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const found = open ? findSettings(words, pages, (key) => t(key)) : [];
  const shown = found.length > 0 || (open && words.trim() !== "");

  // Choosing a result or going elsewhere puts the list away.
  useEffect(() => onAddressChange(() => setOpen(false)), []);

  function go(one: Found) {
    setOpen(false);
    setWords("");
    input.current?.blur();
    const state: FindState | null = one.card ? { find: one.card } : null;
    navigate(`/settings/${one.section}`, { state });
  }

  return (
    <form
      class="search settings-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const one = found[at] ?? found[0];
        if (one) go(one);
      }}
      onFocusOut={(event) => {
        // Leaving the box and its list puts the list away.
        const to = event.relatedTarget as Node | null;
        if (!to || !event.currentTarget.contains(to)) setOpen(false);
      }}
    >
      <SearchIcon />
      <input
        ref={input}
        type="text"
        enterkeyhint="search"
        role="combobox"
        aria-label={t("settings.search")}
        aria-expanded={shown}
        aria-controls="settings-found"
        aria-autocomplete="list"
        aria-activedescendant={found[at] ? `settings-found-${at}` : undefined}
        placeholder={t("settings.search")}
        autocomplete="off"
        value={words}
        onInput={(event) => {
          setWords(event.currentTarget.value);
          setOpen(true);
          setAt(0);
        }}
        onFocus={() => words && setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            if (found.length) setAt((at + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
          } else if (event.key === "Escape" && (open || words)) {
            // The list goes first, then the words.
            event.preventDefault();
            if (open && shown) setOpen(false);
            else setWords("");
          }
        }}
      />
      {words && (
        <button
          type="button"
          class="icon-button search-clear"
          title={t("search.clear")}
          aria-label={t("search.clear")}
          onClick={() => {
            setWords("");
            setOpen(false);
            input.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      )}
      {shown && (
        <ul id="settings-found" class="settings-found" role="listbox" aria-label={t("settings.searchResults")}>
          {found.length === 0 ? (
            <li class="settings-found-none" role="presentation">
              {t("settings.searchNone")}
            </li>
          ) : (
            found.map((one, index) => (
              <li
                key={`${one.section} ${one.card ?? ""}`}
                id={`settings-found-${index}`}
                role="option"
                aria-selected={index === at}
                // Pressing, not clicking, so the box keeps focus until it's
                // chosen.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => index !== at && setAt(index)}
                onClick={() => go(one)}
              >
                {/* A card, and where it is, or a page, and its group. */}
                <b>{one.card ?? one.place.split(" › ").at(-1)}</b>
                <span>{one.card ? one.place : one.place.split(" › ")[0]}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </form>
  );
}
