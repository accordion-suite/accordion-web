// Docs' API (accordion-docs' `src/api.rs`). Renaming, sharing, and the
// trash go through Drive's, since a document is a file like any other.

import { api, ApiError, send } from "../api.ts";
import type { PlaceFolder } from "../shell/place-folder.ts";
import { t } from "../i18n.ts";
import { defaultPageSize, newPageSetup, type PageSetup, type PageSize } from "./page-setup.ts";

export interface DocumentInfo {
  id: string;
  /** The file's name, with `.html`. */
  name: string;
  folder: string | null;
  modified_at: string;
  /** A commenter views and comments, but can't change the text. */
  access: "owner" | "manager" | "editor" | "commenter" | "viewer";
  /** Who owns it, for a document someone shared. */
  owner: string | null;
  /** The contents' SHA-256, which the thumbnail's address carries. */
  sha256: string | null;
  /** "page" once the server has made the document's thumbnail, its first
   * lines with their headings and styles. */
  thumbnail: "page" | null;
  /** Changes each time the server makes the thumbnail again. */
  thumbnail_version: string | null;
}

/** The reader's documents and the ones shared with them, and the folders
 * in their Docs place. With `q`, only documents whose name or text has
 * every word, those whose names do first. */
export function listDocuments(q?: string): Promise<{ top: string; documents: DocumentInfo[]; folders: PlaceFolder[] }> {
  return api("GET", `/api/docs/documents${q ? `?q=${encodeURIComponent(q)}` : ""}`);
}

/** A document in the reader's trash. */
export interface TrashedDocument extends DocumentInfo {
  trashed_at: string;
}

/** The reader's documents in Drive's trash that were in their Docs place,
 * most recently trashed first. */
export function listTrash(): Promise<{ documents: TrashedDocument[] }> {
  return api("GET", "/api/docs/trash");
}

export function restoreDocument(id: string): Promise<DocumentInfo> {
  return api("POST", `/api/docs/trash/${id}/restore`);
}

export function deleteForever(id: string): Promise<void> {
  return api("DELETE", `/api/docs/trash/${id}`);
}

/** Deletes every document in the trash for good. Other files in Drive's
 * trash stay. */
export function emptyTrash(): Promise<void> {
  return api("DELETE", "/api/docs/trash");
}

/** Makes a new document on `page`'s paper. `state` is the co-editing
 * state of one started in the browser, which the file keeps as its own;
 * without it, the document is empty. `name` is a template's, without
 * `.html`; without it, the document is untitled. One from a template goes
 * to the front of the reader's recent templates. `folder` is one in the
 * reader's Docs place; without it, the document goes at the top. */
