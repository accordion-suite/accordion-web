// The sentences that the Updates, Backups, and Network sections build from
// what the server reports. They're here, apart from the pages, so tests can
// check them.

import "./messages.ts";

import { formatDay, formatHour, formatList, formatMoment, formatSize, t } from "../i18n.ts";

/** What the update helper did once. Times are in milliseconds. */
export interface UpdateReport {
  outcome: "installed" | "rolled-back" | "failed";
  finished_at: number;
  from: string;
  version: string;
  reason: string | null;
}

export function updateLine(report: UpdateReport): string {
  const values = { when: formatMoment(report.finished_at), from: report.from, version: report.version };
  if (report.outcome === "installed") return t("updates.installedLine", values);
  const reason = report.reason ? ` ${report.reason}.` : "";
  if (report.outcome === "rolled-back") return t("updates.rolledBackLine", values) + reason;
  return t("updates.failedLine", values) + reason;
}

/** A try, a check, or a restore test, and how it went. */
interface Outcome {
  ok: boolean;
  finished_at: number;
  problem: string | null;
}

export interface Target {
  id: string;
  name: string;
  location: string;
  kind: "folder" | "s3" | "sftp" | "rest";
  paused: boolean;
  last_backup: Outcome | null;
  last_good_backup: number | null;
  last_check: Omit<Outcome, "finished_at"> | null;
  last_restore_test: Outcome | null;
  append_only: boolean;
  stored_bytes: number | null;
  oldest_backup: number | null;
}

/** What to say about a backup location, a sentence or two per line. */
export function targetLines(target: Target, hour: number): string[] {
  const lines: string[] = [];
  if (target.paused) lines.push(t("backups.paused"));
  const backup = target.last_backup;
  if (!backup) {
    lines.push(target.paused ? t("backups.noneYet") : t("backups.firstAt", { hour: formatHour(hour) }));
  } else if (backup.ok) {
    lines.push(t("backups.lastBackup", { when: formatMoment(backup.finished_at) }));
  } else {
    let line = t("backups.lastFailed", { when: formatMoment(backup.finished_at), problem: backup.problem ?? "" });
    if (target.last_good_backup) line += " " + t("backups.lastGood", { when: formatMoment(target.last_good_backup) });
    lines.push(line);
  }
  if (target.last_check && !target.last_check.ok) {
    lines.push(t("backups.checkFailed", { problem: target.last_check.problem ?? "" }));
  }
  if (target.append_only) {
    lines.push(t("backups.appendOnly"));
    if (target.stored_bytes !== null && target.oldest_backup !== null) {
      lines.push(
        t("backups.appendOnlyUse", { size: formatSize(target.stored_bytes), oldest: formatMoment(target.oldest_backup) }),
      );
    }
  } else if (target.kind === "rest") {
    lines.push(t("backups.notAppendOnly"));
  }
  const test = target.last_restore_test;
  if (!test) lines.push(t("backups.noTest"));
  else if (test.ok) lines.push(t("backups.testPassed", { when: formatMoment(test.finished_at) }));
  else lines.push(t("backups.testFailed", { when: formatMoment(test.finished_at), problem: test.problem ?? "" }));
  return lines;
}

/** The last time a connection was made, in milliseconds, and how it went. */
interface Last {
  at: number;
  ok: boolean;
  problem: string | null;
}

export interface NetworkStatus {
  updates: { host: string; on: boolean; last: Last | null } | null;
  address: { host: string; on: boolean; off_by_setting: boolean; last: Last | null } | null;
  certificate: {
    authority_host: string;
    provider_host: string;
    last: Last | null;
    expires_at: number | null;
  } | null;
  backups: { id: string; name: string; host: string; on: boolean; last: Last | null }[];
  backup_hour: number;
  /** Remote access's connections, while it's on. */
  remote: {
    router: string | null;
    router_last: Last | null;
    record_host: string;
    lookup_host: string;
    uses_lookup: boolean;
    record_last: Last | null;
  } | null;
  /** Link sharing's connections, while it's on. */
  links: {
    name: string;
    router: string | null;
    router_last: Last | null;
    record_host: string;
    lookup_host: string;
    uses_lookup: boolean;
    record_last: Last | null;
    certificate_last: Last | null;
  } | null;
  /** Sending mail to other servers, while there's a domain to send from. */
  mail?: {
    name: string;
    record_host: string;
    lookup_host: string;
    record_last: Last | null;
    sending_last: Last | null;
    /** Mail from other servers, while there's a domain to take it for. */
    receiving?: { port: number | null; forwarded: boolean | null; problem: string | null; last_at: number | null } | null;
    /** Pictures fetched for someone reading a message, since the server
     * started. */
    fetch_last?: Last | null;
    policy_last?: Last | null;
  } | null;
  /** The speech model's download, while transcripts are on. */
  models?: { host: string; model: string; ready: boolean; problem: string | null } | null;
  /** Languages for reading scans and pictures, while any must download. */
  ocr?: { host: string; ready: boolean; problem: string | null } | null;
  /** Packs that are on, such as Docs' fonts (decision 43). */
  packs?: { id: string; host: string; ready: boolean; problem: string | null }[];
}

