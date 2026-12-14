import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft, ArrowRight, CheckCircle2, Lock } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";
import { isCompleted, listLessons, safeMediaUrl } from "@/lib/course";
import { toggleComplete } from "../actions";

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUser();
  const lesson = await db.query.lessons.findFirst({ where: and(eq(schema.lessons.id, id), eq(schema.lessons.published, true)) });
  if (!lesson) notFound();

  const access = (await hasEntitlement(user.id, "course")) || lesson.isFreePreview;
  const all = await listLessons();
  const i = all.findIndex((l) => l.id === lesson.id);
  const prev = all[i - 1];
  const next = all[i + 1];
  const done = await isCompleted(user.id, lesson.id);
  const video = safeMediaUrl(lesson.videoUrl);
  const poster = safeMediaUrl(lesson.posterUrl) ?? undefined;

  return (
    <>
      <Link href="/course" className="flex items-center gap-1.5 self-start text-sm text-muted hover:text-fg">
        <ArrowLeft size={15} aria-hidden="true" /> All lessons
      </Link>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-faint">{lesson.module}</span>
        <h1 className="font-display text-[28px] font-semibold tracking-tight">{lesson.title}</h1>
      </div>

      {!access ? (
        <section className="glass flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Lock size={26} className="text-faint" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold">This lesson is for members</h2>
          <p className="max-w-[420px] text-sm text-muted">Join Echelon Course ($20/mo) or All-Access ($25/mo) to watch every lesson.</p>
          <Link href="/subscription" className="btn btn-primary mt-1">
            See plans
          </Link>
        </section>
      ) : video ? (
        <video key={lesson.id} src={video} poster={poster} controls playsInline preload="metadata" className="aspect-video w-full rounded-2xl border border-line bg-black">
          Your browser can&apos;t play this video.
        </video>
      ) : (
        <p className="glass px-5 py-10 text-center text-sm text-muted">The video for this lesson is coming soon.</p>
      )}

      {lesson.description && <p className="max-w-[70ch] whitespace-pre-line text-[15px] leading-relaxed text-muted">{lesson.description}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {access && (
          <form action={toggleComplete}>
            <input type="hidden" name="lessonId" value={lesson.id} />
            <button className={`btn ${done ? "" : "btn-primary"}`}>
              <CheckCircle2 size={16} aria-hidden="true" /> {done ? "Completed · undo" : "Mark complete"}
            </button>
          </form>
        )}
        <span className="flex-1" />
        {prev && (
          <Link href={`/course/${prev.id}`} className="btn">
            <ArrowLeft size={16} aria-hidden="true" /> Previous
          </Link>
        )}
        {next && (
          <Link href={`/course/${next.id}`} className="btn">
            Next <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>
    </>
  );
}
