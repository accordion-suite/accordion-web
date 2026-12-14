// Who mail can go to, and what people type to say so.

import { useEffect, useState } from "preact/hooks";

import { api } from "../api.ts";
import type { Person } from "./mail-api.ts";

/** Someone on this server. */
export interface LocalPerson {
  id: string;
  name: string;
  address: string;
  me: boolean;
}

export interface Directory {
  people: LocalPerson[];
  /** Every name after the @ that's this server's, such as one it had
   * before. The same people are at each. */
  hosts: string[];
}

const NOBODY: Directory = { people: [], hosts: [] };
let directory = NOBODY;
const listeners = new Set<(directory: Directory) => void>();

/** Everyone on this server, for suggesting and showing them. Until they're
 * loaded, there's nobody. */
export function useDirectory(): Directory {
  const [found, setFound] = useState(directory);
  useEffect(() => {
    listeners.add(setFound);
    setFound(directory);
    return () => void listeners.delete(setFound);
  }, []);
  return found;
}

/** Loads everyone again. */
export function loadDirectory(): Promise<void> {
  return api<Directory>("GET", "/api/mail/people").then(
    (found) => {
      directory = found;
      for (const listener of listeners) listener(found);
    },
    // Addresses can still be typed, and the server checks them.
    () => undefined,
  );
}

function split(address: string): [string, string] | null {
  const at = address.lastIndexOf("@");
  return at > 0 ? [address.slice(0, at).toLowerCase(), address.slice(at + 1).toLowerCase()] : null;
}

/** Who on this server has an address, at any name the server has had. */
export function localPerson(address: string, { people, hosts }: Directory): LocalPerson | undefined {
  const parts = split(address.trim());
  if (!parts || !hosts.includes(parts[1])) return undefined;
  return people.find((person) => split(person.address)?.[0] === parts[0]);
}

/** Why mail can't go to an address: it isn't one, nobody here has it, or
 * it's on another server. Null if it can, or until everyone's loaded. */
export function addressProblem(address: string, directory: Directory): "invalid" | "nobody" | "elsewhere" | null {
  if (!isAddress(address)) return "invalid";
  if (directory.hosts.length === 0 || localPerson(address, directory)) return null;
  return directory.hosts.includes(split(address)![1]) ? "nobody" : "elsewhere";
}

export function isAddress(text: string): boolean {
  return /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\].]+(\.[^\s@<>(),;:"[\].]+)+$/.test(text.trim());
}

/** The people typed or pasted in a field, such as
 * `Kim <kim@example.com>, sam@example.com`. A name in quotes can have
 * commas. What isn't an address is kept as it is, to be put right. */
export function peopleIn(text: string): Person[] {
  const parts = text.match(/(?:"[^"]*"|<[^>]*>|[^,;\n"<])+/g) ?? [];
  return parts.flatMap((part): Person[] => {
    const typed = part.trim();
    if (typed === "") return [];
    const named = /^(.*)<([^<>]*)>$/s.exec(typed);
    if (!named) return [{ name: null, address: typed.replace(/^mailto:/i, "") }];
    const name = named[1]!
      .trim()
      .replace(/^"(.*)"$/s, "$1")
      .trim();
    return [{ name: name || null, address: named[2]!.trim() }];
  });
}

/** The most people suggested at once. */
export const MAX_SUGGESTED = 8;

/** The people whose name, a word of it, or address starts with what's
 * typed, those whose name starts with it first. `taken` are left out. */
export function suggestions(typed: string, people: readonly LocalPerson[], taken: readonly Person[]): LocalPerson[] {
  const wanted = typed.trim().toLocaleLowerCase();
  if (wanted === "") return [];
  const addresses = new Set(taken.map((person) => person.address.toLowerCase()));
  const scored: [number, LocalPerson][] = [];
  for (const person of people) {
    if (addresses.has(person.address.toLowerCase())) continue;
    const name = person.name.toLocaleLowerCase();
    if (name.startsWith(wanted)) scored.push([0, person]);
    else if (name.split(/\s+/).some((word) => word.startsWith(wanted)) || person.address.toLowerCase().startsWith(wanted)) {
      scored.push([1, person]);
    }
  }
  return scored
    .sort((a, b) => a[0] - b[0])
    .slice(0, MAX_SUGGESTED)
    .map(([, person]) => person);
}

/** `people` without anyone named twice. */
export function withoutRepeats(people: readonly Person[]): Person[] {
  const seen = new Set<string>();
  return people.filter((person) => {
    const address = person.address.toLowerCase();
    return !seen.has(address) && seen.add(address);
  });
}
