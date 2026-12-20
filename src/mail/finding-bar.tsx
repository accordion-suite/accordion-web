// The chips that narrow a list of mail, as in Gmail: three switches over
// any list, and on the search page, where to look, who it's from and to,
// and when it came.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { Filter, named } from "../drive/filter-bar.tsx";
import { CheckIcon, MoreIcon } from "../drive/icons.tsx";
import { MODIFIED } from "../drive/search.ts";
import { formatCalendarDay, formatCalendarDays, t } from "../i18n.ts";
import { Face } from "../shell/avatar.tsx";
import { Dialog } from "../shell/dialog.tsx";
import { navigate } from "../shell/router.ts";
import { anyFind, type Find, NOTHING } from "./finding.ts";
import { type MailView, viewPath } from "./lists.ts";
import { type LocalPerson, localPerson, useDirectory } from "./people.ts";

/** The choice of dates that opens a dialog. */
const CHOOSE = "choose";

export function FindBar({ view, places }: { view: MailView; places: readonly [string, string][] }) {
  const { people } = useDirectory();
  const [dates, setDates] = useState(false);
  const { find } = view;
  const change = (next: Partial<Find>) => navigate(viewPath({ ...view, find: { ...find, ...next } }));
  const { strip, more, over, open, setOpen } = useFiltersFit();
  return (
    <>
      <div
        ref={strip}
        class={over ? (open ? "filters fits-not open" : "filters fits-not") : "filters"}
        role="group"
        aria-label={t("search.filters")}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open && !event.defaultPrevented) {
            event.preventDefault();
            setOpen(false);
            more.current?.focus();
          }
        }}
      >
        {view.search && (
          <>
            <Filter
              label={t("mail.findIn")}
              choices={places}
              chosen={find.in}
              any={t("mail.allMail")}
              onChoose={(value) => change({ in: value })}
            />
            <PersonFilter label={t("mail.from")} people={people} chosen={find.from} onChoose={(from) => change({ from })} />
            <PersonFilter label={t("mail.toField")} people={people} chosen={find.to} onChoose={(to) => change({ to })} />
            <Filter
              label={t("mail.date")}
              choices={[
                ...named(MODIFIED),
                ...(find.date === "custom" ? [["custom", datesText(find)] as [string, string]] : []),
                [CHOOSE, t("mail.chooseDates")],
              ]}
              chosen={find.date}
              any={t("search.anyTime")}
              onChoose={(date) => (date === CHOOSE ? setDates(true) : change({ date, start: "", end: "" }))}
            />
          </>
        )}
        <Switch label={t("mail.unread")} on={find.unread} onChange={(unread) => change({ unread })} />
        {view.list !== "starred" && (
          <Switch label={t("mail.starred")} on={find.starred} onChange={(starred) => change({ starred })} />
        )}
        <Switch label={t("mail.hasAttachment")} on={find.files} onChange={(files) => change({ files })} />
        {(view.search ? anyFind({ ...find, q: "" }) || find.in !== "" : anyFind(find)) && (
          <button type="button" class="link" onClick={() => navigate(viewPath({ ...view, find: { ...NOTHING, q: find.q } }))}>
            {t("search.clearFilters")}
          </button>
        )}
      </div>
      {over && (
        <button
          ref={more}
          type="button"
          class="icon-button mail-more-filters"
          title={t("mail.moreFilters")}
          aria-label={t("mail.moreFilters")}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <MoreIcon />
        </button>
      )}
      {dates && (
        <DatesDialog
          find={find}
          onChosen={(start, end) => {
            setDates(false);
            change({ date: "custom", start, end });
          }}
          onClose={() => setDates(false)}
        />
      )}
    </>
  );
}

/** Keeps the filters on one line, as tall as the buttons for what's
 * selected, so selecting doesn't move the list, and never scrolling, which
 * a mouse can't do. The ones that don't fit,
 * such as beside the reading pane, wait behind More filters, which shows
 * every filter over the list, as Docs' More tools does. */
