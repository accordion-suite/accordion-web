// The server's General page: its name (decision 39), which everyone sees
// when they sign in and on the welcome, and its time zone, which nightly
// backups and Accordion's other schedules run in.

import { useMemo, useState } from "preact/hooks";

import { api, type Session } from "../api.ts";
import { t } from "../i18n.ts";
import { problemText } from "../shell/dialog.tsx";
import { SettingsPage } from "./layout.tsx";
import { LoadState, type Outcome, OutcomeLine, useLoad } from "./parts.tsx";
import { deviceZone, groupZones, knownZones, sameClock, zoneLabel, zoneName } from "./time-zones.ts";

interface TimeZone {
  /** The time zone in use, such as `Australia/Perth`. */
  name: string;
  /** False while it's the server computer's own, since nobody chose one. */
  chosen: boolean;
}

export function GeneralPage({ session, onChanged }: { session: Session; onChanged: () => Promise<void> }) {
  const [name, setName] = useState(session.server_name ?? "");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setOutcome(null);
    try {
      const saved = await api<{ name: string }>("PUT", "/api/server/name", { name });
      setName(saved.name);
      await onChanged();
      setOutcome({ done: t("general.nameSaved") });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPage title={t("settings.serverGeneral")}>
      <section class="settings-card">
        <h2>{t("general.nameTitle")}</h2>
        <form onSubmit={submit} onInput={() => setOutcome(null)}>
          <label for="server-name">{t("general.name")}</label>
          <p class="hint">{t("general.nameHint")}</p>
          <input
            id="server-name"
            maxLength={50}
            autocomplete="off"
            placeholder={t("app.name")}
            required
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <OutcomeLine outcome={outcome} />
          <div class="form-buttons">
            <button type="submit" disabled={busy}>
              {t("general.saveName")}
            </button>
          </div>
        </form>
      </section>
      <TimeZoneCard />
    </SettingsPage>
  );
}

function TimeZoneCard() {
  const zone = useLoad<TimeZone>("/api/server/time-zone");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);
  const here = useMemo(deviceZone, []);
  const name = zone.data?.name ?? "";
  // The one in use is always listed, even spelled the server's way.
  const { top, groups } = useMemo(() => groupZones(knownZones(), [name]), [name]);

  async function choose(next: string) {
    setBusy(true);
    setOutcome(null);
    try {
      zone.replace(await api<TimeZone>("PUT", "/api/server/time-zone", { name: next }));
      setOutcome({ done: t("general.zoneSaved") });
    } catch (problem) {
      setOutcome({ problem: problemText(problem) });
    } finally {
      setBusy(false);
    }
  }

  if (!zone.data) {
    return (
      <section class="settings-card">
        <h2>{t("general.zoneTitle")}</h2>
        <LoadState error={zone.error} />
      </section>
    );
  }
  // A server installed from a default image is often on UTC, far from
  // where its people are. Until someone chooses, offer where this device is.
  const offerHere = !zone.data.chosen && here !== "" && !sameClock(name, here);
  return (
    <section class="settings-card">
      <h2>{t("general.zoneTitle")}</h2>
      <label for="time-zone">{t("general.zone")}</label>
      <p class="hint">
        {t("general.zoneHint")} {!zone.data.chosen && t("general.zoneUnset")}
      </p>
      <select id="time-zone" value={name} disabled={busy} onChange={(event) => void choose(event.currentTarget.value)}>
        {top.map((each) => (
          <option key={each} value={each}>
            {zoneLabel(each)}
          </option>
        ))}
        {groups.map((group) => (
          <optgroup key={group.region} label={group.region}>
            {group.zones.map((each) => (
              <option key={each} value={each}>
                {zoneLabel(each)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <OutcomeLine outcome={outcome} />
      {offerHere && (
        <>
          <p class="hint">{t("general.zoneHere", { zone: zoneName(here) })}</p>
          <div class="form-buttons">
            <button type="button" disabled={busy} onClick={() => void choose(here)}>
              {t("general.useHere")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
