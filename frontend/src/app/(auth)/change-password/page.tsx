import { requireAuth } from "@/lib/session";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ForcedChangeForm } from "./forced-change-form";

export const metadata = { title: "Set your password" };

export default async function ChangePasswordPage() {
  await requireAuth();
  return (
    <AuthCardShell title="Set a new password" subtitle="Your account still has a temporary password. Choose your own to continue.">
      <ForcedChangeForm />
    </AuthCardShell>
  );
}
