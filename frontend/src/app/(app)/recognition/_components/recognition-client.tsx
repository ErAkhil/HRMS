"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import type { KudosItem, Leaderboard } from "@/lib/actions/recognition";
import { GiveKudosForm } from "./give-kudos-form";
import { KudosFeed } from "./kudos-feed";
import { LeaderboardCard } from "./leaderboard-card";
import { recognitionHref } from "./badges";

interface Props {
  kudos: KudosItem[];
  paging: { page: number; pageSize: number; total: number };
  leaderboard: Leaderboard | null;
  month: string | undefined;
  myEmployeeId: string | null;
  loadFailed: boolean;
}

export function RecognitionClient({ kudos, paging, leaderboard, month, myEmployeeId, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();

  function handleGiven() {
    setToast("Kudos sent!");
    if (paging.page > 1) router.push(recognitionHref({ month }), { scroll: false });
    else router.refresh();
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Recognition</h1>
          <p className="mt-0.5 text-muted">Thank a colleague for great work · up to 10 kudos a day</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {myEmployeeId ? (
            <GiveKudosForm myEmployeeId={myEmployeeId} onGiven={handleGiven} onError={setToast} />
          ) : (
            <div className="card card-p text-sm text-muted">Your account has no employee profile, so you can read kudos but not give them.</div>
          )}
          <div className="card overflow-hidden">
            <div className="divider p-5">
              <h2 className="section-title">Recent kudos</h2>
              <p className="text-muted">{paging.total} across the company</p>
            </div>
            <KudosFeed kudos={kudos} loadFailed={loadFailed} />
            <div className="px-4"><Pagination {...paging} hrefFor={(page) => recognitionHref({ page, month })} /></div>
          </div>
        </div>
        <LeaderboardCard leaderboard={leaderboard} />
      </div>

      <Toast message={toast} />
    </div>
  );
}
