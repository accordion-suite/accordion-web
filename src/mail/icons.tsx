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

/** An @, for other accounts. */
export const AccountsIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="3.6" {...line} />
    <path d="M15.6 12v1.4a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.4 6.9" {...line} />
  </Icon>
);

export const AddressesIcon = () => (
  <Icon>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" {...line} />
    <circle cx="9" cy="11" r="2" {...line} />
    <path d="M5.8 16c.5-1.4 1.7-2.2 3.2-2.2s2.7.8 3.2 2.2M14.5 10h3.5M14.5 13.5h3.5" {...line} />
  </Icon>
);

/** A list beside a pane, for how Mail looks. */
export const LayoutIcon = () => (
  <Icon>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" {...line} />
    <path d="M10 4.5v15M5.8 8.5h2M5.8 12h2M5.8 15.5h2" {...line} />
  </Icon>
);

/** A funnel, for rules that sort new mail. */
export const RulesIcon = () => (
  <Icon>
    <path d="M4 5h16l-6.2 7.4V18l-3.6 1.8v-7.4Z" {...line} />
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

/** A clock, for sending later. */
export const ScheduleIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" {...line} />
    <path d="M12 7.5V12l3 2" {...line} />
  </Icon>
);

/** An alarm clock with a Z, as Gmail's Snooze has. */
export const SnoozeIcon = () => (
  <Icon>
    <circle cx="12" cy="13" r="7.5" {...line} />
    <path d="M4 6.5 7 4M20 6.5 17 4M9.5 10.5h5l-5 5h5" {...line} />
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

export const ReplyIcon = () => (
  <Icon>
    <path d="M9.5 6 4 11.5l5.5 5.5M4.5 11.5H14a6 6 0 0 1 6 6V19" {...line} />
  </Icon>
);

export const ReplyAllIcon = () => (
  <Icon>
    <path d="M12 6.5 7 11.5l5 5M7 6.5l-5 5 5 5M7.5 11.5H15a6 6 0 0 1 6 6V19" {...line} />
  </Icon>
);

export const ForwardIcon = () => (
  <Icon>
    <path d="m14.5 6 5.5 5.5-5.5 5.5M19.5 11.5H10a6 6 0 0 0-6 6V19" {...line} />
  </Icon>
);

export const MinimizeIcon = () => (
  <Icon>
    <path d="M6 18h12" {...line} />
  </Icon>
);

export const ExpandIcon = () => (
  <Icon>
    <path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6" {...line} />
  </Icon>
);

export const ShrinkIcon = () => (
  <Icon>
    <path d="M18.5 10.5h-5v-5M13.5 10.5l6-6M5.5 13.5h5v5M10.5 13.5l-6 6" {...line} />
  </Icon>
);

// The inbox's tabs.

export const PromotionsIcon = () => (
  <Icon>
    <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0Z" {...line} />
    <circle cx="8" cy="8" r="1.4" {...line} />
  </Icon>
);

export const SocialIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3.2" {...line} />
    <path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.7c1.8.6 3 2.2 3.5 4.8" {...line} />
  </Icon>
);

export const UpdatesIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" {...line} />
    <path d="M12 11v5.5M12 7.6v.1" {...line} />
  </Icon>
);

export const ForumsIcon = () => (
  <Icon>
    <path d="M3.5 5.5h11v8H8l-3 2.5v-2.5H3.5ZM17.5 9h3v8H19v2.5L16 17h-5.5v-1.5" {...line} />
  </Icon>
);
