import type { UserRole, Plan } from "@/types/domain";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: UserRole;
      orgId: string;
      orgName: string;
      plan: Plan;
      employeeId: string | null;
      mustChangePassword: boolean;
    };
    accessToken: string;
    // Never present on a read session: only used as the unstable_update() payload after a token rotation.
    tokens?: { accessToken: string; refreshToken: string };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    orgId: string;
    orgName: string;
    plan: Plan;
    employeeId: string | null;
    accessToken: string;
    refreshToken: string;
    accessTokenExpires: number;
    mustChangePassword?: boolean;
  }
}
