// The two buttons that switch a list between rows and a grid, which Drive
// and Docs share. Each app keeps its own choice.

import { GridIcon, ListIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";

export type ViewMode = "list" | "grid";

export function ViewToggle({ mode, onMode }: { mode: ViewMode; onMode: (mode: ViewMode) => void }) {
  return (
    <div class="view-toggle" role="group" aria-label={t("drive.layout")}>
      <button
        type="button"
        aria-pressed={mode === "list"}
        aria-label={t("drive.listView")}
        title={t("drive.listView")}
        onClick={() => onMode("list")}
      >
        <ListIcon />
      </button>
      <button
        type="button"
        aria-pressed={mode === "grid"}
        aria-label={t("drive.gridView")}
        title={t("drive.gridView")}
        onClick={() => onMode("grid")}
      >
        <GridIcon />
      </button>
    </div>
  );
}
