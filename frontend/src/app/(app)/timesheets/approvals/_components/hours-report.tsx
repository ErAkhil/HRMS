import type { HoursTotal, TimesheetReport } from "@/lib/actions/timesheets";
import { formatMinutes } from "../../_components/hours";
import type { ApprovalsParams } from "./approvals-href";

interface Props {
  report: TimesheetReport | null;
  error: string | null;
  params: ApprovalsParams;
  projects: { id: string; name: string }[];
}

function Breakdown({ title, rows, empty }: Readonly<{ title: string; rows: (HoursTotal & { id: string; name: string })[]; empty: string }>) {
  return (
    // .th sets text-left as a utility, so plain text-right loses; ! keeps headings over their numbers.
    <div className="w-0 min-w-full overflow-x-auto">
      <table className="w-full min-w-[480px] table-fixed text-sm tabular-nums">
        <thead>
          <tr className="thead-row">
            <th className="th w-auto">{title}</th>
            <th className="th w-28 !text-right">Hours</th>
            <th className="th w-28 !text-right">Billable</th>
            <th className="th w-32 !text-right">Non-billable</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={4} className="td py-6 text-center text-muted">{empty}</td></tr>
          ) : rows.map((r) => (
            <tr key={r.id} className="tr-body">
              <td className="td truncate font-medium" title={r.name}>{r.name}</td>
              <td className="td text-right">{formatMinutes(r.minutes)}</td>
              <td className="td text-right">{formatMinutes(r.billableMinutes)}</td>
              <td className="td text-right">{formatMinutes(r.minutes - r.billableMinutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A plain GET form: the filters go into the URL and the server page loads the report. */
export function HoursReport({ report, error, params, projects }: Readonly<Props>) {
  const empty = params.submitted ? "No approved or submitted hours in this range." : "No approved hours in this range. Tick “Include submitted” to see weeks still waiting.";
  return (
    <section className="card overflow-hidden" aria-labelledby="hours-report">
      <div className="divider p-5">
        <h3 id="hours-report" className="section-title">Hours report</h3>
        <p className="text-muted">Your team&apos;s logged hours by project and person, up to 93 days at a time.</p>
        <form method="get" action="/timesheets/approvals" className="mt-4 flex flex-wrap items-end gap-3">
          {params.status !== "SUBMITTED" && <input type="hidden" name="status" value={params.status} />}
          <div>
            <label className="label-field" htmlFor="report-from">From</label>
            <input id="report-from" name="from" type="date" required defaultValue={params.from} className="input-field h-9" />
          </div>
          <div>
            <label className="label-field" htmlFor="report-to">To</label>
            <input id="report-to" name="to" type="date" required defaultValue={params.to} className="input-field h-9" />
          </div>
          <div>
            <label className="label-field" htmlFor="report-project">Project</label>
            <select id="report-project" name="project" defaultValue={params.project ?? ""} className="input-field h-9">
              <option value="">All projects</option>
              <option value="none">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" name="submitted" value="1" defaultChecked={params.submitted} />
            Include submitted
          </label>
          <button type="submit" className="btn-primary">Show</button>
        </form>
      </div>

      {error && <p role="alert" className="px-5 py-6 text-center text-sm text-rose-600">{error}</p>}
      {report && (
        <>
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
            <div><p className="text-muted">Total</p><p className="text-xl font-semibold">{formatMinutes(report.total.minutes)}</p></div>
            <div><p className="text-muted">Billable</p><p className="text-xl font-semibold text-emerald-600">{formatMinutes(report.total.billableMinutes)}</p></div>
            <div><p className="text-muted">Non-billable</p><p className="text-xl font-semibold">{formatMinutes(report.total.minutes - report.total.billableMinutes)}</p></div>
          </div>
          <Breakdown title="Project" empty={empty} rows={report.byProject.map((r) => ({ ...r, id: r.projectId ?? "none" }))} />
          <Breakdown title="Person" empty={empty} rows={report.byPerson.map((r) => ({ ...r, id: r.employeeId }))} />
        </>
      )}
    </section>
  );
}
