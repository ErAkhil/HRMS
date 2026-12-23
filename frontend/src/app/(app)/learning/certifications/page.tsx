import { getLearningData } from "@/lib/actions/learning";
import { CertificationsClient } from "./_components/certifications-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Certifications" };

export default async function CertificationsPage() {
  const { certifications } = await getLearningData().catch(orElse({
    certifications: [],
    enrollments: [],
    allCourses: [],
  }));

  const certs = certifications.map((c) => ({
    id: c.id,
    name: c.name,
    issuer: c.issuer,
    credential: null as string | null,
    earnedAt: c.earnedAt,
    expiresAt: c.expiresAt ?? null,
  }));

  return <CertificationsClient certifications={certs} />;
}
