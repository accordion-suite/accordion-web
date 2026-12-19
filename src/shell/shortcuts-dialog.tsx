// The keyboard shortcuts dialog every app shares: a search box, the groups
// as tabs down the side, and one group's shortcuts at a time, as Google
// Drive's. A search looks through every group.

import type { ComponentChildren } from "preact";
import { useId, useRef, useState } from "preact/hooks";

import { CloseIcon, SearchIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { Dialog } from "./dialog.tsx";
import { findShortcuts, isApple, keyCaps, type Keys, type ShortcutGroup } from "./keycaps.ts";

export type { Keys, ShortcutGroup } from "./keycaps.ts";

function Caps({ keys, apple }: { keys: string; apple: boolean }) {
  return (
    <span class="keycaps">
      {keyCaps(keys, apple).map((cap, at) => (
        <kbd key={at}>{cap}</kbd>
      ))}
    </span>
  );
}

function KeysShown({ keys, apple }: { keys: Keys; apple: boolean }) {
  if (typeof keys === "string") return <Caps keys={keys} apple={apple} />;
  if ("then" in keys) {
    return (
      <span class="keys">
        <Caps keys={keys.then[0]} apple={apple} />
        <span class="keys-word">{t("shortcuts.then")}</span>
        <Caps keys={keys.then[1]} apple={apple} />
      </span>
    );
  }
  return (
    <>
      <KeysShown keys={keys.or[0]} apple={apple} />
      <span class="keys-word">{t("shortcuts.or")}</span>
      <KeysShown keys={keys.or[1]} apple={apple} />
    </>
  );
}

/** `text` with the first place it has `words` marked. */
function Marked({ text, words }: { text: string; words: string }) {
  const wanted = words.trim().toLowerCase();
  const at = wanted ? text.toLowerCase().indexOf(wanted) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + wanted.length)}</mark>
      {text.slice(at + wanted.length)}
    </>
  );
}

function Shortcuts({ group, words, apple }: { group: ShortcutGroup; words: string; apple: boolean }) {
  return (
    <section>
      <h3>{group.title}</h3>
      <dl>
        {group.shortcuts.map(([keys, does]) => (
          <div key={does}>
            <dt>
              <Marked text={does} words={words} />
            </dt>
            <dd>
              <KeysShown keys={keys} apple={apple} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Lists an app's keyboard shortcuts by group. */
export function ShortcutsDialog({
  groups,
  onClose,
  children,
}: {
  groups: readonly ShortcutGroup[];
  onClose: () => void;
  /** What goes under the list, such as a switch for the shortcuts. */
  children?: ComponentChildren;
}) {
  const [words, setWords] = useState("");
  const [chosen, setChosen] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const apple = isApple();
  const searching = words.trim() !== "";
  const found = findShortcuts(groups, words);
  const count = found.reduce((sum, group) => sum + group.shortcuts.length, 0);
  const current = groups[chosen];
  const shown = searching ? found.filter((group) => group.shortcuts.length > 0) : current ? [current] : [];

  function choose(at: number) {
    setChosen(at);
    setWords("");
    if (panel.current) panel.current.scrollTop = 0;
  }

  // Arrow keys go from tab to tab, and the tab gone to shows its group.
  function tabKeys(event: KeyboardEvent) {
    const last = groups.length - 1;
    const step: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let at: number;
    const by = step[event.key];
    if (by) at = (chosen + by + groups.length) % groups.length;
    else if (event.key === "Home") at = 0;
    else if (event.key === "End") at = last;
    else return;
    event.preventDefault();
    choose(at);
    tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[at]?.focus();
  }

  return (
    <Dialog title={t("shortcuts.title")} class="shortcuts" onClose={onClose}>
      <button type="button" class="icon-button dialog-close" aria-label={t("dialog.close")} onClick={onClose}>
        <CloseIcon />
      </button>
      <div class="search" role="search">
        <SearchIcon />
        <input
          type="search"
          aria-label={t("shortcuts.find")}
          placeholder={t("shortcuts.find")}
          autocomplete="off"
          // Not on touch screens, where it would bring up the keyboard.
          autofocus={matchMedia("(pointer: fine)").matches}
          value={words}
          onInput={(event) => {
            setWords(event.currentTarget.value);
            if (panel.current) panel.current.scrollTop = 0;
          }}
          onKeyDown={(event) => {
            // Escape empties the box first, then closes the dialog.
            if (event.key === "Escape" && words) {
              event.preventDefault();
              event.stopPropagation();
              setWords("");
            }
          }}
        />
      </div>
      <p class="visually-hidden" role="status">
        {searching ? t("shortcuts.found", { count }) : ""}
      </p>
      <div class={groups.length > 1 ? "shortcuts-body" : "shortcuts-body single"}>
        {groups.length > 1 && (
          <div
            ref={tabs}
            class="shortcuts-tabs"
            role="tablist"
            aria-orientation="vertical"
            aria-label={t("shortcuts.groups")}
            onKeyDown={tabKeys}
          >
            {groups.map((group, at) => (
              <button
                key={group.title}
                type="button"
                role="tab"
                id={`${id}-tab-${at}`}
                aria-controls={`${id}-panel`}
                aria-selected={!searching && at === chosen}
                tabIndex={at === chosen ? 0 : -1}
                class={searching && found[at]?.shortcuts.length === 0 ? "empty" : undefined}
                onClick={() => choose(at)}
              >
                <span>{group.title}</span>
                {searching && <span class="shortcuts-count">{found[at]?.shortcuts.length ?? 0}</span>}
              </button>
            ))}
          </div>
        )}
        <div
          ref={panel}
          id={`${id}-panel`}
          class="shortcuts-panel"
          role={groups.length > 1 ? "tabpanel" : undefined}
          aria-labelledby={groups.length > 1 && !searching ? `${id}-tab-${chosen}` : undefined}
          tabIndex={0}
        >
          {shown.length > 0 ? (
            shown.map((group) => <Shortcuts key={group.title} group={group} words={words} apple={apple} />)
          ) : (
            <p class="hint">{t("shortcuts.none")}</p>
          )}
        </div>
      </div>
      {children && <div class="shortcuts-foot">{children}</div>}
    </Dialog>
  );
}
