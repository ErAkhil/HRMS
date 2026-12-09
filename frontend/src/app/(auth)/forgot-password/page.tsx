import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCardShell title="Forgot your password?" subtitle="Enter your work email and we'll send you a link to reset it.">
      <ForgotPasswordForm />
    </AuthCardShell>
  );
}