/** One connection the server makes: why, where, how often, the last time,
 * and its switch, or why there's none. */
export interface Connection {
  title: string;
  purpose: string;
  where: string;
  often: string;
  last: string;
  fixed?: string;
  toggle?: { on: boolean; path: string; offLabel: string; onLabel: string; offHint: string };
}

function lastLine(last: Last | null, none: string): string {
  if (!last) return none;
  const when = formatMoment(last.at);
  if (last.ok) return t("network.worked", { when });
  return `${t("network.didntWork", { when })} ${last.problem ?? ""}`.trim();
}

export function connections(status: NetworkStatus): Connection[] {
  const all: Connection[] = [];
  const updates = status.updates;
  if (updates) {
    const github = updates.host === "github.com";
    all.push({
      title: t("network.updatesTitle"),
      purpose: t(github ? "network.updatesPurposeGithub" : "network.updatesPurpose"),
      where: github ? t("network.updatesWhereGithub") : t("network.connectsTo", { host: updates.host }),
      often: t("network.updatesOften"),
      last: lastLine(updates.last, t("network.notYet")),
      toggle: {
        on: updates.on,
        path: "/api/network/updates",
        offLabel: t("network.updatesOff"),
        onLabel: t("network.updatesOn"),
        offHint: t("network.updatesOffHint"),
      },
    });
  }

  const address = status.address;
  if (address) {
    const entry: Connection = {
      title: t("network.addressTitle"),
      purpose: t("network.addressPurpose"),
      where: t("network.addressWhere", { host: address.host }),
      often: t("network.addressOften"),
      last: lastLine(address.last, t("network.notSinceStart")),
    };
    if (address.off_by_setting) {
      entry.fixed = t("network.addressBySetting");
    } else {
      entry.toggle = {
        on: address.on,
        path: "/api/network/address",
        offLabel: t("network.addressOff"),
        onLabel: t("network.addressOn"),
        offHint: t("network.addressOffHint"),
      };
    }
    all.push(entry);
  }

  const certificate = status.certificate;
  if (certificate) {
    let last = lastLine(certificate.last, t("network.notSinceStart"));
    if (certificate.expires_at) last += " " + t("network.expires", { day: formatDay(certificate.expires_at) });
    all.push({
      title: t("network.certificateTitle"),
      purpose: t("network.certificatePurpose"),
      where: t("network.certificateWhere", {
        hosts: formatList([certificate.authority_host, certificate.provider_host, t("network.nameservers")]),
      }),
      often: t("network.certificateOften"),
      last,
      fixed: t("network.certificateFixed"),
    });
  }

  const remote = status.remote;
  if (remote) {
    all.push({
      title: t("network.routerTitle"),
      purpose: t("network.routerPurpose"),
      where: remote.router ? t("network.routerWhere", { host: remote.router }) : t("network.routerWhereUnknown"),
      often: t("network.routerOften"),
      last: lastLine(remote.router_last, t("network.notSinceStart")),
      fixed: t("network.remoteFixed"),
    });
    all.push({
      title: t("network.endpointTitle"),
      purpose: t("network.endpointPurpose"),
      where: remote.uses_lookup
        ? t("network.endpointWhereLookup", { host: remote.record_host, lookup: remote.lookup_host })
        : t("network.endpointWhere", { host: remote.record_host }),
      often: t("network.endpointOften"),
      last: lastLine(remote.record_last, t("network.notSinceStart")),
      fixed: t("network.remoteFixed"),
    });
  }

  const links = status.links;
  if (links) {
    all.push({
      title: t("network.linksRouterTitle"),
      purpose: t("network.linksRouterPurpose"),
      where: links.router ? t("network.routerWhere", { host: links.router }) : t("network.routerWhereUnknown"),
      often: t("network.routerOften"),
      last: lastLine(links.router_last, t("network.notSinceStart")),
      fixed: t("network.linksFixed"),
    });
    all.push({
      title: t("network.linksRecordTitle"),
      purpose: t("network.linksRecordPurpose", { name: links.name }),
      where: links.uses_lookup
        ? t("network.endpointWhereLookup", { host: links.record_host, lookup: links.lookup_host })
        : t("network.endpointWhere", { host: links.record_host }),
      often: t("network.endpointOften"),
      last: lastLine(links.record_last, t("network.notSinceStart")),
      fixed: t("network.linksFixed"),
    });
    all.push({
      title: t("network.linksCertificateTitle"),
      purpose: t("network.linksCertificatePurpose"),
      where: t("network.linksCertificateWhere", { host: links.record_host }),
      often: t("network.certificateOften"),
      last: lastLine(links.certificate_last, t("network.notSinceStart")),
      fixed: t("network.linksFixed"),
    });
  }

  const mail = status.mail;
  if (mail) {
    all.push({
      title: t("network.mailTitle"),
      purpose: t("network.mailPurpose"),
      where: t("network.mailWhere"),
      often: t("network.mailOften"),
      last: lastLine(mail.sending_last, t("network.notSinceStart")),
      fixed: t("network.mailFixed"),
    });
    all.push({
      title: t("network.mailRecordTitle"),
      purpose: t("network.mailRecordPurpose", { name: mail.name }),
      where: t("network.endpointWhereLookup", { host: mail.record_host, lookup: mail.lookup_host }),
      often: t("network.mailRecordOften"),
      last: lastLine(mail.record_last, t("network.notSinceStart")),
      fixed: t("network.mailFixed"),
    });
    const receiving = mail.receiving;
    if (receiving) {
      all.push({
        title: t("network.mailInTitle"),
        purpose: t("network.mailInPurpose"),
        where: t("network.mailInWhere", { name: mail.name }),
        often: t("network.mailInOften"),
        last: receiving.problem
          ? `${t("network.mailInProblem")} ${receiving.problem}`
          : receiving.last_at
            ? t("network.mailInLast", { when: formatMoment(receiving.last_at) })
            : t("network.notSinceStart"),
        fixed: t("network.mailFixed"),
      });
    }
    all.push({
      title: t("network.mailPolicyTitle"),
      purpose: t("network.mailPolicyPurpose"),
      where: t("network.mailPolicyWhere"),
      often: t("network.mailPolicyOften"),
      last: lastLine(mail.policy_last ?? null, t("network.notSinceStart")),
      fixed: t("network.mailFixed"),
    });
    all.push({
      title: t("network.mailPicturesTitle"),
      purpose: t("network.mailPicturesPurpose"),
      where: t("network.mailPicturesWhere"),
      often: t("network.mailPicturesOften"),
      last: lastLine(mail.fetch_last ?? null, t("network.notSinceStart")),
      fixed: t("network.mailPicturesFixed"),
    });
  }

  for (const target of status.backups) {
    all.push({
      title: t("network.backupsTitle", { name: target.name }),
      purpose: t("network.backupsPurpose"),
      where: t("network.connectsTo", { host: target.host }),
      often: t("network.backupsOften", { hour: formatHour(status.backup_hour) }),
      last: lastLine(target.last, t("network.notYet")),
      toggle: {
        on: target.on,
        path: `/api/network/backups/${target.id}`,
        offLabel: t("network.backupsOff"),
        onLabel: t("network.backupsOn"),
        offHint: t("network.backupsOffHint"),
      },
    });
  }
  const models = status.models;
  if (models) {
    all.push({
      title: t("network.modelsTitle"),
      purpose: t("network.modelsPurpose"),
      where: models.host === "github.com" ? t("network.updatesWhereGithub") : t("network.connectsTo", { host: models.host }),
      often: t("network.modelsOften"),
      last: models.problem
        ? t("network.modelsFailed", { problem: models.problem })
        : t(models.ready ? "network.modelsReady" : "network.modelsDownloading"),
      fixed: t("network.modelsFixed"),
    });
  }
  const ocr = status.ocr;
  if (ocr) {
    all.push({
      title: t("network.ocrTitle"),
      purpose: t("network.ocrPurpose"),
      where: ocr.host === "github.com" ? t("network.updatesWhereGithub") : t("network.connectsTo", { host: ocr.host }),
      often: t("network.ocrOften"),
      last: ocr.problem
        ? t("network.modelsFailed", { problem: ocr.problem })
        : t(ocr.ready ? "network.ocrReady" : "network.ocrDownloading"),
      fixed: t("network.ocrFixed"),
    });
  }
  for (const pack of status.packs ?? []) {
    // The font pack is the only pack so far.
    if (pack.id !== "fonts") continue;
    all.push({
      title: t("network.fontsTitle"),
      purpose: t("network.fontsPurpose"),
      where: pack.host === "github.com" ? t("network.updatesWhereGithub") : t("network.connectsTo", { host: pack.host }),
      often: t("network.fontsOften"),
      last: pack.problem
        ? t("network.modelsFailed", { problem: pack.problem })
        : t(pack.ready ? "network.fontsReady" : "network.fontsDownloading"),
      fixed: t("network.fontsFixed"),
    });
  }

  return all;
}
