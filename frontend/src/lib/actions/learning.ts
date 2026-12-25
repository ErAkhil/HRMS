"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type Enrollment = {
  id: string;
  courseId: string;
  progress: number;
  completedAt: string | null;
  enrolledAt: string;
  course: { title: string; category: string; duration: string };
};

export type Certification = {
  id: string;
  name: string;
  issuer: string;
  earnedAt: string;
  expiresAt: string | null;
};

export type Course = {
  id: string;
  title: string;
  category: string;
  duration: string;
  level: string;
  _count: { enrollments: number };
};

export type LearningData = {
  enrollments: Enrollment[];
  certifications: Certification[];
  allCourses: Course[];
};

export async function getLearningData(): Promise<LearningData> {
  await requireAuth();
  return api.get<LearningData>("/learning");
}

export async function getOrgLearningStats() {
  await requireAuth();
  return api.get<{
    totalEnrollments: number;
    completedEnrollments: number;
    certCount: number;
    completionRate: number;
  }>("/learning/stats");
}

export async function enrollInCourse(courseId: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.post<unknown>("/learning/enroll", { courseId });
  } catch (err) {
    return actionFailure(err, "Failed to enroll");
  }
  revalidatePath("/learning");
  revalidatePath("/learning/courses");
  return { ok: true };
}

export async function updateCourseProgress(enrollmentId: string, progress: number): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.patch<unknown>(`/learning/progress/${enrollmentId}`, { progress });
  } catch (err) {
    return actionFailure(err, "Failed to update progress");
  }
  revalidatePath("/learning");
  return { ok: true };
}

const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;

export type CourseInput = { title: string; category: string; duration: string; level: (typeof LEVELS)[number]; description?: string };

/** HR adds a course to the company's catalog. */
export async function createCourse(data: CourseInput): Promise<ActionResult> {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  const title = data.title.trim();
  const category = data.category.trim();
  const duration = data.duration.trim();
  if (!title || !category || !duration) return { ok: false, error: "Enter a title, category and duration" };
  if (!LEVELS.includes(data.level)) return { ok: false, error: "Choose a level" };
  try {
    await api.post<unknown>("/learning/courses", { title, category, duration, level: data.level, description: data.description?.trim() || undefined });
  } catch (err) {
    return actionFailure(err, "Failed to add course");
  }
  revalidatePath("/learning");
  revalidatePath("/learning/courses");
  return { ok: true };
}
