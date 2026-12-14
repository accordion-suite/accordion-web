// What a list of mail is narrowed to, kept in the page's address, so going
// back, a reload, or a bookmark finds the same messages. A list has three
// switches, and the search page has the rest too.

import { modifiedRange } from "../drive/search.ts";

export interface Find {
  /** Words anywhere in a message. */
  q: string;
  /** On the search page, the list to look in, or "" for all mail. */
  in: string;
  /** An address, or words in someone's name. */
  from: string;
  to: string;
  /** One of Drive's choices of dates, or "custom" for `start` and `end`. */
  date: string;
  /** Dates as `YYYY-MM-DD`, in the reader's time zone, both included. */
  start: string;
  end: string;
  unread: boolean;
  starred: boolean;
  files: boolean;
}

export const NOTHING: Find = {
  q: "",
  in: "",
  from: "",
  to: "",
  date: "",
  start: "",
  end: "",
  unread: false,
  starred: false,
  files: false,
};

const TEXTS = ["q", "in", "from", "to", "date", "start", "end"] as const;
const SWITCHES = ["unread", "starred", "files"] as const;

/** What an address's query asks for. A list that isn't the search page
 * has only the switches. */
export function readFind(query: string, search: boolean): Find {
  const asked = new URLSearchParams(query);
  const find = { ...NOTHING };
  if (search) for (const name of TEXTS) find[name] = asked.get(name)?.trim() ?? "";
  for (const name of SWITCHES) find[name] = asked.get(name) === "true";
  return find;
}

/** The query for an address, such as "?q=tax&files=true", or "" for
 * nothing. */
export function findQuery(find: Find): string {
  const query = new URLSearchParams();
  for (const name of TEXTS) {
    if (find[name] && ((name !== "start" && name !== "end") || find.date === "custom")) query.set(name, find[name]);
  }
  for (const name of SWITCHES) if (find[name]) query.set(name, "true");
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** Whether anything narrows the list, apart from where it looks. */
export function anyFind(find: Find): boolean {
  return TEXTS.some((name) => name !== "in" && find[name] !== "") || SWITCHES.some((name) => find[name]);
}

/** `find` as the API takes it, with its dates as times. */
export function findParams(find: Find, now = new Date()): [string, string][] {
  const params: [string, string][] = [];
  for (const name of ["q", "from", "to"] as const) if (find[name]) params.push([name, find[name]]);
  for (const name of SWITCHES) if (find[name]) params.push([name, "true"]);
  const { after, before } = modifiedRange(find.date, now, find.start, find.end);
  if (after) params.push(["since", after]);
  if (before) params.push(["until", before]);
  return params;
}