export function createDocument(
  page: PageSize,
  state?: Uint8Array,
  name?: string,
  template?: TemplateSource,
  folder?: string | null,
): Promise<DocumentInfo> {
  return api("POST", "/api/docs/documents", {
    page,
    ...(folder ? { folder } : {}),
    ...(state ? { state: toBase64(state) } : {}),
    ...(name ? { name } : {}),
    ...(template ? { template: "builtIn" in template ? { built_in: template.builtIn } : { document: template.document } } : {}),
  });
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/** Copies a document, with everyone's latest edits, beside it if the
 * reader can add to its folder and to their own Docs if not. A name that's
 * taken gets a number. */
/** Copies a document, with its comments if `comments`. */
export function copyDocument(id: string, name: string, comments: boolean): Promise<DocumentInfo> {
  return api("POST", `/api/docs/documents/${id}/copy`, { name, comments });
}

export function openDocument(id: string): Promise<DocumentInfo> {
  return api("GET", `/api/docs/documents/${id}`);
}

/** Renames a document through Drive. A name without `.html` gets it, so
 * the file stays a document. */
export async function renameDocument(id: string, name: string): Promise<string> {
  const trimmed = name.trim();
  const named = /\.html$/i.test(trimmed) ? trimmed : `${trimmed}.html`;
  await api("PATCH", `/api/drive/items/${id}`, { name: named });
  return named;
}

/** Adds a picture to a document. The server checks it and shrinks it to
 * 2,560 pixels on its longer side, and replies with its hash, which the
 * editor's picture keeps. */
export function addPicture(id: string, file: Blob): Promise<{ hash: string; width: number; height: number }> {
  return send("POST", `/api/docs/documents/${id}/images`, {
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
}

/** Where a picture in a document is, by its hash. */
export function pictureAddress(id: string, hash: string): string {
  return `/api/docs/documents/${id}/images/${hash}`;
}

/** Where a new, blank document opens. It has no file until something in
 * it changes, so one opened and left leaves nothing behind. */
export const NEW_DOCUMENT_PATH = "/docs/new";

/** A new document's address that saves it in `folder` once it gets its
 * file, or `path` as it is without one. */
export function inFolder(path: string, folder: string | null | undefined): string {
  if (!folder) return path;
  return `${path}${path.includes("?") ? "&" : "?"}folder=${encodeURIComponent(folder)}`;
}

/** Where a document opens. */
export function documentPath(id: string): string {
  return `/docs/d/${id}`;
}

/** The formats a document downloads in, by file name extension. */
export type DownloadFormat = "docx" | "odt" | "html" | "md";

/** The document to keep, with everyone's latest edits: "html" is the file
 * itself, which any browser opens, and the others are Word, OpenDocument,
 * and Markdown files the server writes from it. `pages` is the page each
 * table of contents entry is on, as the editor shows them. */
export function downloadAddress(id: string, format: DownloadFormat, pages: readonly number[] | null = null): string {
  const address = `/api/docs/documents/${id}/download?as=${format}`;
  return pages?.length ? `${address}&pages=${pages.join(".")}` : address;
}

/** A version of a document, newest first in a list, where the first is
 * the current one (accordion-docs' `api/versions.rs`). */
export interface DocVersion {
  id: string;
  number: number;
  size: number;
  created_at: string;
  /** The name someone gave it, which keeps it past the retention period. */
  name: string | null;
  /** The people whose changes went into it, in the order they first did. */
  people: { user: string; display_name: string }[];
}

/** Where a document's version history opens, showing `version` if given. */
export function historyPath(id: string, version?: string | null): string {
  return version ? `/docs/d/${id}/history?version=${version}` : `/docs/d/${id}/history`;
}

/** Every version of a document, newest first. Editors only. */
export async function listVersions(id: string): Promise<DocVersion[]> {
  return (await api<{ versions: DocVersion[] }>("GET", `/api/docs/documents/${id}/versions`)).versions;
}

/** A version to show, as a co-editing state to apply to an empty Y.Doc. */
export function versionState(id: string, version: string): Promise<Uint8Array> {
  return fetchState(`/api/docs/documents/${id}/versions/${version}`);
}

/** A co-editing state the server sends as it is. */
async function fetchState(address: string): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(address);
  } catch {
    throw new ApiError(0, t("error.offline"));
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(response.status, typeof data.error === "string" ? data.error : t("error.problem"));
  }
  return new Uint8Array(await response.arrayBuffer());
}

/** Names a version, or the current one, as `"current"`, after saving
 * everyone's typing. An empty name removes it. */
export function nameVersion(id: string, version: string, name: string): Promise<DocVersion> {
  const path = `/api/docs/documents/${id}/versions/${version}/name`;
  return name.trim() ? api("PUT", path, { name }) : api("DELETE", path);
}

/** Makes a version current again, as a new version. `previous` is the one
 * that was current before, which Undo restores. */
export function restoreVersion(id: string, version: string): Promise<{ version: DocVersion; previous: string }> {
  return api("POST", `/api/docs/documents/${id}/versions/${version}/restore`);
}

/** A new document from a version, without comments. */
export function copyVersion(id: string, version: string, name: string): Promise<DocumentInfo> {
  return api("POST", `/api/docs/documents/${id}/versions/${version}/copy`, { name });
}

/** A group in the template gallery. */
export type TemplateGroup = "personal" | "work" | "home";

/** One of Docs' own templates. The app names it by its ID. */
export interface BuiltInTemplate {
  id: string;
  group: TemplateGroup;
}

/** The template gallery (accordion-docs' `api/templates.rs`). */
export interface TemplatesView {
  built_in: BuiltInTemplate[];
  /** The reader's **Templates** folder in their Docs, once they have one. */
  folder: string | null;
  /** The documents in it. */
  yours: DocumentInfo[];
  /** Documents in other people's **Templates** folders shared with the
   * reader. */
  shared: DocumentInfo[];
  /** The templates the reader started documents from, newest first. */
  recent: RecentTemplate[];
}

export type RecentTemplate = { built_in: string } | { document: DocumentInfo };

export function listTemplates(): Promise<TemplatesView> {
  return api("GET", "/api/docs/templates");
}

/** Where the template gallery opens. */
export const TEMPLATES_PATH = "/docs/templates";

/** What a new document starts from: one of Docs' templates by its ID, or a
 * document used as a template. */
export type TemplateSource = { builtIn: string } | { document: string; name: string };

/** Where a new document from a template opens. Like a blank one, it has no
 * file until something in it changes. */
export function templateDraftPath(source: TemplateSource): string {
  return "builtIn" in source
    ? `${NEW_DOCUMENT_PATH}?template=${encodeURIComponent(source.builtIn)}`
    : `${NEW_DOCUMENT_PATH}?from=${encodeURIComponent(source.document)}&name=${encodeURIComponent(source.name)}`;
}

/** A template's contents, as a co-editing state for a draft to start
 * from. A document's are its latest, without its comments. */
export function templateState(source: TemplateSource): Promise<Uint8Array> {
  return fetchState(
    "builtIn" in source
      ? `/api/docs/templates/${encodeURIComponent(source.builtIn)}/state`
      : `/api/docs/documents/${source.document}/template`,
  );
}

/** A document's first page as a co-editing state, for its preview on
 * Docs' cards (page-preview.tsx). */
export function previewState(id: string): Promise<Uint8Array> {
  return fetchState(`/api/docs/documents/${id}/preview`);
}

/** **Save as template**: a copy of the document, without comments, in the
 * reader's **Templates** folder, made if they have none. */
export function saveAsTemplate(id: string, name: string): Promise<DocumentInfo> {
  return api("POST", `/api/docs/documents/${id}/template`, { name });
}

/** The reader's Docs settings. */
export interface DocsSettings {
  /** The page new documents start with, from **Set as default** in
   * **Page setup**, or null for the paper of the browser's region. */
  page: PageSetup | null;
  /** Whether Docs' home shows **Start a new document**. */
  show_templates: boolean;
  /** The font pack's fonts in the reader's font menu (decision 43). */
  fonts: string[];
}

let settings: DocsSettings | null = null;
let loadingSettings: Promise<DocsSettings> | null = null;

/** The reader's Docs settings, fetched once a page. */
export function loadSettings(): Promise<DocsSettings> {
  loadingSettings ??= api<DocsSettings>("GET", "/api/docs/settings").then(
    (loaded) => (settings = loaded),
    (problem: unknown) => {
      // The next page to ask tries again.
      loadingSettings = null;
      throw problem;
    },
  );
  return loadingSettings;
}

/** The settings, if they've arrived. */
export function knownSettings(): DocsSettings | null {
  return settings;
}

/** Changes the settings given, keeping the rest. */
export async function changeSettings(next: Partial<DocsSettings>): Promise<DocsSettings> {
  settings = await api<DocsSettings>("PUT", "/api/docs/settings", next);
  loadingSettings = Promise.resolve(settings);
  return settings;
}

/** The page a new document starts with: the reader's default, or the
 * paper of the browser's region with 1-inch margins. */
export function newDocumentPage(): PageSetup {
  return settings?.page ?? newPageSetup(defaultPageSize());
}
