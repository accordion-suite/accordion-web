// Keeps a message saved as it's written: a moment after typing stops, and
// now and then while it goes on. Saves go one at a time, each from the
// version before it, so a draft open in two windows never loses either's
// words without asking.
//
// A new message is kept only once there's something in it, so opening the
// window and closing it leaves nothing behind.

import { ApiError } from "../api.ts";
import type { Draft, DraftText } from "./mail-api.ts";

/** What keeping a draft takes from the server, so tests can stand in for
 * it. */
export interface DraftServer {
  make(text: DraftText): Promise<Draft>;
  save(id: string, version: number, text: DraftText): Promise<{ version: number }>;
  load(id: string): Promise<Draft>;
}

/** `failed` is tried again by itself. `changed` is when another window
 * saved it, and `gone` when it was sent or deleted there: both wait for the
 * writer to choose. */
export type DraftState = "new" | "changed-here" | "saving" | "saved" | "failed" | "changed" | "gone";

/** How long after typing stops a draft is saved. */
export const PAUSE = 1500;
/** The longest a change waits while typing goes on. */
export const LONGEST = 10_000;
/** How long until a save that failed is tried again. */
const RETRY = 5000;

export class DraftKeeper {
  id: string | null;
  version: number;
  state: DraftState;
  /** Why the last save failed. */
  problem: unknown = null;
  readonly #server: DraftServer;
  readonly #onState: (keeper: DraftKeeper) => void;
  /** The newest text, when it isn't saved yet. */
  #unsaved: DraftText | null = null;
  /** The text as it was last saved. */
  #saved: string;
  #since = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | null = null;
  #stopped = false;

  constructor(server: DraftServer, onState: (keeper: DraftKeeper) => void, text: DraftText, draft: Draft | null) {
    this.#server = server;
    this.#onState = onState;
    this.id = draft?.id ?? null;
    this.version = draft?.version ?? 0;
    this.state = draft ? "saved" : "new";
    this.#saved = JSON.stringify(text);
  }

  /** The text as it is now. Nothing is saved if it's as it was. */
  change(text: DraftText): void {
    if (this.#stopped) return;
    if (JSON.stringify(text) === this.#saved && !this.#running) {
      this.#unsaved = null;
      clearTimeout(this.#timer);
      if (this.state === "changed-here") this.#show(this.id ? "saved" : "new");
      return;
    }
    const now = Date.now();
    if (!this.#unsaved) this.#since = now;
    this.#unsaved = text;
    if (this.state === "changed" || this.state === "gone") return;
    if (this.state !== "saving") this.#show("changed-here");
    this.#later(Math.max(0, Math.min(PAUSE, this.#since + LONGEST - now)));
  }

  /** Whether anything's waiting to be saved. */
  get waiting(): boolean {
    return this.#unsaved !== null || this.#running !== null;
  }

  /** Saves what's waiting now. Fails if that does. */
  async flush(): Promise<void> {
    clearTimeout(this.#timer);
    while (this.#running || this.#unsaved) {
      await this.#once();
      if (this.state === "failed" || this.state === "changed" || this.state === "gone") throw this.problem;
    }
  }

  /** Makes sure the draft exists, such as for adding a file to it. */
  async ensure(text: DraftText): Promise<string> {
    if (!this.id && !this.#unsaved) this.#unsaved = text;
    await this.flush();
    return this.id!;
  }

  /** After another window changed it: keeps this window's text. */
  async keepMine(text: DraftText): Promise<void> {
    if (this.state === "gone") {
      this.id = null;
      this.version = 0;
    } else {
      this.version = (await this.#server.load(this.id!)).version;
    }
    this.#unsaved = text;
    this.#show("changed-here");
    await this.flush();
  }

  /** Takes a draft as the server has it now. */
  take(draft: Draft, text: DraftText): void {
    clearTimeout(this.#timer);
    this.#unsaved = null;
    this.id = draft.id;
    this.version = draft.version;
    this.#saved = JSON.stringify(text);
    this.#show("saved");
  }

  /** Stops saving by itself. What's waiting is left unless it's flushed
   * first. */
  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#timer);
  }

  /** Goes on saving by itself after `stop`, such as when the window
   * couldn't close. */
  resume(): void {
    this.#stopped = false;
    if (this.#unsaved) this.#later(RETRY);
  }

  #later(wait: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#once(), wait);
  }

  /** Saves once, or waits for the save that's going. What's typed
   * meanwhile waits for its own turn. */
  #once(): Promise<void> {
    this.#running ??= this.#save().finally(() => (this.#running = null));
    return this.#running;
  }

  async #save(): Promise<void> {
    const text = this.#unsaved;
    if (!text) return;
    this.#unsaved = null;
    this.#show("saving");
    try {
      if (this.id) {
        this.version = (await this.#server.save(this.id, this.version, text)).version;
      } else {
        const draft = await this.#server.make(text);
        this.id = draft.id;
        this.version = draft.version;
        this.made?.(draft);
      }
      this.#saved = JSON.stringify(text);
      this.problem = null;
      this.#since = Date.now();
      this.#show(this.#unsaved ? "changed-here" : "saved");
      if (this.#unsaved && !this.#stopped) this.#later(PAUSE);
    } catch (problem) {
      this.#unsaved ??= text;
      this.problem = problem;
      const status = problem instanceof ApiError ? problem.status : 0;
      if (status === 412) this.#show("changed");
      else if (this.id && (status === 404 || status === 409)) this.#show("gone");
      else {
        this.#show("failed");
        if (!this.#stopped) this.#later(RETRY);
      }
    }
  }

  /** Called with a new draft once it's made, which can bring files, as a
   * forward's does. */
  made: ((draft: Draft) => void) | undefined;

  #show(state: DraftState): void {
    this.state = state;
    this.#onState(this);
  }
}
