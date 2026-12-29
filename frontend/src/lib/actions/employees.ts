"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { UserRole } from "@/types/domain";
import type { PlanName } from "@/lib/actions/plan";

/** seatLimit: the plan is full, so the page can point to /upgrade. */
type Failure = { ok: false; error: string; seatLimit?: boolean };
type ActionResult = { ok: true } | Failure;

/** Seats after adding people, sent back by the API when the plan is nearly or over full. */
export type SeatWarning = { plan: PlanName; limit: number | null; used: number; warn: boolean; overLimit: boolean; blocked: boolean };

function failure(err: unknown, message: string): Failure {
  unstable_rethrow(err);
  const error = err instanceof Error ? err.message : message;
  return { ok: false, error, ...(err instanceof ApiError && err.code === "SEAT_LIMIT" && { seatLimit: true }) };
}

const employeeSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  title: z.string().min(1),
  departmentId: z.string().optional(),
  employmentType: z.string().default("Full-time"),
  startDate: z.string(),
  salary: z.coerce.number().positive(),
  phone: z.string().optional(),
  role: z.enum(["SUPER_ADMIN", "HR_ADMIN", "MANAGER", "EMPLOYEE"]).default("EMPLOYEE"),
  managerId: z.string().min(1).max(64).optional(),
});

export type ManagerRef = { id: string; firstName: string; lastName: string };

export type EmployeeProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  title: string;
  employeeCode: string;
  employmentType: string;
  startDate: string;
  /** null when the viewer isn't allowed to see compensation */
  salary: number | null;
  /** Null unless the viewer is HR or the person. */
  pan: string | null;
  uan: string | null;
  esiNumber: string | null;
  officeLocation: { id: string; name: string } | null;
  avatarUrl: string | null;
  isOwner: boolean;
  /** null unless the viewer is HR or a super admin */
  role: UserRole | null;
  isActive: boolean;
  departmentId: string | null;
  department: { id: string; name: string; color: string } | null;
  manager: (ManagerRef & { title: string }) | null;
  /** Active people who report to this person; 0 unless the viewer is HR or a super admin. */
  activeReports: number;
  leaveBalances: Array<{ id: string; leaveType: string; total: number; used: number; pending: number; year: number }>;
  goals: Array<{ id: string; title: string; status: string; targetDate: string | null }>;
};

export type SerializedEmployee = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  title: string;
  employeeCode: string;
  employmentType: string;
  avatarUrl: string | null;
  isActive: boolean;
  startDate: string;
  department: { name: string } | null;
  manager: ManagerRef | null;
  /** null unless the viewer is HR or a super admin */
  role: UserRole | null;
};

export type Department = { id: string; name: string };

export type MyProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string;
  department: string | null;
  avatarUrl: string | null;
  startDate: string;
  employmentType: string;
  goalsDone: number;
  tasksDone: number;
  coursesCount: number;
  certsCount: number;
};

export type EmployeeFilters = { page?: number; pageSize?: number; search?: string; departmentId?: string; sort?: "name" | "newest" };

/** One page of the active people in the company. */
export async function getEmployees(filters: EmployeeFilters = {}): Promise<Page<SerializedEmployee>> {
  await requireAuth();
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.search) params.set("search", filters.search);
  if (filters.departmentId) params.set("departmentId", filters.departmentId);
  if (filters.sort) params.set("sort", filters.sort);
  return api.get<Page<SerializedEmployee>>(`/employees?${params}`);
}

export type EmployeeOverview = {
  /** Active people. */
  total: number;
  onLeaveToday: number;
  joinedLast30Days: number;
  /** People who have left. */
  inactive: number;
  /** Null when the plan has no recruitment. */
  openPositions: number | null;
  /** Largest first; a null name counts people without a department. */
  departments: { name: string | null; count: number }[];
  employmentTypes: { name: string; count: number }[];
};

export async function getEmployeeOverview(): Promise<EmployeeOverview> {
  await requireAuth();
  return api.get<EmployeeOverview>("/employees/overview");
}

export type EmployeeMatches = { total: number; items: { id: string; name: string; title: string; department: string | null; role: UserRole | null }[] };

/** The first matches for a people picker, with the total so the picker can say when there are more. */
export async function findEmployees(search: string): Promise<EmployeeMatches> {
  const { items, total } = await getEmployees({ search: search.trim().slice(0, 100), pageSize: 20 });
  return { total, items: items.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, title: e.title, department: e.department?.name ?? null, role: e.role })) };
}

