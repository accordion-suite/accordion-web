// The chips that narrow a list of mail, as in Gmail: three switches over
// any list, and on the search page, where to look, who it's from and to,
// and when it came.

import { useState } from "preact/hooks";

import { Filter, named } from "../drive/filter-bar.tsx";
import { CheckIcon } from "../drive/icons.tsx";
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
  return (
    <div class="filters" role="group" aria-label={t("search.filters")}>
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
    </div>
  );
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
