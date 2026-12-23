import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getCandidateBoard, getJobPostings, type CandidateBoard } from "@/lib/actions/recruitment";
import { KanbanColumn } from "./_components/KanbanColumn";
import { NO_CANDIDATES } from "./candidates/_components/stages";
import { orElse } from "@/lib/or-else";

const STAGE_CONFIG = {
  APPLIED:   { title: "Applied",   headerColor: "bg-primary-50 dark:bg-primary-900/20", dotColor: "bg-primary-500" },
  SCREENING: { title: "Screening", headerColor: "bg-amber-light dark:bg-amber-dark/10", dotColor: "bg-amber-500" },
  INTERVIEW: { title: "Interview", headerColor: "bg-sky-50 dark:bg-sky-dark/10",    dotColor: "bg-sky-500" },
  OFFER:     { title: "Offer",     headerColor: "bg-violet-light dark:bg-violet-dark/10", dotColor: "bg-violet-500" },
  HIRED:     { title: "Hired",     headerColor: "bg-emerald-light dark:bg-emerald-dark/10", dotColor: "bg-emerald-500" },
};

type Stage = keyof typeof STAGE_CONFIG;

const EMPTY_BOARD: CandidateBoard = { stageCounts: NO_CANDIDATES, pageSize: 10, columns: [] };

function toColumns({ columns, stageCounts }: CandidateBoard) {
  return (Object.keys(STAGE_CONFIG) as Stage[]).map((stage) => ({
    stage,
    ...STAGE_CONFIG[stage],
    total: stageCounts[stage],
    candidates: columns.find((c) => c.stage === stage)?.items ?? [],
  }));
}

type Column = ReturnType<typeof toColumns>[number];

function RecruitmentHeader({ openJobs }: Readonly<{ openJobs: number }>) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">Recruitment Pipeline</h1>
        <p className="text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {openJobs} open position{openJobs === 1 ? "" : "s"}
          </span>
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Link href="/recruitment/jobs" className="btn-secondary">View Jobs</Link>
        <Link href="/recruitment/candidates" className="btn-secondary">All Candidates</Link>
      </div>
    </div>
  );
}

function PipelineStatsBar({ columns, totalCandidates }: Readonly<{ columns: Column[]; totalCandidates: number }>) {
  return (
    <div className="card-p">
      <div className="flex flex-wrap items-center gap-6">
        {columns.map((col) => (
          <div key={col.stage} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${col.dotColor}`} />
            <span className="text-muted">{col.title}</span>
            <span className="text-xs font-bold text-dark dark:text-white">{col.total}</span>
          </div>
        ))}
        <div className="ml-auto text-muted">
          Total: <span className="font-bold text-dark dark:text-white">{totalCandidates} candidate{totalCandidates === 1 ? "" : "s"}</span>
        </div>
      </div>
      {totalCandidates > 0 && (
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full flex gap-0.5">
          {columns.map((col) => {
            const pct = Math.round((col.total / totalCandidates) * 100);
            if (pct === 0) return null;
            return <div key={col.stage} className={col.dotColor.replace("bg-", "bg-")} style={{ width: `${pct}%` }} />;
          })}
        </div>
      )}
    </div>
  );
}

function PipelineBoard({ columns, pageSize }: Readonly<{ columns: Column[]; pageSize: number }>) {
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex gap-4 min-w-max">
        {columns.map((col) => (
          <KanbanColumn
            key={col.stage}
            stage={col.stage}
            title={col.title}
            headerColor={col.headerColor}
            dotColor={col.dotColor}
            candidates={col.candidates}
            total={col.total}
            pageSize={pageSize}
          />
        ))}
      </div>
    </div>
  );
}

export default async function RecruitmentPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [board, jobs] = await Promise.all([
    getCandidateBoard().catch(orElse(EMPTY_BOARD)),
    getJobPostings().catch(orElse([])),
  ]);

  const columns = toColumns(board);
  const totalCandidates = Object.values(board.stageCounts).reduce((sum, n) => sum + n, 0);
  const openJobs = jobs.filter((j) => j.isActive).length;

  return (
    <div className="page-container">
      <RecruitmentHeader openJobs={openJobs} />
      <PipelineStatsBar columns={columns} totalCandidates={totalCandidates} />
      <PipelineBoard columns={columns} pageSize={board.pageSize} />
    </div>
  );
}
