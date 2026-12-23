import { computeOnboardingSummary, parseOnboardingTasks, type OnboardingTaskItem } from './onboarding.logic';

export const ASSETS_TASK_ID = 1;
export const INTERVIEW_TASK_ID = 3;

export const EXIT_TASKS: readonly OnboardingTaskItem[] = [
  { id: ASSETS_TASK_ID, title: 'Assets Return', done: false },
  { id: 2, title: 'Knowledge Transfer', done: false },
  { id: INTERVIEW_TASK_ID, title: 'Exit Interview', done: false },
  { id: 4, title: 'Final Settlement', done: false },
];

/** The full exit checklist with any stored ticks applied; without a stored one, everything is open. */
export function parseExitTasks(raw: unknown): OnboardingTaskItem[] {
  const done = new Set(parseOnboardingTasks(raw).filter((t) => t.done).map((t) => t.id));
  return EXIT_TASKS.map((t) => ({ ...t, done: done.has(t.id) }));
}

export function countExits(checklists: OnboardingTaskItem[][]) {
  const open = (taskId: number) => checklists.filter((tasks) => tasks.some((t) => t.id === taskId && !t.done)).length;
  return {
    assetsPending: open(ASSETS_TASK_ID),
    exitInterviews: open(INTERVIEW_TASK_ID),
    completed: checklists.filter((tasks) => computeOnboardingSummary(tasks).status === 'COMPLETED').length,
  };
}
