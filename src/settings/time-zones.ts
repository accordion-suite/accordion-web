// Time zone names for the server's time zone (Settings > General) and the
// pages that mention it. The browser lists the zones and says where it is.
// The server checks the choice against its own list.

/** A region's zones, for one group in the list. */
export interface ZoneGroup {
  region: string;
  zones: string[];
}

/** The place a zone is named for, as people say it: "Perth" for
 * `Australia/Perth`, and "Buenos Aires, Argentina" for
 * `America/Argentina/Buenos_Aires`. The region is the group's heading. */
export function zonePlace(zone: string): string {
  const parts = zone.replaceAll("_", " ").split("/");
  return parts.length > 1 ? parts.slice(1).reverse().join(", ") : zone;
}

/** How far a zone is from UTC at `at`, such as "GMT+8", or "" for a zone
 * this browser doesn't know. */
export function zoneOffset(zone: string, at: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(at);
    return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

/** A zone in the list, such as "Perth (GMT+8)". The offset helps someone
 * whose own city isn't listed. */
export function zoneLabel(zone: string, at: Date = new Date()): string {
  const offset = zoneOffset(zone, at);
  return offset ? `${zonePlace(zone)} (${offset})` : zonePlace(zone);
}

/** A zone in a sentence, where no heading names its region, such as
 * "Australia/Perth (GMT+8)". */
export function zoneName(zone: string, at: Date = new Date()): string {
  const offset = zoneOffset(zone, at);
  const name = zone.replaceAll("_", " ");
  return offset ? `${name} (${offset})` : name;
}

/** The zones to choose from: UTC and any others without a region first,
 * then each region's. `always` are added if the browser doesn't list them,
 * such as the one in use, which may be spelled the server's way. */
export function groupZones(zones: readonly string[], always: readonly string[] = []): { top: string[]; groups: ZoneGroup[] } {
  const all = [...new Set(["UTC", ...zones, ...always.filter(Boolean)])].sort();
  const top: string[] = [];
  const groups: ZoneGroup[] = [];
  for (const zone of all) {
    const slash = zone.indexOf("/");
    if (slash < 0) {
      top.push(zone);
      continue;
    }
    const region = zone.slice(0, slash);
    const group = groups.find((known) => known.region === region);
    if (group) group.zones.push(zone);
    else groups.push({ region, zones: [zone] });
  }
  return { top, groups };
}

/** Every zone this browser knows. An older browser lists none, and the
 * list then holds only what [`groupZones`] always adds. */
export function knownZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}

/** This device's time zone, or "" if the browser won't say. */
export function deviceZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

/** Whether a clock in `zone` and one in `other` read the same at `at`.
 * Two names for one zone do, and so do different zones that agree then. */
export function sameClock(zone: string, other: string, at: Date = new Date()): boolean {
  const reading = (timeZone: string) => {
    try {
      return new Intl.DateTimeFormat("en", { timeZone, dateStyle: "short", timeStyle: "short" }).format(at);
    } catch {
      return null;
    }
  };
  const [one, two] = [reading(zone), reading(other)];
  // A zone this browser doesn't know can't be compared, so nothing is
  // said about it.
  return one === null || two === null || one === two;
}
