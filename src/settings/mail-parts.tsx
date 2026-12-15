// Parts the Mail settings pages share (decision 44).

import type { ComponentChildren } from "preact";

import { CheckIcon } from "../drive/icons.tsx";
import { t } from "../i18n.ts";

/** Where a domain's settings are in Mail's API. */
export const at = (domain: string) => `/api/mail/domains/${encodeURIComponent(domain)}`;

/** A heading that takes focus when its step opens. */
export function StepTitle({ children }: { children: ComponentChildren }) {
  return <h2 tabIndex={-1}>{children}</h2>;
}

const MARKS = {
  ok: "mailSettings.ok",
  attention: "mailSettings.attention",
  waiting: "mailSettings.waiting",
} as const;

/** One thing that works, needs attention, or is being waited for. */
export function Check({ state, title, children }: { state: keyof typeof MARKS; title: string; children?: ComponentChildren }) {
  return (
    <li class="row mail-check">
      <span class="mail-mark" data-state={state} aria-hidden="true">
        {state === "ok" ? <CheckIcon /> : state === "attention" ? "!" : null}
      </span>
      <div class="row-text">
        <strong>
          <span class="visually-hidden">{t(MARKS[state])} </span>
          {title}
        </strong>
        {children && <span class="hint">{children}</span>}
      </div>
    </li>
  );
}
