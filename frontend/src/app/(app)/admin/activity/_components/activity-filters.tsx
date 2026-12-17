import Link from "next/link";
import type { ActivityFilters } from "@/lib/actions/activity";
import { FIELD, LABEL } from "@/app/(app)/attendance/schedules/_components/field";

type Props = { filters: ActivityFilters; areas: string[]; users: { id: string; name: string }[] };

// A plain GET form: filters live in the URL, so the server component re-reads them and views can be bookmarked.
export function ActivityFiltersForm({ filters, areas, users }: Readonly<Props>) {
  return (
    <form method="get" className="card-p flex flex-wrap items-end gap-3">
      <label className={LABEL}>
        Person
        <select name="userId" defaultValue={filters.userId ?? ""} className={FIELD}>
          <option value="">Everyone</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
      <label className={LABEL}>
        Area
        <select name="area" defaultValue={filters.area ?? ""} className={FIELD}>
          <option value="">All areas</option>
          {areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </label>
      <label className={LABEL}>
        Outcome
        <select name="outcome" defaultValue={filters.outcome ?? ""} className={FIELD}>
          <option value="">Any</option>
          <option value="ok">Succeeded</option>
          <option value="failed">Failed</option>
        </select>
      </label>
      <label className={LABEL}>
        From
        <input type="date" name="from" defaultValue={filters.from ?? ""} className={FIELD} />
      </label>
      <label className={LABEL}>
        To
        <input type="date" name="to" defaultValue={filters.to ?? ""} className={FIELD} />
      </label>
      <button type="submit" className="btn-primary">Filter</button>
      <Link href="/admin/activity" className="btn-secondary">Reset</Link>
    </form>
  );
}
