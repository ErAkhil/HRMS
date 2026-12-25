import { getLearningData, getOrgLearningStats } from "@/lib/actions/learning";
import { LearningPageClient } from "./_components/learning-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Learning & Development" };

export default async function LearningPage() {
  const [{ enrollments, certifications, allCourses }, stats] = await Promise.all([
    getLearningData(),
    getOrgLearningStats(),
  ]);

  return (
    <LearningPageClient
      enrollments={enrollments.map((e) => ({
        id: e.id,
        courseId: e.courseId,
        title: e.course.title,
        category: e.course.category,
        duration: e.course.duration,
        progress: e.progress,
        completedAt: e.completedAt ?? null,
        enrolledAt: e.enrolledAt,
      }))}
      certifications={certifications.map((c) => ({
        id: c.id,
        name: c.name,
        issuer: c.issuer,
        earnedAt: c.earnedAt,
        expiresAt: c.expiresAt ?? null,
      }))}
      allCourses={allCourses.map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        duration: c.duration,
        level: c.level,
        enrollmentCount: c._count.enrollments,
      }))}
      stats={stats}
    />
  );
}

function LoadFailed() {
  return (
    <div className="page-container">
      <h1 className="page-title">Learning & Development</h1>
      <div role="alert" className="card card-p border border-rose-200 bg-rose-50 text-sm text-rose-700 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-300">
        Couldn&apos;t load your courses and learning stats. Please refresh the page in a moment.
      </div>
    </div>
  );
}
