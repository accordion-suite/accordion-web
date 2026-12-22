// Settings' icons, drawn like Drive's: 24 units square, in the color of the
// text around them, and hidden from screen readers, since their labels say
// what they mean.

import { Icon } from "../drive/icons.tsx";

const line = {
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.8",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
} as const;

export const SettingsIcon = () => (
  <Icon>
    <path
      d="M19.42 10.37 21.89 10.51 21.89 13.49 19.42 13.63 18.40 16.10 20.04 17.94 17.94 20.04 16.10 18.40 13.63 19.42 13.49 21.89 10.51 21.89 10.37 19.42 7.90 18.40 6.06 20.04 3.96 17.94 5.60 16.10 4.58 13.63 2.11 13.49 2.11 10.51 4.58 10.37 5.60 7.90 3.96 6.06 6.06 3.96 7.90 5.60 10.37 4.58 10.51 2.11 13.49 2.11 13.63 4.58 16.10 5.60 17.94 3.96 20.04 6.06 18.40 7.90ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8"
      fill="currentColor"
      fill-rule="evenodd"
    />
  </Icon>
);

export const PreviewsIcon = () => (
  <Icon>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" {...line} />
    <path d="M10.5 9.5v5l4-2.5z" {...line} />
  </Icon>
);

/** Lines of text inside a scanner's corners, for reading words in pictures. */
export const OcrIcon = () => (
  <Icon>
    <path
      d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8m8 0h2.5A1.5 1.5 0 0 1 20 5.5V8m0 8v2.5a1.5 1.5 0 0 1-1.5 1.5H16m-8 0H5.5A1.5 1.5 0 0 1 4 18.5V16"
      {...line}
    />
    <path d="M8 9h8M8 12h8M8 15h5" {...line} />
  </Icon>
);

/** A large and a small letter A, for fonts. */
export const FontsIcon = () => (
  <Icon>
    <path d="M3.5 19 8.5 5h1l5 14M5.4 14h7.2" {...line} />
    <path d="M15 19l3-8.5h.6l3 8.5m-5.6-3h4.6" {...line} />
  </Icon>
);

/** An arrow into a box, for bringing things in from elsewhere. */
export const ImportIcon = () => (
  <Icon>
    <path d="M12 3.5v11m-4.5-4.5 4.5 4.5 4.5-4.5" {...line} />
    <path d="M4.5 14.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" {...line} />
  </Icon>
);

export const BackIcon = () => (
  <Icon>
    <path d="M19 12H5m6-6-6 6 6 6" {...line} />
  </Icon>
);

export const PersonIcon = () => (
  <Icon>
    <circle cx="12" cy="8" r="3.6" {...line} />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" {...line} />
  </Icon>
);

export const DevicesIcon = () => (
  <Icon>
    <path d="M4 16V6.5A1.5 1.5 0 0 1 5.5 5h11A1.5 1.5 0 0 1 18 6.5V8M2 19h11" {...line} />
    <rect x="15" y="10" width="6" height="10" rx="1.2" {...line} />
  </Icon>
);

export const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3.2" {...line} />
    <path d="M2.5 19.5a6.5 6.5 0 0 1 13 0M15.5 5.6a3.2 3.2 0 0 1 0 5.8M18 14a6.5 6.5 0 0 1 3.5 5.5" {...line} />
  </Icon>
);

export const HealthIcon = () => (
  <Icon>
    <path d="M3 12h4l2.2-5.5 4.6 11L16 12h5" {...line} />
  </Icon>
);

export const BackupIcon = () => (
  <Icon>
    <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6M4 4v4.6h4.6M12 8v4.4l3 1.8" {...line} />
  </Icon>
);

export const UpdatesIcon = () => (
  <Icon>
    <path d="M20 12a8 8 0 0 1-14.2 5M4 12a8 8 0 0 1 14.2-5M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" {...line} />
  </Icon>
);

export const NetworkIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" {...line} />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5" {...line} />
  </Icon>
);

/** The server itself, for its General page: a box with two drives. */
export const ServerIcon = () => (
  <Icon>
    <rect x="4" y="4" width="16" height="7" rx="1.5" {...line} />
    <rect x="4" y="13" width="16" height="7" rx="1.5" {...line} />
    <path d="M8 7.5h.01M8 16.5h.01" {...line} stroke-width="2.4" />
  </Icon>
);

export const RemoteIcon = () => (
  <Icon>
    <path d="M3.5 11.5 12 4.5l8.5 7" {...line} />
    <path d="M6 9.5V19.5h12v-10" {...line} />
    <path d="M9.2 14.6a4 4 0 0 1 5.6 0M10.9 16.9a1.6 1.6 0 0 1 2.2 0" {...line} />
  </Icon>
);

export const PaletteIcon = () => (
  <Icon>
    <path
      d="M12 3.5a8.5 8.5 0 1 0 0 17c1.1 0 1.7-.8 1.4-1.8-.4-1.2.4-2.2 1.6-2.2h1.8a3.7 3.7 0 0 0 3.7-3.8C20.5 7.6 16.7 3.5 12 3.5"
      {...line}
    />
    <circle cx="7.6" cy="11.4" r="1.2" fill="currentColor" />
    <circle cx="10.4" cy="7.6" r="1.2" fill="currentColor" />
    <circle cx="15" cy="8" r="1.2" fill="currentColor" />
  </Icon>
);

export const ActivityIcon = () => (
  <Icon>
    <path d="M4 6h10M4 12h7M4 18h7" {...line} />
    <circle cx="17" cy="15" r="4.2" {...line} />
    <path d="M17 13v2.2l1.4 1" {...line} />
  </Icon>
);

export const LogIcon = () => (
  <Icon>
    <path d="M12 3.2 5 6v5.4c0 4.3 3 7.7 7 9.4 4-1.7 7-5.1 7-9.4V6z" {...line} />
    <path d="M9 11h6M9 14.5h4" {...line} />
  </Icon>
);

/** Two people, for a group's row. */
export function GroupIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c0-3.2 2.5-5.5 5.5-5.5s5.5 2.3 5.5 5.5" />
      <circle cx="16.5" cy="9" r="2.6" />
      <path d="M15.5 13.7c2.8-.4 5 1.7 5 4.8" />
    </svg>
  );
}
