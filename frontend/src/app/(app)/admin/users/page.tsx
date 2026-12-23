import { redirect } from "next/navigation";
import { getOrgUsers, type UserFilters, type UserRole } from "@/lib/actions/admin";
import { getInvitationOverview } from "@/lib/actions/invitations";
import { lastPageOf, pageParam } from "@/lib/paging";
import { AdminUsersClient } from "./_components/admin-users-client";
import { userListHref } from "./_components/user-list-href";

export const metadata = { title: "User Management" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ROLES: UserRole[] = ["SUPER_ADMIN", "HR_ADMIN", "MANAGER", "EMPLOYEE"];

export default async function UsersPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const sp = await searchParams;
  const filters: UserFilters = {
    page: pageParam(sp.page),
    search: typeof sp.search === "string" ? sp.search.trim().slice(0, 100) || undefined : undefined,
    role: ROLES.find((role) => role === sp.role),
  };
  const users = await getOrgUsers(filters);

  const lastPage = lastPageOf(users);
  if (users.page > lastPage) redirect(userListHref({ ...filters, page: lastPage }));

  const invitations = await getInvitationOverview(users.items.map((u) => u.id));

  return <AdminUsersClient data={users} filters={filters} invitations={invitations} />;
}
