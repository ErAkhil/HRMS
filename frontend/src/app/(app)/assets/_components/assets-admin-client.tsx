"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import { setAssetStatus, type Asset, type AssetCounts, type AssetFilters } from "@/lib/actions/assets";
import { AssetStats } from "./asset-stats";
import { AssetFiltersForm } from "./asset-filters";
import { AssetsTable, type AssetAction } from "./assets-table";
import { AssetFormModal } from "./asset-form-modal";
import { AssignModal, ReturnModal } from "./handover-modals";
import { STATUS_LABEL, assetsListHref } from "./asset-options";

interface Props {
  assets: Asset[];
  counts: AssetCounts;
  paging: { page: number; pageSize: number; total: number };
  filters: AssetFilters;
  loadFailed: boolean;
}

type Dialog = { kind: "create" } | { kind: "edit" | "assign" | "return"; asset: Asset } | null;

function emptyText(loadFailed: boolean, filters: AssetFilters, counts: AssetCounts) {
  if (loadFailed) return "Couldn't load assets. Please try again.";
  if (filters.search || filters.status || filters.category || filters.heldByFormer) return "No assets match your filters.";
  const any = Object.values(counts).some((n) => n > 0);
  return any ? "No assets on this page." : "No assets recorded yet. Add laptops, phones and ID cards to track who holds them.";
}

export function AssetsAdminClient({ assets, counts, paging, filters, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function done(message: string) {
    setDialog(null);
    setToast(message);
    router.refresh();
  }

  async function handleAction(action: AssetAction) {
    if (action.kind !== "status") { setDialog(action); return; }
    setBusyId(action.asset.id);
    try {
      const result = await setAssetStatus(action.asset.id, action.status);
      setToast(result.ok ? `${action.asset.tag} marked ${STATUS_LABEL[action.status].toLowerCase()}` : result.error);
    } catch {
      setToast("Failed to change the status. Please try again.");
    } finally {
      setBusyId(null);
      router.refresh();
    }
  }

  return (
    <>
      <AssetStats counts={counts} filters={filters} />

      <div className="card overflow-hidden">
        <div className="divider space-y-4 p-5">
          <div className="page-header">
            <div>
              <h3 className="section-title">Company assets</h3>
              <p className="text-muted">{paging.total} result{paging.total === 1 ? "" : "s"}</p>
            </div>
            <button type="button" onClick={() => setDialog({ kind: "create" })} className="btn-primary h-9">Add asset</button>
          </div>
          <AssetFiltersForm filters={filters} />
        </div>

        {assets.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">{emptyText(loadFailed, filters, counts)}</div>
        ) : (
          <AssetsTable assets={assets} busyId={busyId} onAction={handleAction} />
        )}

        <div className="px-4"><Pagination {...paging} hrefFor={(page) => assetsListHref({ ...filters, page })} /></div>
      </div>

      {dialog?.kind === "create" && <AssetFormModal asset={null} onClose={() => setDialog(null)} onSaved={done} onMessage={setToast} />}
      {dialog?.kind === "edit" && <AssetFormModal asset={dialog.asset} onClose={() => setDialog(null)} onSaved={done} onMessage={setToast} />}
      {dialog?.kind === "assign" && <AssignModal asset={dialog.asset} onClose={() => setDialog(null)} onDone={done} onMessage={setToast} />}
      {dialog?.kind === "return" && <ReturnModal asset={dialog.asset} onClose={() => setDialog(null)} onDone={done} onMessage={setToast} />}

      <Toast message={toast} />
    </>
  );
}
