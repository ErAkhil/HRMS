import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { getAsset } from "@/lib/actions/assets";
import { orElse } from "@/lib/or-else";
import { CATEGORY_LABEL, STATUS_BADGE, STATUS_LABEL, formatDay, formatMoment, fullName } from "../_components/asset-options";

export const metadata = { title: "Asset history" };

export default async function AssetHistoryPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { id } = await params;
  const asset = await getAsset(id).catch(orElse(null));
  if (!asset) notFound();

  const facts = [
    ["Category", CATEGORY_LABEL[asset.category]],
    ["Serial number", asset.serialNumber ?? "—"],
    ["Purchased", formatDay(asset.purchaseDate)],
    ["Cost", asset.cost === null ? "—" : `₹${asset.cost.toLocaleString("en-IN")}`],
    ["Held by", asset.assignedTo ? fullName(asset.assignedTo) : "Nobody"],
  ];

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <Link href="/assets" className="text-sm text-primary-600 hover:underline dark:text-primary-300">← All assets</Link>
          <h1 className="page-title mt-1">{asset.name} <span className="font-mono text-base text-dark-5 dark:text-dark-6">{asset.tag}</span></h1>
        </div>
        <span className={STATUS_BADGE[asset.status]}>{STATUS_LABEL[asset.status]}</span>
      </div>

      {asset.heldByFormer && (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
          Held by a former employee. Recover it, then record the return from the assets list.
        </p>
      )}

      <div className="card-p grid grid-cols-2 gap-4 sm:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <p className="text-muted">{label}</p>
            <p className="mt-0.5 text-sm font-medium text-dark dark:text-white">{value}</p>
          </div>
        ))}
        {asset.notes && <p className="col-span-full text-sm text-dark-5 dark:text-dark-6">{asset.notes}</p>}
      </div>

      <div className="card overflow-hidden">
        <div className="divider p-5">
          <h3 className="section-title">Assignment history</h3>
          <p className="text-muted">{asset.history.length} handover{asset.history.length === 1 ? "" : "s"}, newest first</p>
        </div>
        {asset.history.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">This asset has never been assigned. Use Assign on the assets list to hand it to someone.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="thead-row">
                  <th className="th">Employee</th>
                  <th className="th">Assigned</th>
                  <th className="th">Returned</th>
                  <th className="th">Handover note</th>
                  <th className="th">Condition on return</th>
                </tr>
              </thead>
              <tbody>
                {asset.history.map((h) => (
                  <tr key={h.id} className="tr-body">
                    <td className="td font-medium">
                      {fullName(h.employee)}
                      {!h.employee.isActive && <span className="badge-gray ml-2">Former</span>}
                    </td>
                    <td className="td">{formatMoment(h.assignedAt)}</td>
                    <td className="td">{h.returnedAt ? formatMoment(h.returnedAt) : <span className="badge-info">Still holding</span>}</td>
                    <td className="td text-dark-5 dark:text-dark-6">{h.notes ?? "—"}</td>
                    <td className="td text-dark-5 dark:text-dark-6">{h.condition ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
