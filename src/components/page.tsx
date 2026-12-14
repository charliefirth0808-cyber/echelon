import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-[28px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </div>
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