function useFiltersFit() {
  const strip = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(false);
  const fit = useRef(() => {});
  fit.current = () => {
    const filters = strip.current;
    if (!filters) return;
    // Measured on one line with every filter shown and the button out of
    // the way, so what they need decides, not where they wrap.
    const button = more.current;
    filters.classList.remove("fits-not", "open");
    if (button) button.style.display = "none";
    const chips = [...filters.children] as HTMLElement[];
    for (const chip of chips) chip.inert = false;
    const needs = filters.scrollWidth > filters.clientWidth + 0.5;
    // Open, the first line goes where the filters are, however tall the
    // fonts make them.
    const row = filters.offsetParent ?? filters;
    const top = (chips[0]?.getBoundingClientRect().top ?? 0) - row.getBoundingClientRect().top;
    filters.style.setProperty("--filters-top", `${top}px`);
    if (button) button.style.display = "";
    if (needs) filters.classList.add("fits-not");
    if (needs && open) filters.classList.add("open");
    setOver(needs);
    if (!needs) {
      setOpen(false);
      return;
    }
    // Put away, the ones that don't fit whole are hidden, so Tab skips
    // them, and open, they all show over the list from where they start.
    filters.style.setProperty("--filters-left", `${filters.offsetLeft}px`);
    const end = filters.getBoundingClientRect().right - parseFloat(getComputedStyle(filters).paddingRight);
    for (const chip of chips) chip.inert = !open && chip.getBoundingClientRect().right > end + 0.5;
  };
  // Filters come and go with the list and the search.
  useLayoutEffect(() => fit.current());
  useEffect(() => {
    const filters = strip.current;
    if (!filters) return;
    const watcher = new ResizeObserver(() => fit.current());
    // The row the filters are in, whose width doesn't depend on theirs.
    watcher.observe(filters.parentElement ?? filters);
    void document.fonts.ready.then(() => fit.current());
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!open) return;
    // A press outside the filters, their menus, and the button puts them
    // away.
    const press = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest(".filters, .mail-more-filters, .menu, dialog")) setOpen(false);
    };
    document.addEventListener("pointerdown", press);
    return () => document.removeEventListener("pointerdown", press);
  }, [open]);
  return { strip, more, over, open, setOpen };
}

/** A chip that's on or off. */
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" class={on ? "chip switch chosen" : "chip switch"} aria-pressed={on} onClick={() => onChange(!on)}>
      {on && <CheckIcon />}
      {label}
    </button>
  );
}

function PersonFilter({
  label,
  people,
  chosen,
  onChoose,
}: {
  label: string;
  people: readonly LocalPerson[];
  chosen: string;
  onChoose: (address: string) => void;
}) {
  const directory = useDirectory();
  // Someone on this server is the same at every address they've had.
  const value = localPerson(chosen, directory)?.address ?? chosen;
  const choices = [...people]
    .sort((a, b) => Number(b.me) - Number(a.me))
    .map((person): [string, string] => [person.address, person.me ? t("mail.findMe") : person.name]);
  if (value && !choices.some(([address]) => address === value)) choices.push([value, value]);
  return (
    <Filter
      label={label}
      choices={choices}
      chosen={value}
      any={t("filters.anyone")}
      icon={(address) => {
        const person = people.find((one) => one.address === address);
        return (
          <span class="avatar tiny">
            <Face user={person?.id} name={person?.name ?? address} />
          </span>
        );
      }}
      onChoose={onChoose}
    />
  );
}

function datesText({ start, end }: Find): string {
  if (start && end) return formatCalendarDays(start, end);
  return start ? t("search.since", { from: formatCalendarDay(start) }) : t("search.until", { to: formatCalendarDay(end) });
}

function DatesDialog({
  find,
  onChosen,
  onClose,
}: {
  find: Find;
  onChosen: (start: string, end: string) => void;
  onClose: () => void;
}) {
  const [start, setStart] = useState(find.start);
  const [end, setEnd] = useState(find.end);
  const wrong = start !== "" && end !== "" && end < start;
  return (
    <Dialog title={t("search.between")} class="mail-dates" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!wrong && (start || end)) onChosen(start, end);
        }}
      >
        <div class="option-dates">
          <label>
            {t("search.from")}
            <input type="date" value={start} onInput={(event) => setStart(event.currentTarget.value)} />
          </label>
          <label>
            {t("search.to")}
            <input type="date" value={end} onInput={(event) => setEnd(event.currentTarget.value)} />
          </label>
        </div>
        {wrong && (
          <p class="error" role="alert">
            {t("mail.datesWrong")}
          </p>
        )}
        <div class="dialog-buttons">
          <button type="button" class="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </button>
          <button type="submit" disabled={wrong || (!start && !end)}>
            {t("search.search")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
