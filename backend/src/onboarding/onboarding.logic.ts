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
