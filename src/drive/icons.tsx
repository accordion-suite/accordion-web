// The app's icons, drawn here as SVG so they come from the server with the
// app and nothing else is fetched (decision 13). Each is 24 units square and
// takes its color from the text around it, apart from the file icons, whose
// colors come from app.css by kind, so a folder of photos reads at a glance.
//
// Icons are decoration. Whatever they mean is also said in text, such as a
// button's label, so they're hidden from screen readers.

import type { ComponentChildren } from "preact";

import type { Item } from "./item.ts";
import { TYPE_KINDS, typeOfName } from "./types.ts";

export function Icon({ children, class: className }: { children: ComponentChildren; class?: string }) {
  return (
    <svg class={className ? `icon ${className}` : "icon"} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The arrow on a shortcut's icon, as in Google Drive: a curved arrow on
 * a small round badge at the icon's corner. */
export const ShortcutBadge = () => (
  <svg class="shortcut-badge" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <circle cx="8" cy="8" r="7.25" />
    <path d="M5.25 11V9.5a2.75 2.75 0 0 1 2.75-2.75h2.75M8.75 4.5l2.25 2.25-2.25 2.25" />
  </svg>
);

export const HomeIcon = () => (
  <Icon>
    <path d="M12 3.2 2.8 11h2.7v9h5v-6h3v6h5v-9h2.7z" fill="currentColor" />
  </Icon>
);

export const DriveIcon = () => (
  <Icon>
    <path
      d="M5 4h14l3 8v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6zm.9 2-2.2 6h16.6l-2.2-6zM4 14v4h16v-4zm12 1h2v2h-2z"
      fill="currentColor"
    />
  </Icon>
);

export const StarIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon class={filled ? "star filled" : "star"}>
    <path
      d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linejoin="round"
    />
  </Icon>
);

/** Two people, for what's shared. */
export const PeopleIcon = () => (
  <Icon>
    <path
      d="M9 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7m0 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3m7.5-1a3 3 0 1 1 0 6 3 3 0 0 1 0-6M9 13c3.3 0 6 1.6 6 4v2H3v-2c0-2.4 2.7-4 6-4m0 2c-2.2 0-3.8.9-4 2h8c-.2-1.1-1.8-2-4-2m7.6-1.4c2.6.3 4.4 1.6 4.4 3.4v2h-4v-2c0-1.3-.2-2.4-.4-3.4"
      fill="currentColor"
    />
  </Icon>
);

/** One person, for who owns something. */
export const PersonIcon = () => (
  <Icon>
    <path
      d="M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4m0 7c3.9 0 7 1.8 7 4.5V20H5v-2.5C5 14.8 8.1 13 12 13m0 2c-2.6 0-4.6 1-4.9 3h9.8c-.3-2-2.3-3-4.9-3"
      fill="currentColor"
    />
  </Icon>
);

/** A clock, for when something happened. */
export const ClockIcon = () => (
  <Icon>
    <path
      d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16m-1 3h2v4.6l3.7 2.2-1 1.7-4.7-2.8z"
      fill="currentColor"
    />
  </Icon>
);

/** Lines of text, for a description. */
export const TextLinesIcon = () => (
  <Icon>
    <path d="M4 5h16v2H4zm0 4h16v2H4zm0 4h16v2H4zm0 4h10v2H4z" fill="currentColor" />
  </Icon>
);

/** A person with an arrow going out, for what the reader shared. */
export const SharedOutIcon = () => (
  <Icon>
    <path
      d="M10 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7m0 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3m0 7c1.2 0 2.3.2 3.3.6l-.9 1.8c-.7-.3-1.5-.4-2.4-.4-2.4 0-4.2 1-4.5 2h6.1v2H3v-2c0-2.4 3.1-4 7-4m8-1 4 3.5-4 3.5v-2.5h-4v-2h4z"
      fill="currentColor"
    />
  </Icon>
);

export const TrashIcon = () => (
  <Icon>
    <path d="M9 3h6l1 2h4v2H4V5h4zM6 8h12l-1 13H7zm3 2v9h2v-9zm4 0v9h2v-9z" fill="currentColor" />
  </Icon>
);

/** An arrow curving back, for putting something back where it was. */
export const RestoreIcon = () => (
  <Icon>
    <path
      d="M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.6-3.6c1.4-1.2 3.2-1.9 5.1-1.9 3.5 0 6.6 2.3 7.6 5.5l2.4-.8C21.1 11 17.2 8 12.5 8"
      fill="currentColor"
    />
  </Icon>
);

export const SearchIcon = () => (
  <Icon>
    <path
      d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3m0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10"
      fill="currentColor"
    />
  </Icon>
);

export const ListIcon = () => (
  <Icon>
    <path d="M3 5h3v3H3zm5 0h13v3H8zm-5 5.5h3v3H3zm5 0h13v3H8zM3 16h3v3H3zm5 0h13v3H8z" fill="currentColor" />
  </Icon>
);

/** Points up for A to Z and oldest first, and down for the other way. */
export const SortIcon = ({ descending }: { descending: boolean }) => (
  <Icon class={descending ? "sort descending" : "sort"}>
    <path d="M11 20V7.8l-5.6 5.6L4 12l8-8 8 8-1.4 1.4L13 7.8V20z" fill="currentColor" />
  </Icon>
);

export const GridIcon = () => (
  <Icon>
    <path d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h8v8h-8zm2 2v4h4v-4z" fill="currentColor" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z" fill="currentColor" />
  </Icon>
);

export const MoreIcon = () => (
  <Icon>
    <path
      d="M12 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4m0 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4m0 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4"
      fill="currentColor"
    />
  </Icon>
);

export const MenuIcon = () => (
  <Icon>
    <path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" fill="currentColor" />
  </Icon>
);

/** Two arrows pointing left, for folding the sidebar away. Turned around,
 * for bringing it back. */
export const CollapseIcon = () => (
  <Icon class="collapse-icon">
    <path d="m17.6 7.4-4.6 4.6 4.6 4.6-1.4 1.4-6-6 6-6zm-6 0L7 12l4.6 4.6-1.4 1.4-6-6 6-6z" fill="currentColor" />
  </Icon>
);

export const ChevronIcon = () => (
  <Icon class="chevron">
    <path d="m9.5 6 6 6-6 6-1.4-1.4 4.6-4.6-4.6-4.6z" fill="currentColor" />
  </Icon>
);

export const RenameIcon = () => (
  <Icon>
    <path
      d="M3 17.2V21h3.8l11-11-3.8-3.8zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7z"
      fill="currentColor"
    />
  </Icon>
);

export const MoveIcon = () => (
  <Icon>
    <path
      d="M20 6h-8l-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2m-6 12v-3h-4v-4h4V8l5 5z"
      fill="currentColor"
    />
  </Icon>
);

export const DownloadIcon = () => (
  <Icon>
    <path d="M5 20h14v-2H5zm7-3 5-5-1.4-1.4-2.6 2.6V4h-2v9.2l-2.6-2.6L7 12z" fill="currentColor" />
  </Icon>
);

/** The small arrow on a button that opens a menu of choices. */
export const DropdownIcon = () => (
  <Icon class="dropdown">
    <path d="m7 10 5 5 5-5z" fill="currentColor" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" fill="currentColor" />
  </Icon>
);

export const InfoIcon = () => (
  <Icon>
    <path
      d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16m-1 6h2v7h-2zm0-3h2v2h-2z"
      fill="currentColor"
    />
  </Icon>
);

/** Sliders, for search options. */
export const OptionsIcon = () => (
  <Icon>
    <path
      d="M3 5h10v2H3zm10-2h2v6h-2zm2 2h6v2h-6zM3 11h4v2H3zm4-2h2v6H7zm2 2h12v2H9zM3 17h12v2H3zm12-2h2v6h-2zm2 2h4v2h-4z"
      fill="currentColor"
    />
  </Icon>
);

export const CheckIcon = () => (
  <Icon>
    <path d="m9.5 16.2-4.2-4.2-1.4 1.4 5.6 5.6 11-11-1.4-1.4z" fill="currentColor" />
  </Icon>
);

export const CloudIcon = () => (
  <Icon>
    <path
      d="M12 5a6 6 0 0 1 5.9 5A4.5 4.5 0 0 1 17.5 19H7a5 5 0 0 1-.8-9.9A6 6 0 0 1 12 5m0 2a4 4 0 0 0-3.9 3.1l-.2.8-.8.1A3 3 0 0 0 7 17h10.5a2.5 2.5 0 0 0 .2-5l-1.6-.1-.2-1.6A4 4 0 0 0 12 7"
      fill="currentColor"
    />
  </Icon>
);

export const UploadFileIcon = () => (
  <Icon>
    <path
      d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m7 1.5V9h5.5zM11 19h2v-5h3l-4-4-4 4h3z"
      fill="currentColor"
    />
  </Icon>
);

export const UploadFolderIcon = () => (
  <Icon>
    <path
      d="M3 5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm8 13h2v-4h3l-4-4-4 4h3z"
      fill="currentColor"
    />
  </Icon>
);

export const NewFolderIcon = () => (
  <Icon>
    <path
      d="M3 5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm8 4v3H8v2h3v3h2v-3h3v-2h-3V9z"
      fill="currentColor"
    />
  </Icon>
);

export const NewTextIcon = () => (
  <Icon>
    <path
      d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m7 1.5V9h5.5zM8 12v1.8h8V12zm0 4v1.8h5V16z"
      fill="currentColor"
      fill-rule="evenodd"
    />
  </Icon>
);

/** What kind of item this is, for its icon: "folder", "file", or the kind
 * for its type, such as "image". The server says each item's type. Items
 * known only by name, such as in the activity log, go by the list. */
export function kindOf(item: Pick<Item, "kind" | "name"> & { type?: string | null }): string {
  if (item.kind === "folder") return "folder";
  const type = item.type === undefined ? typeOfName(item.name) : item.type;
  return (type && TYPE_KINDS[type]) || "file";
}

const SHAPES: Record<string, ComponentChildren> = {
  folder: <path d="M2 6a2 2 0 0 1 2-2h5.2l2 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" />,
  document: (
    <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m2 8.5v1.6h8v-1.6zm0 3.4v1.6h8v-1.6zm0 3.4v1.6h5v-1.6z" />
  ),
  spreadsheet: (
    <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m1.5 8v8h9v-8zm1.5 1.5h2.2v1.8H9zm3.7 0H15v1.8h-2.3zM9 14.7h2.2v1.8H9zm3.7 0H15v1.8h-2.3z" />
  ),
  presentation: <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m1.5 8.5v6.5h9v-6.5zm1.5 1.5h6v3.5H9z" />,
  pdf: (
    <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m0 9.5v5h1.4v-1.6h.8a1.7 1.7 0 0 0 0-3.4zm1.4 1.2h.8a.5.5 0 0 1 0 1h-.8zM10.3 11.5v5h1.4a2.5 2.5 0 0 0 0-5zm1.4 1.2h.1a1.3 1.3 0 0 1 0 2.6h-.1zM15 11.5v5h1.4v-2h1.4v-1.1h-1.4v-.7H18v-1.2z" />
  ),
  image: (
    <path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m3.5 4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6M6 18h12l-3.8-5.2-3 3.9-2-2.4z" />
  ),
  video: <path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m5 5.5v7l5.5-3.5z" />,
  audio: (
    <path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m5.5 4v6.3A2.5 2.5 0 1 0 12 15.6V9.5h3V7z" />
  ),
  archive: (
    <path d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m5 1v2h2V3zm0 2v2h-2v2h2v2h-2v2h2v2.5a1.5 1.5 0 1 0 2 0V13h-2v-2h2V9h-2V7h2V5z" />
  ),
  // These four cut their marks out with even-odd filling, as the link
  // pages draw every icon.
  code: (
    <path
      fill-rule="evenodd"
      d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m4.3 8.9L7 14.2l3.3 3.3 1-1-2.3-2.3 2.3-2.3zm3.4 0-1 1 2.3 2.3-2.3 2.3 1 1 3.3-3.3z"
    />
  ),
  font: (
    <path
      fill-rule="evenodd"
      d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m6 7.5L8.2 18h1.7l.8-1.9h2.6l.8 1.9h1.7zm-.9 5.1.9-2.2.9 2.2z"
    />
  ),
  ebook: (
    <path
      fill-rule="evenodd"
      d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m1.5 0v20H9V2zm3.5 5v1.6h6V7zm0 3v1.6h4V10z"
    />
  ),
  design: (
    <path
      fill-rule="evenodd"
      d="M12 3a9 9 0 0 0 0 18c1 0 1.6-.7 1.6-1.6 0-.5-.2-.8-.5-1.1-.3-.3-.5-.7-.5-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.6-9-7.6M7.5 10.1a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8m2.5-4a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8m4.5 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8m2.6 3.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8"
    />
  ),
  file: <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m7 1.5V9h5.5z" />,
};

/** A folder the reader shared: the folder with the two people of
 * {@link PeopleIcon}, solid and at 60% size, cut out of it. */
const SHARED_FOLDER = (
  <path
    fill-rule="evenodd"
    d="M2 6a2 2 0 0 1 2-2h5.2l2 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm8.2 2.75a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2m4.5.6a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6m-4.5 4.8c-1.98 0-3.6.96-3.6 2.4v1.2h7.2v-1.2c0-1.44-1.62-2.4-3.6-2.4m4.56.36c.12.6.24 1.26.24 2.04v1.2h2.4v-1.2c0-1.08-1.08-1.86-2.64-2.04"
  />
);

/** An item's icon, colored by its kind. A folder the reader shared has
 * people on it. */
export function ItemIcon({
  item,
}: {
  item: Pick<Item, "kind" | "name"> & { type?: string | null; color?: Item["color"]; shared?: boolean };
}) {
  const kind = kindOf(item);
  const color = item.kind === "folder" && item.color ? ` folder-${item.color}` : "";
  return (
    <svg
      class={`icon item-icon kind-${kind}${color}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      {kind === "folder" && item.shared ? SHARED_FOLDER : SHAPES[kind]}
    </svg>
  );
}