export async function getEmployee(id: string): Promise<EmployeeProfile | null> {
  await requireAuth();
  try {
    return await api.get<EmployeeProfile | null>(`/employees/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

const updateEmployeeSchema = z.object({
  firstName: z.string().min(1, "First name required"),
  // Some people have a single name, and imports accept them without a last one.
  lastName: z.string(),
  phone: z.string().optional(),
  title: z.string().min(1, "Title required"),
  departmentId: z.string().optional(),
  employmentType: z.string().optional(),
  salary: z.coerce.number().nonnegative("Salary cannot be negative"),
  /** The day a salary change takes effect; left out, today in the company's time zone. */
  salaryEffectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Effective from must be a date").optional(),
  /** Left out keeps the current manager; null removes it. */
  managerId: z.string().min(1).max(64).nullable().optional(),
  /** Tax ids and office: left out keeps them; null clears. */
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, "PAN must look like ABCDE1234F").nullable().optional(),
  uan: z.string().trim().regex(/^\d{12}$/, "UAN must be 12 digits").nullable().optional(),
  esiNumber: z.string().trim().regex(/^\d{10}$/, "ESI number must be 10 digits").nullable().optional(),
  officeLocationId: z.string().min(1).max(64).nullable().optional(),
});

export async function updateEmployee(id: string, data: z.infer<typeof updateEmployeeSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = updateEmployeeSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  try {
    await api.patch<unknown>(`/employees/${id}`, parsed.data);
  } catch (err) {
    return failure(err, "Could not update the profile");
  }
  revalidatePath("/employees");
  revalidatePath("/employees/profile");
  return { ok: true };
}

export type SalaryHistoryItem = {
  id: string;
  annualSalary: number;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  changedBy: string | null;
  createdAt: string;
  status: "PAST" | "CURRENT" | "UPCOMING";
};

export type SalaryHistory = { currentSalary: number; items: SalaryHistoryItem[] };

/** Who earned what from when: HR of the company, or the person themself. Null when the API refuses. */
export async function getSalaryHistory(id: string): Promise<SalaryHistory | null> {
  await requireAuth();
  try {
    return await api.get<SalaryHistory>(`/employees/${encodeURIComponent(id)}/salary-history`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
    throw err;
  }
}

/** `reassignTo` moves the person's active reports to someone else; null leaves them without a manager. */
export async function deactivateEmployee(id: string, reassignTo?: string | null): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  if (reassignTo !== undefined && reassignTo !== null && !/^[\w-]{1,64}$/.test(reassignTo)) return { ok: false, error: "Invalid manager" };
  try {
    await api.patch<unknown>(`/employees/${id}/deactivate`, reassignTo === undefined ? undefined : { reassignTo });
  } catch (err) {
    return failure(err, "Could not deactivate the account");
  }
  revalidatePath("/employees");
  return { ok: true };
}

export async function getDepartments(): Promise<Department[]> {
  await requireAuth();
  return api.get<Department[]>("/employees/departments");
}

export type CreateEmployeeResult = { ok: true; tempPassword: string; userId: string; seatWarning: SeatWarning | null } | Failure;

export async function createEmployee(data: z.input<typeof employeeSchema>): Promise<CreateEmployeeResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = employeeSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  try {
    const { tempPassword, userId, seatWarning } = await api.post<Omit<Extract<CreateEmployeeResult, { ok: true }>, "ok">>("/employees", parsed.data);
    revalidatePath("/employees");
    return { ok: true, tempPassword, userId, seatWarning };
  } catch (err) {
    return failure(err, "Could not add the employee");
  }
}

const assignManagerSchema = z.object({
  employeeIds: z.array(z.string().min(1).max(64)).min(1).max(200),
  managerId: z.string().min(1).max(64).nullable(),
});

/** Gives everyone listed the same manager, or null to remove it; the API changes all of them or none. */
export async function assignManager(data: z.infer<typeof assignManagerSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = assignManagerSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    await api.patch<unknown>("/employees/manager", parsed.data);
  } catch (err) {
    return failure(err, "Could not change the manager");
  }
  revalidatePath("/employees");
  revalidatePath("/employees/profile");
  return { ok: true };
}

export async function getMyProfile(): Promise<MyProfile | null> {
  await requireAuth();
  return api.get<MyProfile | null>("/employees/me/profile");
}

export type OrgEmployee = {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  avatarUrl: string | null;
  managerId: string | null;
  department: { name: string } | null;
};

export async function getOrgChartData(): Promise<OrgEmployee[]> {
  await requireAuth();
  return api.get<OrgEmployee[]>("/employees/org-chart");
}

export type ResetPasswordResult = { ok: true; email: string; tempPassword: string } | Failure;

export async function resetEmployeePassword(id: string): Promise<ResetPasswordResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    const result = await api.post<{ email: string; tempPassword: string }>(`/employees/${id}/reset-password`);
    return { ok: true, ...result };
  } catch (err) {
    return failure(err, "Could not reset the password");
  }
}

const IMPORT_FIELDS = ["firstName", "lastName", "email", "role", "title", "department", "managerEmail", "joinDate", "annualSalary", "phone"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportRowInput = Partial<Record<ImportField, string>>;

const importRowsSchema = z.array(z.object(Object.fromEntries(IMPORT_FIELDS.map((f) => [f, z.string().max(254).optional()])))).min(1).max(2000);

export type ImportPreview = {
  results: { line: number; email: string; ok: boolean; errors: string[] }[];
  newDepartments: string[];
  summary: { rows: number; valid: number; invalid: number; newDepartments: number };
  /** blocked: the file would not fit the plan, so committing it will be refused. */
  seats: SeatWarning & { adding: number };
};
export type ImportOutcome = { created: number; departmentsCreated: number; needInvitation: number; userIds: string[]; seatWarning: SeatWarning | null };

async function sendImport<T>(step: "preview" | "commit", rows: ImportRowInput[]): Promise<({ ok: true } & T) | Failure> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = importRowsSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "The file must have between 1 and 2,000 people, with no value longer than 254 characters" };
  try {
    const result = await api.post<T>(`/employees/import/${step}`, { rows: parsed.data });
    if (step === "commit") revalidatePath("/employees");
    return { ok: true, ...result };
  } catch (err) {
    return failure(err, step === "preview" ? "Could not check the file" : "Could not import the employees");
  }
}

/** Checks every row on the server; nothing is saved. */
export async function previewEmployeeImport(rows: ImportRowInput[]) {
  return sendImport<ImportPreview>("preview", rows);
}

/** Creates everyone in the file, or nobody if any row has an error. */
export async function commitEmployeeImport(rows: ImportRowInput[]) {
  return sendImport<ImportOutcome>("commit", rows);
}
