import { countAuditLogs, getAuditLogs } from "@/lib/actions/audit";
import { requireRole } from "@/lib/session";
import { monthToDate } from "@/lib/month-range";
import { orElse } from "@/lib/or-else";
import { AuditClient } from "./_components/AuditClient";
import { eventTypesFor } from "./_components/event-types";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string }>;
}) {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const defaults = monthToDate();
  const { from = defaults.from, to = defaults.to, type: asked } = await searchParams;
  const types = eventTypesFor(user.role);
  const type = types.find((t) => t.value === asked)?.value ?? "All";

  const logs = await getAuditLogs({ from, to, type }).catch(orElse([]));
  const total = await countAuditLogs({ from, to, type }).catch(orElse(logs.length));

  return <AuditClient logs={logs} total={Math.max(total, logs.length)} types={types} from={from} to={to} type={type} />;
}
