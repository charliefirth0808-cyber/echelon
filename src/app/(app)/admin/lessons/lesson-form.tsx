"use client";

import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form";
import { saveLesson } from "./actions";

type Lesson = {
  id: string;
  module: string;
  title: string;
  description: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  durationMin: number | null;
  isFreePreview: boolean;
  published: boolean;
};

export function LessonForm({ lesson, modules }: { lesson?: Lesson; modules: string[] }) {
  const [state, action] = useActionState(saveLesson, undefined);
  const v = (k: keyof Lesson) => state?.values?.[k] ?? (lesson ? String(lesson[k] ?? "") : "");
  const err = (k: string) => state?.fieldErrors?.[k];
  const field = (name: keyof Lesson, label: string, opts: { type?: string; placeholder?: string; hint?: string; list?: string } = {}) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`l-${name}`} className="text-[13px] text-muted">
        {label}
      </label>
      <input id={`l-${name}`} name={name} type={opts.type ?? "text"} defaultValue={v(name)} placeholder={opts.placeholder} list={opts.list} className="input" />
      {err(name) ? <span className="text-xs text-danger">{err(name)}</span> : opts.hint && <span className="text-xs text-faint">{opts.hint}</span>}
    </div>
  );
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <FormError message={state?.error} />
      <input type="hidden" name="id" value={lesson?.id ?? ""} />
      {field("module", "Module", { placeholder: "Module 1 · Getting started", list: "modules" })}
      <datalist id="modules">
        {modules.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {field("title", "Lesson title", { placeholder: "The honest truth about dropshipping" })}
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="l-description" className="text-[13px] text-muted">
          Description
        </label>
        <textarea id="l-description" name="description" defaultValue={v("description")} rows={3} className="input min-h-[96px] py-2.5" />
      </div>
      {field("videoUrl", "Video link", { placeholder: "https://…/lesson-01.mp4", hint: "A direct MP4 link, e.g. from Bunny Stream, Vercel Blob or Cloudflare R2." })}
      {field("posterUrl", "Thumbnail link (optional)", { placeholder: "https://…/lesson-01.jpg" })}
      {field("durationMin", "Length in minutes (optional)", { type: "number" })}
      <div className="flex flex-col justify-end gap-2 text-sm">
        <label className="flex min-h-[32px] items-center gap-2">
          <input type="checkbox" name="isFreePreview" defaultChecked={lesson?.isFreePreview ?? false} className="size-4 accent-[#10b981]" /> Free preview (anyone signed in can watch)
        </label>
        <label className="flex min-h-[32px] items-center gap-2">
          <input type="checkbox" name="published" defaultChecked={lesson?.published ?? true} className="size-4 accent-[#10b981]" /> Published
        </label>
      </div>
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-primary">{lesson ? "Save changes" : "Add lesson"}</SubmitButton>
      </div>
    </form>
  );
}
