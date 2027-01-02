"use client";

import { getRunFiling } from "@/lib/actions/payroll-filings";
import { FilingDownload } from "../../_components/filing-download";

export function FilingFilesCard({ runId, label }: Readonly<{ runId: string; label: string }>) {
  return (
    <div className="card card-p space-y-4">
      <div>
        <h2 className="section-title">Filing files · {label}</h2>
        <p className="text-muted">Ready to upload. People with a missing UAN or ESI number are left out and listed under the button.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <FilingDownload
          label="ECR file (EPFO)"
          help="Upload on the EPFO unified portal under ECR / Return Filing."
          load={() => getRunFiling(runId, "ecr")}
        />
        <FilingDownload
          label="ESI file"
          help="Paste the rows into ESIC's monthly contribution Excel template, then upload it on the ESIC portal."
          load={() => getRunFiling(runId, "esi")}
        />
        <FilingDownload
          label="PT by office"
          help="Professional tax per person, grouped by state and office, with a total for each office."
          load={() => getRunFiling(runId, "pt")}
        />
      </div>
    </div>
  );
}
