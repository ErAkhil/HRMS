import { toKey } from '../leave/leave-dates';

export interface OnboardingTaskItem {
  id: number;
  title: string;
  done: boolean;
}

function coerceArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function coerceTaskId(rawId: unknown, fallback: number): number {
  if (typeof rawId === 'number' && Number.isFinite(rawId)) return rawId;
  if (typeof rawId === 'string' && rawId.trim().length > 0) {
    const n = Number(rawId);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

/** Whole days until a due date; negative once it is overdue. */
export function daysUntil(due: Date, now: Date): number {
  // Adding 0 turns the -0 that Math.ceil gives on the day itself into 0.
  return Math.ceil((due.getTime() - now.getTime()) / 86_400_000) + 0;
}

export function endsBeforeJoining(lastDay: Date, joined: Date): boolean {
  return toKey(lastDay) < toKey(joined);
}

export function parseOnboardingTasks(raw: unknown): OnboardingTaskItem[] {
  return coerceArray(raw)
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item, idx) => ({
      id: coerceTaskId(item.id, idx + 1),
      title: typeof item.title === 'string' ? item.title : `Task ${idx + 1}`,
      done: item.done === true,
    }));
}

export function toggleOnboardingTask(
  tasks: OnboardingTaskItem[],
  taskId: number,
  done: boolean,
): { tasks: OnboardingTaskItem[]; found: boolean } {
  let found = false;
  const next = tasks.map((task) => {
    if (task.id !== taskId) return task;
    found = true;
    return { ...task, done };
  });
  return { tasks: next, found };
}

export function computeOnboardingSummary(tasks: OnboardingTaskItem[]) {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.done).length;
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
  const status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' =
    total > 0 && completed === total
      ? 'COMPLETED'
      : completed > 0
        ? 'IN_PROGRESS'
        : 'NOT_STARTED';
  return { total, completed, pending: total - completed, progress, status };
}
