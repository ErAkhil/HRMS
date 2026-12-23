import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import type { MyProfileSummary } from "@/lib/actions/my-dashboard";
import { formatDay, humanize, tenureText } from "./my-dashboard-format";

function Field({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="min-w-0">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-dark dark:text-white">{children}</dd>
    </div>
  );
}

export function MyProfileCard({ profile }: Readonly<{ profile: MyProfileSummary }>) {
  const schedule = profile.schedule ? `${profile.schedule.name} · ${profile.schedule.start}–${profile.schedule.end}` : "Company hours";

  return (
    <div className="flex h-full flex-col card-p">
      <div className="flex items-start gap-4">
        <Avatar src={profile.avatarUrl} name={profile.name} size={56} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold text-dark dark:text-white">{profile.name}</h3>
          <p className="truncate text-sm text-dark-5 dark:text-dark-6">
            {profile.title}
            {profile.department ? ` · ${profile.department}` : ""}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <span className="badge bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">{profile.employeeCode}</span>
            <span className="badge badge-gray">{humanize(profile.employmentType)}</span>
          </div>
        </div>
        <Link href="/profile" className="shrink-0 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
          View profile
        </Link>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Manager">{profile.manager ? `${profile.manager.name} (${profile.manager.title})` : "No manager assigned"}</Field>
        <Field label="Joined">{formatDay(profile.startDate)}</Field>
        <Field label="Tenure">{tenureText(profile.tenureMonths)}</Field>
        <Field label="Work schedule">{schedule}</Field>
        <Field label="Email">
          <a href={`mailto:${profile.email}`} className="hover:text-primary-600">{profile.email}</a>
        </Field>
        <Field label="Phone">{profile.phone ?? "Not added"}</Field>
        {profile.directReports > 0 && (
          <Field label="Direct reports">
            {profile.directReports} {profile.directReports === 1 ? "person" : "people"}
          </Field>
        )}
      </dl>
    </div>
  );
}
