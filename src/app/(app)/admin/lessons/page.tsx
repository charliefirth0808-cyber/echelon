import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { listLessons } from "@/lib/course";
import { isAdminEmail } from "@/lib/env";
import { deleteLesson, moveLesson } from "./actions";
import { LessonForm } from "./lesson-form";

export const metadata = { title: "Manage lessons" };

export default async function AdminLessonsPage({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string }> }) {
  const user = await requireUser();
  if (!isAdminEmail(user.email)) redirect("/course");
  const sp = await searchParams;
  const lessons = await listLessons(true);
  const editing = lessons.find((l) => l.id === sp.edit);
  const modules = [...new Set(lessons.map((l) => l.module))];

  return (
    <>
      <PageHeader title="Manage lessons" subtitle="Add, edit, reorder and publish course lessons. Members see changes right away." />
      {sp.saved && (
        <p role="status" className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-brand-soft">
          Lesson saved.
        </p>
      )}

      <section className="glass flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">{editing ? `Edit “${editing.title}”` : "Add a lesson"}</h2>
          {editing && (
            <Link href="/admin/lessons" className="text-sm text-muted hover:text-fg">
              Cancel editing
            </Link>
          )}
        </div>
        <LessonForm key={editing?.id ?? "new"} lesson={editing} modules={modules} />
      </section>

      <section className="glass flex flex-col gap-2 p-4">
        <h2 className="px-2 pt-1 text-[15px] font-semibold">All lessons ({lessons.length})</h2>
        {lessons.length === 0 && <p className="px-2 pb-2 text-sm text-faint">No lessons yet.</p>}
        <ol className="flex flex-col">
          {lessons.map((l, i) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 border-t border-line px-2 py-2.5 first:border-t-0">
              <span className="w-6 text-xs text-faint">{i + 1}</span>
              <span className="flex min-w-[200px] flex-1 flex-col">
                <span className="text-sm font-medium">
                  {l.title}
                  {!l.published && <span className="ml-2 rounded-full bg-white/8 px-2 py-0.5 text-[11px] text-muted">Draft</span>}
                  {l.isFreePreview && <span className="ml-2 rounded-full bg-brand/14 px-2 py-0.5 text-[11px] text-brand-soft">Free</span>}
                  {!l.videoUrl && <span className="ml-2 rounded-full bg-warn/10 px-2 py-0.5 text-[11px] text-warn">No video</span>}
                </span>
                <span className="text-xs text-faint">{l.module}</span>
              </span>
              <form action={moveLesson}>
                <input type="hidden" name="id" value={l.id} />
                <input type="hidden" name="dir" value="up" />
                <button className="rounded-lg p-2.5 text-muted hover:bg-white/6 disabled:opacity-30" disabled={i === 0} aria-label={`Move ${l.title} up`}>
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
              </form>
              <form action={moveLesson}>
                <input type="hidden" name="id" value={l.id} />
                <input type="hidden" name="dir" value="down" />
                <button className="rounded-lg p-2.5 text-muted hover:bg-white/6 disabled:opacity-30" disabled={i === lessons.length - 1} aria-label={`Move ${l.title} down`}>
                  <ArrowDown size={16} aria-hidden="true" />
                </button>
              </form>
              <Link href={`/admin/lessons?edit=${l.id}`} className="btn min-h-[36px] text-[13px]">
                Edit
              </Link>
              <form action={deleteLesson}>
                <input type="hidden" name="id" value={l.id} />
                <button className="rounded-lg p-2.5 text-danger hover:bg-danger/10" aria-label={`Delete ${l.title}`}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </form>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
