// Mail's icons, drawn like Drive's and Notes': 24 units square, in the
// color of the text around them, and hidden from screen readers, since
// their labels say what they mean.

import { Icon } from "../drive/icons.tsx";

const line = {
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.8",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
} as const;

export const MailIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2" {...line} />
    <path d="m3.5 7 8.5 6 8.5-6" {...line} />
  </Icon>
);

export const InboxIcon = () => (
  <Icon>
    <path d="M4 13.5 6.2 5h11.6L20 13.5V19H4Zm0 0h4.5l1.2 2.5h4.6l1.2-2.5H20" {...line} />
  </Icon>
);

export const SentIcon = () => (
  <Icon>
    <path d="M4 12 20.5 4.5 14.5 20l-3.2-6.3Zm7.3 1.7 4-4" {...line} />
  </Icon>
);

export const DraftsIcon = () => (
  <Icon>
    <path d="M6 3.5h8L18.5 8v12.5H6ZM14 3.5V8h4.5M9 13h6M9 16.5h4" {...line} />
  </Icon>
);

export const SpamIcon = () => (
  <Icon>
    <path d="M8.5 3.5h7l5 5v7l-5 5h-7l-5-5v-7ZM12 8v5M12 16.2v.1" {...line} />
  </Icon>
);

export const AttachmentIcon = () => (
  <Icon>
    <path d="m19.5 11.5-7.4 7.4a4.6 4.6 0 0 1-6.5-6.5l7.8-7.8a3 3 0 0 1 4.3 4.3l-7.7 7.7a1.5 1.5 0 0 1-2.1-2.1l7-7" {...line} />
  </Icon>
);

/** An envelope with a dot, for marking as unread. */
export const UnreadIcon = () => (
  <Icon>
    <path d="M13.5 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6.5M3.5 7.5 12 13l4-2.6" {...line} />
    <circle cx="19" cy="6" r="3" fill="currentColor" />
  </Icon>
);

/** An open envelope, for marking as read. */
export const ReadIcon = () => (
  <Icon>
    <path d="M4 9.5 12 4l8 5.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18Zm0 0 8 5 8-5" {...line} />
  </Icon>
);
