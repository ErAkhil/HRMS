import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/session";
import { getEmailLogs } from "@/lib/actions/email-logs";
import { EmailLogClient } from "./_components/email-log-client";

export const metadata = { title: "Email Log | Monja HRMS" };

export default async function EmailLogPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { configured, items } = await getEmailLogs();

  return (
    <div className="page-container">
      <PageHeader title="Email Log" subtitle="Notification emails sent or recorded for your organization" />
      <EmailLogClient configured={configured} items={items} />
    </div>
  );
}
