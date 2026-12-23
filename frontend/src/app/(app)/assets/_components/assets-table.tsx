"use client";

import Link from "next/link";
import type { Asset, SettableAssetStatus } from "@/lib/actions/assets";
import { CATEGORY_LABEL, STATUS_BADGE, STATUS_LABEL, fullName } from "./asset-options";

export type AssetAction = { kind: "edit" | "assign" | "return"; asset: Asset } | { kind: "status"; asset: Asset; status: SettableAssetStatus };

const SETTABLE: SettableAssetStatus[] = ["AVAILABLE", "IN_REPAIR", "RETIRED", "LOST"];

interface Props {
  assets: Asset[];
  busyId: string | null;
  onAction: (action: AssetAction) => void;
}

function Holder({ asset }: Readonly<{ asset: Asset }>) {
  if (!asset.assignedTo) return <span className="text-dark-5 dark:text-dark-6">—</span>;
  return (
    <div>
      <p className="font-medium">{fullName(asset.assignedTo)}</p>
      {asset.heldByFormer && <span className="badge-error mt-1 inline-block">Held by former employee</span>}
    </div>
  );
}

function Actions({ asset, busyId, onAction }: Readonly<{ asset: Asset } & Omit<Props, "assets">>) {
  const busy = busyId === asset.id;
  return (
    <div className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
      <button type="button" disabled={busy} onClick={() => onAction({ kind: "edit", asset })} className="btn-secondary px-2.5 py-1 text-xs">Edit</button>
      {asset.status === "AVAILABLE" && (
        <button type="button" disabled={busy} onClick={() => onAction({ kind: "assign", asset })} className="btn-primary px-2.5 py-1 text-xs">Assign</button>
      )}
      {asset.status === "ASSIGNED" ? (
        <button type="button" disabled={busy} onClick={() => onAction({ kind: "return", asset })} className="btn-primary px-2.5 py-1 text-xs">Return</button>
      ) : (
        <select
          aria-label={`Change status of ${asset.tag}`}
          value=""
          disabled={busy}
          onChange={(e) => { const status = SETTABLE.find((s) => s === e.target.value); if (status) onAction({ kind: "status", asset, status }); }}
          className="input-field !h-8 w-auto min-w-[8rem] !py-0 pr-7 text-xs leading-none"
        >
          <option value="">Set status…</option>
          {SETTABLE.filter((s) => s !== asset.status).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      )}
      <Link href={`/assets/${asset.id}`} className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-300">History</Link>
    </div>
  );
}

export function AssetsTable({ assets, busyId, onAction }: Readonly<Props>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="thead-row">
            <th className="th">Tag</th>
            <th className="th">Asset</th>
            <th className="th">Category</th>
            <th className="th">Status</th>
            <th className="th">Held by</th>
            <th className="th">Actions</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((asset) => (
            <tr key={asset.id} className="tr-body">
              <td className="td font-mono text-xs">{asset.tag}</td>
              <td className="td">
                <p className="font-medium">{asset.name}</p>
                {asset.serialNumber && <p className="text-xs text-dark-5 dark:text-dark-6">S/N {asset.serialNumber}</p>}
              </td>
              <td className="td">{CATEGORY_LABEL[asset.category]}</td>
              <td className="td"><span className={STATUS_BADGE[asset.status]}>{STATUS_LABEL[asset.status]}</span></td>
              <td className="td"><Holder asset={asset} /></td>
              <td className="td"><Actions asset={asset} busyId={busyId} onAction={onAction} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
