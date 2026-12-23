import type { ClaimCategory, ClaimStatus } from "@/lib/actions/reimbursements";

export type ClaimRow = {
  id: string;
  employeeName: string;
  category: ClaimCategory;
  amount: number;
  date: string;
  description: string;
  status: ClaimStatus;
  isOwn: boolean;
};

const STATUS_BADGE: Record<ClaimStatus, string> = {
  PENDING: "badge-warning",
  APPROVED: "badge-success",
  REJECTED: "badge-error",
};

const CATEGORY_COLOR: Record<ClaimCategory, string> = {
  TRAVEL: "badge-info",
  MEALS: "badge-success",
  EQUIPMENT: "badge-ai",
  MEDICAL: "badge-error",
  TRAINING: "badge-warning",
  OTHER: "badge-gray",
};

interface Props {
  claims: ClaimRow[];
  canDecide: boolean;
  deciding: string | null;
  onDecide: (id: string, decision: "approve" | "reject") => void;
}

function DecideCell({ claim, deciding, onDecide }: Readonly<{ claim: ClaimRow } & Pick<Props, "deciding" | "onDecide">>) {
  if (claim.status !== "PENDING") return <td className="td" />;
  if (claim.isOwn) return <td className="td"><span className="text-xs text-dark-5 dark:text-dark-6">Awaiting another reviewer</span></td>;
  return (
    <td className="td">
      <div className="flex gap-2">
        <button
          onClick={() => onDecide(claim.id, "approve")}
          disabled={deciding === claim.id}
          className="rounded-lg bg-emerald-light px-3 py-1.5 text-xs font-medium text-emerald-dark hover:bg-emerald-100 disabled:opacity-60 dark:bg-emerald-dark/20 dark:text-emerald"
        >
          Approve
        </button>
        <button
          onClick={() => onDecide(claim.id, "reject")}
          disabled={deciding === claim.id}
          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-900/20 dark:text-rose-300"
        >
          Reject
        </button>
      </div>
    </td>
  );
}

export function ClaimsTable({ claims, canDecide, deciding, onDecide }: Readonly<Props>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="thead-row">
            <th className="th">Employee</th>
            <th className="th">Category</th>
            <th className="th text-right">Amount</th>
            <th className="th">Date</th>
            <th className="th">Description</th>
            <th className="th">Status</th>
            {canDecide && <th className="th">Action</th>}
          </tr>
        </thead>
        <tbody>
          {claims.map((claim) => (
            <tr key={claim.id} className="tr-body">
              <td className="td font-medium">{claim.employeeName}</td>
              <td className="td">
                <span className={CATEGORY_COLOR[claim.category] ?? CATEGORY_COLOR.OTHER}>
                  {claim.category.charAt(0) + claim.category.slice(1).toLowerCase()}
                </span>
              </td>
              <td className="td text-right font-semibold">₹{claim.amount.toLocaleString("en-IN")}</td>
              <td className="td text-dark-5 dark:text-dark-6">
                {new Date(claim.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}
              </td>
              <td className="td max-w-[200px] truncate text-dark-5 dark:text-dark-6" title={claim.description}>
                {claim.description}
              </td>
              <td className="td">
                <span className={STATUS_BADGE[claim.status] ?? STATUS_BADGE.PENDING}>{claim.status}</span>
              </td>
              {canDecide && <DecideCell claim={claim} deciding={deciding} onDecide={onDecide} />}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
