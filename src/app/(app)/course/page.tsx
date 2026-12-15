import Link from "next/link";
import { CheckCircle2, GraduationCap, Lock, PlayCircle, Settings2 } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";
import { byModule, completedIds, listLessons, safeMediaUrl } from "@/lib/course";
import { isAdminEmail } from "@/lib/env";

export const metadata = { title: "Course" };

export default async function CoursePage() {
  const user = await requireUser();
  const [access, lessons, done] = await Promise.all([hasEntitlement(user, "course"), listLessons(), completedIds(user.id)]);
  const admin = isAdminEmail(user.email);
  const modules = byModule(lessons);
  const total = lessons.length;
  const completed = lessons.filter((l) => done.has(l.id)).length;
  const next = lessons.find((l) => !done.has(l.id) && (access || l.isFreePreview));

  return (
    <>
      <PageHeader
        title="Echelon Course"
        subtitle={access ? `${completed} of ${total} lessons complete` : "Watch the free lessons, or join to unlock everything."}
        actions={
          <div className="flex flex-wrap gap-2">
            {admin && (
              <Link href="/admin/lessons" className="btn">
                <Settings2 size={16} aria-hidden="true" /> Manage lessons
              </Link>
            )}
            {next && (
              <Link href={`/course/${next.id}`} className="btn btn-primary">
                <PlayCircle size={16} aria-hidden="true" /> {completed ? "Continue" : "Start"}
              </Link>
            )}
          </div>
        }
      />

      {access && total > 0 && (
        <div className="h-2 rounded-full bg-white/6" role="progressbar" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={total} aria-label="Course progress">
          <div className="h-2 rounded-full bg-brand" style={{ width: `${(completed / total) * 100}%` }} />
        </div>
      )}

      {!access && (
        <section className="glass flex flex-wrap items-center gap-4 border-brand/25 p-5">
          <p className="min-w-[240px] flex-1 text-sm text-muted">
            The full course is included in <b className="text-fg">Echelon Course ($20/mo)</b> and <b className="text-fg">All-Access ($25/mo)</b>.
          </p>
          <Link href="/subscription" className="btn btn-primary">
            See plans
          </Link>
        </section>
      )}

      {total === 0 ? (
        <EmptyState icon={GraduationCap} title="Lessons are on the way" body="The first lessons are being recorded. They'll appear here as soon as they're published." />
      ) : (
        modules.map((m) => (
          <section key={m.module} className="glass flex flex-col p-2">
            <h2 className="px-4 pb-2 pt-3 text-[15px] font-semibold">{m.module}</h2>
            <ol className="flex flex-col">
              {m.items.map((l) => {
                const open = access || l.isFreePreview;
                const thumb = safeMediaUrl(l.posterUrl);
                return (
                  <li key={l.id}>
                    <Link
                      href={`/course/${l.id}`}
                      className="flex items-center gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/5"
                    >
                      <span className="relative aspect-video w-[132px] shrink-0 overflow-hidden rounded-lg border border-line bg-gradient-to-br from-brand/25 to-black sm:w-[176px]">
                        {thumb && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb} alt="" loading="lazy" className={`h-full w-full object-cover ${open ? "" : "opacity-50"}`} />
                        )}
                        <span className="absolute inset-0 grid place-items-center">
                          {done.has(l.id) ? (
                            <CheckCircle2 size={26} className="rounded-full bg-black/60 text-brand-bright" aria-label="Completed" />
                          ) : open ? (
                            <PlayCircle size={28} className="rounded-full bg-black/50 text-white" aria-hidden="true" />
                          ) : (
                            <Lock size={20} className="text-white/80" aria-label="Locked" />
                          )}
                        </span>
                        {l.durationMin && <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 text-[11px] font-semibold text-white">{l.durationMin} min</span>}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={`text-sm font-medium ${open ? "" : "text-muted"}`}>{l.title}</span>
                        {l.description && <span className="line-clamp-2 text-xs text-faint">{l.description}</span>}
                      </span>
                      {l.isFreePreview && !access && <span className="rounded-full bg-brand/14 px-2 py-0.5 text-[11px] font-semibold text-brand-soft">Free</span>}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </>
  );
}
