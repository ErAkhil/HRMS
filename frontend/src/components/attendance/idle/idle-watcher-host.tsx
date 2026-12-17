import { requireAuth, hasPlanAccess } from "@/lib/session";
import { getIdleConfig } from "@/lib/actions/idle";
import { IdleWatcher } from "./idle-watcher";

/** Mounted once in the app layout so idle stretches are caught on every page, not only on Attendance. */
export async function IdleWatcherHost() {
  const user = await requireAuth();
  if (!hasPlanAccess(user.plan, "PRO_MAX")) return null;
  const config = await getIdleConfig();
  if (!config?.enabled || config.exempt) return null;
  return <IdleWatcher config={config} />;
}
