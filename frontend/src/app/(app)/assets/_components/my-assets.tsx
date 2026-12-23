import type { Asset } from "@/lib/actions/assets";
import { CATEGORY_LABEL, formatMoment } from "./asset-options";

interface Props {
  assets: Asset[];
  loadFailed: boolean;
  /** HR sees this as a side section, so it reads differently when empty. */
  compact?: boolean;
}

export function MyAssets({ assets, loadFailed, compact }: Readonly<Props>) {
  if (compact && assets.length === 0) return null;
  return (
    <div className="card overflow-hidden">
      {/* On its own page the page title already says "My assets". */}
      {compact && (
        <div className="divider p-5">
          <h3 className="section-title">My assets</h3>
          <p className="text-muted">Company equipment currently issued to you. Return it to HR when you leave.</p>
        </div>
      )}
      {loadFailed && <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load your assets. Please try again.</p>}
      {!loadFailed && assets.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">
          Nothing is issued to you right now. If you hold company equipment that isn&apos;t listed, tell HR so it can be recorded.
        </p>
      )}
      {assets.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((a) => (
            <li key={a.id} className="rounded-lg border border-gray-3 p-4 dark:border-dark-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-dark dark:text-white">{a.name}</p>
                <span className="badge-info">{CATEGORY_LABEL[a.category]}</span>
              </div>
              <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Tag {a.tag}{a.serialNumber ? ` · S/N ${a.serialNumber}` : ""}</p>
              <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">Issued {formatMoment(a.assignedAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
