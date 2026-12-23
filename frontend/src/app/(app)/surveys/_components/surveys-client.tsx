"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import type { Page } from "@/lib/paging";
import type { HrSurvey, OpenSurvey } from "@/lib/actions/recognition";
import { AnswerCard } from "./answer-card";
import { CreateSurveyForm } from "./create-survey-form";
import { SurveysTable } from "./surveys-table";
import { SurveyResultsDialog } from "./survey-results-dialog";

interface Props {
  open: Page<OpenSurvey> | null;
  surveys: Page<HrSurvey> | null;
  canManage: boolean;
  hasProfile: boolean;
}

const hrefFor = (page: number) => (page > 1 ? `/surveys?page=${page}` : "/surveys");

function OpenSurveys({ open, hasProfile, onAnswered, onError }: Readonly<{ open: Page<OpenSurvey> | null; hasProfile: boolean; onAnswered: () => void; onError: (m: string) => void }>) {
  if (!hasProfile) return <div className="card card-p text-sm text-muted">Your account has no employee profile, so there are no surveys for you to answer.</div>;
  if (!open) return <div className="card card-p text-sm text-muted">Couldn&apos;t load surveys. Please try again.</div>;
  if (open.items.length === 0) {
    return <div className="card card-p text-sm text-muted">You&apos;re all caught up. New pulse surveys from HR will show up here.</div>;
  }
  return (
    <div className="space-y-4">
      {open.items.map((s) => <AnswerCard key={s.id} survey={s} onAnswered={onAnswered} onError={onError} />)}
      {open.total > open.items.length && (
        <p className="text-sm text-muted">{open.total - open.items.length} more open survey(s) will show after you answer these.</p>
      )}
    </div>
  );
}

export function SurveysClient({ open, surveys, canManage, hasProfile }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<HrSurvey | null>(null);

  function handleAnswered() {
    setToast("Thanks! Your answer was saved anonymously.");
    router.refresh();
  }

  function handleCreated() {
    setCreating(false);
    setToast("Survey created");
    if (surveys && surveys.page > 1) router.push(hrefFor(1), { scroll: false });
    else router.refresh();
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pulse surveys</h1>
          <p className="mt-0.5 text-muted">Quick anonymous check-ins. HR sees only totals, never who answered what.</p>
        </div>
        {canManage && <button type="button" onClick={() => setCreating(true)} className="btn-primary">New survey</button>}
      </div>

      <section className="space-y-3">
        <h2 className="section-title">Open for you</h2>
        <OpenSurveys open={open} hasProfile={hasProfile} onAnswered={handleAnswered} onError={setToast} />
      </section>

      {canManage && (
        <section className="card overflow-hidden">
          <div className="divider p-5">
            <h2 className="section-title">All surveys</h2>
            <p className="text-muted">{surveys ? `${surveys.total} total` : "Couldn't load surveys"}</p>
          </div>
          {surveys && (
            <>
              <SurveysTable surveys={surveys.items} onView={setViewing} onMessage={setToast} />
              <div className="px-4"><Pagination page={surveys.page} pageSize={surveys.pageSize} total={surveys.total} hrefFor={hrefFor} /></div>
            </>
          )}
        </section>
      )}

      {creating && <CreateSurveyForm onClose={() => setCreating(false)} onCreated={handleCreated} />}
      {viewing && <SurveyResultsDialog survey={viewing} onClose={() => setViewing(null)} />}

      <Toast message={toast} />
    </div>
  );
}
