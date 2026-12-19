// What each event in Settings' activity logs says happened, as the reader
// sees it, such as "Shared Holiday with Sam Rivera" or "Sam Rivera shared
// Holiday with you".

import { formatList, formatSize, type MessageKey, t } from "../i18n.ts";
import { detail, type LoggedEvent, personName, sharedWithName, who } from "../shell/events.ts";
import { languageName } from "./ocr-languages.ts";
import { partName } from "../docs/font-parts.ts";

const ACCOUNT_CHANGES: Record<string, MessageKey> = {
  name: "log.renamedAccount",
  turned_off: "log.turnedOff",
  turned_on: "log.turnedOn",
  password_reset: "log.passwordReset",
  password_link: "log.passwordLink",
  device_setup: "log.deviceSetup",
  device_setup_canceled: "log.deviceSetupCanceled",
  quota: "log.quota",
  picture: "log.picture",
  picture_removed: "log.pictureRemoved",
};

const BACKUP_CHANGES: Record<string, MessageKey> = {
  key_created: "log.keyCreated",
  target_added: "log.targetAdded",
  target_removed: "log.targetRemoved",
  hour: "log.backupHour",
  paused: "log.backupPaused",
  resumed: "log.backupResumed",
};

const MAIL_CHANGES: Record<string, MessageKey> = {
  added: "log.mailAdded",
  records: "log.mailRecords",
  addresses: "log.mailAddresses",
  main: "log.mailMain",
  removed: "log.mailRemoved",
  receiving: "log.mailReceiving",
  not_receiving: "log.mailNotReceiving",
  aliases: "log.mailAliases",
  catch_all: "log.mailCatchAll",
  no_catch_all: "log.mailNoCatchAll",
};

/** What an event says happened, as the reader `me` sees it. */
export function logText(event: LoggedEvent, me: string): string {
  const values = {
    who: who(event.actor, me),
    other: personName(event.other),
    item: event.item?.name ?? t("log.anItem"),
    device: detail(event, "device"),
    name: detail(event, "name"),
    version: detail(event, "version"),
  };
  const mine = event.actor?.id === me;
  switch (event.action) {
    case "signed_in":
      return t("log.signedIn", values);
    case "sign_in_failed":
      return event.other?.id === me ? t("log.signInFailed") : t("log.signInFailedFor", values);
    case "signed_out":
      return t("log.signedOut");
    case "session_ended":
      return t("log.sessionEnded", values);
    case "password_changed":
      return t("log.passwordChanged");
    case "app_password_created":
      return t("log.appPasswordCreated", values);
    case "app_password_removed":
      return t("log.appPasswordRemoved", values);
    case "remote_device_added":
      return t("log.remoteDeviceAdded", values);
    case "remote_device_removed":
      return t("log.remoteDeviceRemoved", values);
    case "link_sharing_changed":
      return t(event.details?.on === true ? "log.linkSharingOn" : "log.linkSharingOff");
    case "link_created":
      return t("log.linkCreated", values);
    case "link_removed":
      return t("log.linkRemoved", values);
    case "link_opened":
      return t("log.linkOpened", values);
    case "remote_access_changed":
      return t(event.details?.on === true ? "log.remoteAccessOn" : "log.remoteAccessOff");
    case "shared":
      return t(mine ? "log.sharedOut" : "log.sharedIn", { ...values, other: sharedWithName(event) });
    case "share_changed":
      return t(mine ? "log.shareChangedOut" : "log.shareChangedIn", { ...values, other: sharedWithName(event) });
    case "unshared":
      return t(mine ? "log.unsharedOut" : "log.unsharedIn", { ...values, other: sharedWithName(event) });
    case "account_created":
      return t("log.accountCreated", values);
    case "account_deleted":
      return t("log.accountDeleted", values);
    case "account_changed": {
      const change = detail(event, "change");
      if (change === "role") return t(detail(event, "role") === "admin" ? "log.roleAdmin" : "log.roleUser", values);
      if (change === "default_quota") {
        const bytes = event.details?.bytes;
        return typeof bytes === "number"
          ? t("log.defaultQuota", { size: formatSize(bytes) })
          : t("log.defaultQuotaNone");
      }
      if (change === "device_setup_canceled" && event.details?.someone_else === true) {
        return t("log.deviceSetupSomeoneElse", values);
      }
      return t(ACCOUNT_CHANGES[change] ?? "log.accountChanged", values);
    }
    case "backup_changed":
      return t(BACKUP_CHANGES[detail(event, "change")] ?? "log.backupChanged", values);
    case "backup_restored":
      return t("log.backupRestored");
    case "update_installed":
      return values.version ? t("log.updateInstalled", values) : t("log.updateInstalledUnknown");
    case "retention_changed":
      // Storage's change names its days. The activity log's names keep_days.
      return t(event.details?.trash_days !== undefined ? "log.storageRetentionChanged" : "log.retentionChanged");
    case "previews_changed":
      return t("log.previewsChanged");
    case "ocr_changed": {
      const codes = Array.isArray(event.details?.languages) ? (event.details.languages as string[]) : [];
      return event.details?.on === false
        ? t("log.ocrOff")
        : t("log.ocrOn", { languages: formatList(codes.map(languageName)) });
    }
    case "pack_changed": {
      const parts = Array.isArray(event.details?.parts) ? (event.details.parts as string[]) : [];
      return parts.length === 0 ? t("log.fontsOff") : t("log.fontsOn", { parts: formatList(parts.map(partName)) });
    }
    case "mail_changed":
      return t(MAIL_CHANGES[detail(event, "change")] ?? "log.mailChanged", { domain: detail(event, "domain") });
    case "group_created":
      return t("log.groupCreated", values);
    case "group_renamed":
      return t("log.groupRenamed", { from: detail(event, "from"), to: detail(event, "to") });
    case "group_deleted":
      return t("log.groupDeleted", values);
    case "server_renamed":
      // A server set up before names had none to rename from.
      return detail(event, "from")
        ? t("log.serverRenamed", { from: detail(event, "from"), to: detail(event, "to") })
        : t("log.serverNamed", { to: detail(event, "to") });
    case "time_zone_changed":
      // Until someone chose one, the server used its computer's.
      return detail(event, "from")
        ? t("log.timeZoneChanged", { from: detail(event, "from"), to: detail(event, "to") })
        : t("log.timeZoneChosen", { to: detail(event, "to") });
    case "group_joined":
      return t("log.groupJoined", values);
    case "group_left":
      return t("log.groupLeft", values);
    case "module_changed":
      return t(event.details?.on === true ? "log.moduleOn" : "log.moduleOff", { module: moduleName(String(event.details?.module ?? "")) });
    default:
      return t("log.other");
  }
}

/** A module's name, from its ID in an event. */
function moduleName(id: string): string {
  switch (id) {
    case "drive":
      return t("drive.title");
    case "notes":
      return t("apps.notes");
    default:
      return id;
  }
}
