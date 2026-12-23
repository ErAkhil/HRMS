import { hasPlanAccess, requireAuth } from "@/lib/session";
import { Sidebar } from "@/components/layout/sidebar";
import { CallHost } from "@/components/layout/calls/call-host";
import { Header } from "@/components/layout/header";
import { IdleWatcherHost } from "@/components/attendance/idle/idle-watcher-host";
import type { PropsWithChildren } from "react";

export default async function AppLayout({ children }: PropsWithChildren) {
  const user = await requireAuth();

  return (
    <CallHost enabled={hasPlanAccess(user.plan, "PRO_MAX")}>
      <div className="flex min-h-screen">
        <Sidebar />
        <div className="w-full min-w-0 bg-gray-2 dark:bg-[#111827]">
          <Header />
          <main className="isolate mx-auto w-full max-w-screen-2xl overflow-hidden p-4 md:p-6 2xl:p-10">
            {children}
          </main>
          <IdleWatcherHost />
        </div>
      </div>
    </CallHost>
  );
}
