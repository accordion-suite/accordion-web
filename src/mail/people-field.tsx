// Who a message goes to: each person in a box, with people on this server
// and ones the reader has written to before suggested as a name is typed.

import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";

import { CloseIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";
import { MailFace } from "./conversation-list.tsx";
import type { Person } from "./mail-api.ts";
import { addressProblem, type Directory, groupAt, localPerson, peopleIn, suggestions, withoutRepeats } from "./people.ts";

const PROBLEMS = { invalid: "mail.notAnAddress", nobody: "mail.nobodyHere", elsewhere: "mail.notOnServer" } as const;

/** Why mail can't go to `person`, in words, or null if it can. */
export function problemWith(person: Person, directory: Directory): string | null {
  const problem = addressProblem(person.address, directory);
  return problem && t(PROBLEMS[problem], { address: person.address });
}

export function PeopleField({
  label,
  people,
  directory,
  autofocus,
  onChange,
  children,
}: {
  label: string;
  people: readonly Person[];
  directory: Directory;
  autofocus?: boolean;
  onChange: (people: Person[]) => void;
  /** Buttons at the end of the line. */
  children?: ComponentChildren;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState(0);
  const [closed, setClosed] = useState(false);
  const found = closed ? [] : suggestions(typed, directory, people);
  const at = Math.min(chosen, found.length - 1);

  useEffect(() => {
    if (autofocus) input.current?.focus();
  }, []);

  function add(more: readonly Person[]) {
    setTyped("");
    setChosen(0);
    if (more.length > 0) onChange(withoutRepeats([...people, ...more.map((person) => named(person, directory))]));
  }

  /** What's typed, or the person it suggests unless it's an address. */
  function take(): boolean {
    if (typed.trim() === "") return false;
    const person = found[at];
    if (person && !typed.includes("@")) add([person]);
    else add(peopleIn(typed));
    return true;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        if (found.length === 0) return;
        setChosen((at + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
        break;
      case "Enter":
        if (event.ctrlKey || event.metaKey) return;
        take();
        break;
      case "Tab":
        // On to the next field, after what's typed here is taken.
        take();
        return;
      case ",":
      case ";":
        take();
        break;
      case "Backspace":
        if (typed !== "" || people.length === 0) return;
        onChange(people.slice(0, -1));
        break;
      case "Escape":
        if (found.length === 0) return;
        event.stopPropagation();
        setClosed(true);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div
      class="mail-field"
      onMouseDown={(event) => {
        // The whole line is the field.
        if (!(event.target as Element).closest("button, input, .mail-suggested")) {
          event.preventDefault();
          input.current?.focus();
        }
      }}
    >
      <label for={id}>{label}</label>
      <div class="mail-people">
        {people.map((person) => {
          const name = person.name || person.address;
          const problem = problemWith(person, directory);
          return (
            <span key={person.address} class={problem ? "mail-person problem" : "mail-person"} title={problem ?? person.address}>
              <MailFace person={person} />
              <span>{name}</span>
              {problem && <span class="visually-hidden">({problem})</span>}
              <button
                type="button"
                aria-label={t("mail.removePerson", { name })}
                onClick={() => {
                  onChange(people.filter((other) => other !== person));
                  input.current?.focus();
                }}
              >
                <CloseIcon />
              </button>
            </span>
          );
        })}
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="email"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={found.length > 0}
          aria-controls={`${id}-found`}
          aria-activedescendant={found.length > 0 ? `${id}-${at}` : undefined}
          value={typed}
          onInput={(event) => {
            const value = event.currentTarget.value;
            setClosed(false);
            setChosen(0);
            setTyped(value);
          }}
          onPaste={(event) => {
            // A pasted list of addresses goes in at once.
            const pasted = peopleIn(event.clipboardData?.getData("text/plain") ?? "");
            if (typed !== "" || !pasted.some((person) => person.address.includes("@"))) return;
            event.preventDefault();
            add(pasted);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (typed.trim() !== "") add(peopleIn(typed));
          }}
        />
        {found.length > 0 && (
          <ul id={`${id}-found`} class="mail-suggested" role="listbox" aria-label={t("mail.suggested")}>
            {found.map((person, index) => (
              <li
                key={person.address}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === at}
                // Before the field loses focus and takes what's typed.
                onMouseDown={(event) => {
                  event.preventDefault();
                  add([person]);
                }}
                onMouseMove={() => setChosen(index)}
              >
                <MailFace person={person} />
                <span>
                  <b>{person.name || person.address}</b>
                  {person.name && <span>{person.address}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </div>
  );
}

/** A person as they're kept in the message, with their name here. */
function named(person: Person, directory: Directory): Person {
  const name = person.name || localPerson(person.address, directory)?.name || groupAt(person.address, directory)?.name;
  return { name: name || null, address: person.address };
}
