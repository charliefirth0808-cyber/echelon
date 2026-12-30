import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { PAGE_TABS } from "./nav-config";

/** `tab` is this page's own address when it is one tab of a combined page (see PAGE_TABS). */
export function PageHeader({ title, subtitle, actions, tab }: { title: string; subtitle?: string; actions?: React.ReactNode; tab?: string }) {
  const tabs = tab ? Object.values(PAGE_TABS).find((set) => set.some((t) => t.href === tab)) : undefined;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-[28px] font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {tabs && (
        <nav aria-label={`${title} views`} className="flex flex-wrap gap-1 border-b border-line">
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={t.href === tab ? "page" : undefined}
              className={`-mb-px min-h-10 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors ${t.href === tab ? "border-brand-bright text-brand-soft" : "border-transparent text-muted hover:text-fg"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="glass flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/12 text-brand-soft">
        <Icon size={22} aria-hidden="true" />
      </span>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <p className="max-w-[460px] text-sm leading-relaxed text-muted">{body}</p>
      {action && (
        <Link href={action.href} className="btn btn-primary mt-2">
          {action.label}
        </Link>
      )}
    </div>
  );
}

// For sections built in later phases: says so plainly instead of showing fake data.
export function ComingInPhase({ phase, icon, title, body }: { phase: number; icon: LucideIcon; title: string; body: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="relative">
        <span className="absolute right-4 top-4 rounded-full border border-warn/25 bg-warn/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-warn">
          PHASE {phase}
        </span>
        <EmptyState
          icon={icon}
          title={`${title} arrives in Phase ${phase}`}
          body={body}
          action={{ href: "/stores", label: "View connected stores" }}
        />
      </div>
    </>
  );
}
