"use client";

import { getTdsReturnFile } from "@/lib/actions/payroll-filings";
import { FilingDownload } from "../../_components/filing-download";

export function ReturnDownloads({ fy, quarter }: Readonly<{ fy: number; quarter: number }>) {
  return (
    <div className="card card-p space-y-4">
      <div>
        <h2 className="section-title">Files for the return</h2>
        <p className="text-muted">Import these into Protean&apos;s Return Preparation Utility (RPU) to make the FVU file.</p>
      </div>
      <div className={`grid gap-4 ${quarter === 4 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <FilingDownload label="Challans" help="One row per challan deposited for the quarter." load={() => getTdsReturnFile(fy, quarter, "challans")} />
        <FilingDownload
          label="Deductees"
          help="Annexure I: one row per person per month with tax deducted."
          load={() => getTdsReturnFile(fy, quarter, "deductees")}
        />
        {quarter === 4 && (
          <FilingDownload
            label="Salary details"
            help="Annexure II: the year's salary and tax for everyone paid in the year. Date of birth and gender aren't stored, so check the category column."
            load={() => getTdsReturnFile(fy, quarter, "salary")}
          />
        )}
      </div>
    </div>
  );
}
