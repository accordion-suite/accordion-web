// Reports other mail servers send about a domain's mail (decision 44): who
// sent mail as the domain lately, and whether it passed the checks.

import { formatList, formatNumber, t } from "../i18n.ts";
import { at, Check, StepTitle } from "./mail-parts.tsx";
import { LoadState, useLoad } from "./parts.tsx";

interface Source {
  address: string;
  messages: number;
  passed: number;
  reporters: string[];
}

interface Reports {
  /** Where other servers send them. */
  address: string;
  /** Whether the domain's mail comes here, so its record asks for them. */
  receiving: boolean;
  days: number;
  reports: number;
  reporters: string[];
  messages: number;
  failed: number;
  sources: Source[];
  /** This server's public address, to tell its own mail apart. */
  here: string | null;
}

/** What the reports say, as a line on the domain's card. Nothing until the
 * domain's mail comes here, since none come before. */
export function ReportsCheck({ domain }: { domain: string }) {
  const reports = useLoad<Reports>(`${at(domain)}/reports`);
  const data = reports.data;
  if (data === null || !data.receiving) return null;
  if (data.reports === 0) {
    return (
      <Check state="ok" title={t("mailReports.title")}>
        {t("mailReports.noneYet")}
      </Check>
    );
  }
  return data.failed > 0 ? (
    <Check state="attention" title={t("mailReports.title")}>
      {t("mailReports.failedHint", { count: formatNumber(data.failed), days: data.days })}
    </Check>
  ) : (
    <Check state="ok" title={t("mailReports.title")}>
      {t("mailReports.passedHint", { domain, days: data.days })}
    </Check>
  );
}

export function ReportsStep({ domain, onBack }: { domain: string; onBack: () => void }) {
  const reports = useLoad<Reports>(`${at(domain)}/reports`);
  const data = reports.data;
  return (
    <section class="settings-card">
      <StepTitle>{t("mailReports.pageTitle", { domain })}</StepTitle>
      <p>{t("mailReports.intro", { domain })}</p>
      {data === null ? (
        <LoadState error={reports.error} />
      ) : !data.receiving ? (
        <p class="hint">{t("mailReports.notYet", { domain })}</p>
      ) : data.reports === 0 ? (
        <p class="hint">{t("mailReports.noneYet")}</p>
      ) : (
        <>
          <p>
            {t("mailReports.summary", {
              days: data.days,
              reporters: formatList(data.reporters),
              messages: formatNumber(data.messages),
              domain,
            })}{" "}
            {data.failed === 0 ? t("mailReports.allPassed") : t("mailReports.someFailed", { count: formatNumber(data.failed) })}
          </p>
          <ul class="rows">
            {data.sources.map((source) => {
              const failed = source.messages - source.passed;
              const here = source.address === data.here;
              return (
                <Check
                  key={source.address}
                  state={failed > 0 ? "attention" : "ok"}
                  title={here ? t("mailReports.thisServer", { address: source.address }) : source.address}
                >
                  {failed === 0
                    ? t("mailReports.sourcePassed", { count: formatNumber(source.messages) })
                    : t("mailReports.sourceFailed", {
                        count: formatNumber(source.messages),
                        failed: formatNumber(failed),
                      })}{" "}
                  {t("mailReports.reportedBy", { reporters: formatList(source.reporters) })}
                </Check>
              );
            })}
          </ul>
          {data.failed > 0 && <p class="hint">{t("mailReports.failedMeans")}</p>}
        </>
      )}
      <p class="hint">{t("mailReports.address", { address: data?.address ?? `dmarc-reports@${domain}` })}</p>
      <div class="form-buttons">
        <button type="button" class="secondary" onClick={onBack}>
          {t("mailSettings.back")}
        </button>
      </div>
    </section>
  );
}
