import type { UserRole } from "@/types/domain";

export type EventType = { value: string; label: string };

/** The first part of every action name the API records ("leave.policy_updated"); the filter matches on it. */
const EVENT_TYPES: EventType[] = [
  { value: "All", label: "All" },
  { value: "employee", label: "Employees" },
  { value: "department", label: "Departments" },
  { value: "attendance", label: "Attendance" },
  { value: "leave", label: "Leave" },
  { value: "claim", label: "Claims" },
  { value: "onboarding", label: "Onboarding" },
  { value: "invitation", label: "Invitations" },
  { value: "user", label: "Accounts & roles" },
  { value: "org", label: "Company" },
  { value: "plan", label: "Plan" },
];

/** Only super admins review job applications, so only their company's log has those events. */
export function eventTypesFor(role: UserRole): EventType[] {
  return role === "SUPER_ADMIN" ? [...EVENT_TYPES, { value: "talent", label: "Job applications" }] : EVENT_TYPES;
}
