"use client";

import { useState } from "react";
import { createCourse, type CourseInput } from "@/lib/actions/learning";

const LEVELS: CourseInput["level"][] = ["Beginner", "Intermediate", "Advanced"];

interface Props {
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

export function NewCourseModal({ onClose, onSaved, onError }: Readonly<Props>) {
  const [form, setForm] = useState<CourseInput>({ title: "", category: "", duration: "", level: "Beginner", description: "" });
  const [saving, setSaving] = useState(false);
  const update = <K extends keyof CourseInput>(key: K, value: CourseInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await createCourse(form);
      if (!result.ok) { onError(result.error); return; }
      onSaved(`Added "${form.title.trim()}" to the catalog`);
    } catch {
      onError("Failed to add course. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay">
      <form onSubmit={handleSubmit} className="modal-panel max-w-md space-y-4 p-6">
        <h3 className="section-title">New Course</h3>
        <div>
          <label className="label-field" htmlFor="course-title">Title</label>
          <input id="course-title" required maxLength={200} value={form.title} onChange={(e) => update("title", e.target.value)} className="input-field h-9 w-full" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label-field" htmlFor="course-category">Category</label>
            <input id="course-category" required maxLength={80} value={form.category} onChange={(e) => update("category", e.target.value)} className="input-field h-9 w-full" />
          </div>
          <div>
            <label className="label-field" htmlFor="course-duration">Duration</label>
            <input id="course-duration" required maxLength={40} value={form.duration} onChange={(e) => update("duration", e.target.value)} className="input-field h-9 w-full" />
          </div>
        </div>
        <div>
          <label className="label-field" htmlFor="course-level">Level</label>
          <select id="course-level" value={form.level} onChange={(e) => update("level", e.target.value as CourseInput["level"])} className="input-field h-9 w-full">
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="label-field" htmlFor="course-description">Description (optional)</label>
          <textarea id="course-description" rows={3} maxLength={2000} value={form.description} onChange={(e) => update("description", e.target.value)} className="input-field w-full resize-none py-2" />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? "Saving..." : "Add Course"}</button>
        </div>
      </form>
    </div>
  );
}
