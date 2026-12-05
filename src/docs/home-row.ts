// The templates on Docs' home beside Blank document: the ones the reader
// used last, newest first, then Docs' usual ones, as in Google Docs.

import type { BuiltInTemplate, DocumentInfo, RecentTemplate, TemplatesView } from "./docs-api.ts";

/** The templates Docs' home shows beside **Blank document** until the
 * reader has used some. The gallery has the rest. */
const ON_HOME = ["resume", "letter", "meeting-notes", "project-proposal", "recipe"];

/** How many templates the row shows. */
const ROW = ON_HOME.length;

export type RowTemplate = { built_in: BuiltInTemplate } | { document: DocumentInfo };

/** The row's templates. */
export function homeRow(templates: TemplatesView): RowTemplate[] {
  const row: RowTemplate[] = [];
  const builtIn = (id: string) => templates.built_in.find((template) => template.id === id);
  const used = (recent: RecentTemplate): RowTemplate | null => {
    if (!("built_in" in recent)) return recent;
    const template = builtIn(recent.built_in);
    return template ? { built_in: template } : null;
  };
  for (const recent of templates.recent) {
    const template = used(recent);
    if (template) row.push(template);
  }
  for (const id of ON_HOME) {
    const template = builtIn(id);
    if (template && !row.some((other) => "built_in" in other && other.built_in.id === id)) row.push({ built_in: template });
  }
  return row.slice(0, ROW);
}
