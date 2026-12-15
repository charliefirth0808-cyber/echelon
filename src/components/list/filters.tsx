import Link from "next/link";
import { platformById } from "@/integrations/registry";

type Opt = { value: string; label: string };

/** A plain GET form: works without JavaScript and keeps filters in the URL. */
export function ListFilters({
  action,
  q,
  qPlaceholder,
  store,
  stores,
  selects = [],
  hidden = {},
}: {
  action: string;
  q?: string;
  qPlaceholder?: string;
  store?: string;
  stores: { id: string; name: string; platform: string }[];
  selects?: { name: string; label: string; value: string; options: Opt[] }[];
  hidden?: Record<string, string | undefined>;
}) {
  const platforms = [...new Set(stores.map((s) => s.platform))];
  return (
    <form action={action} method="get" className="glass flex flex-wrap items-end gap-3 p-3.5" role="search">
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      {qPlaceholder !== undefined && (
        <label className="flex min-w-[220px] flex-[2_1_220px] flex-col gap-1 text-xs text-muted">
          Search
          <input name="q" defaultValue={q} placeholder={qPlaceholder} className="input min-h-10" />
        </label>
      )}
      <label className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1 text-xs text-muted">
        Store
        <select name="store" defaultValue={store ?? "all"} className="input min-h-10">
          <option value="all">All stores</option>
          {platforms.length > 1 &&
            platforms.map((p) => (
              <option key={p} value={`platform:${p}`}>
                All {platformById(p)?.name ?? p}
              </option>
            ))}
          {stores.map((s) => (
            <option key={s.id} value={`store:${s.id}`}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {selects.map((s) => (
        <label key={s.name} className="flex min-w-[140px] flex-[1_1_140px] flex-col gap-1 text-xs text-muted">
          {s.label}
          <select name={s.name} defaultValue={s.value} className="input min-h-10">
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-primary min-h-10">Apply</button>
        <Link href={action} className="btn min-h-10">
          Reset
        </Link>
      </div>
    </form>
  );
}

export function Pager({ page, total, pageSize, base, params }: { page: number; total: number; pageSize: number; base: string; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries({ ...params, page: String(p) }).filter((e): e is [string, string] => Boolean(e[1])));
    return `${base}?${sp.toString()}`;
  };
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm text-muted">
      <span>
        Page {page} of {pages}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className="btn min-h-9" href={href(page - 1)}>
            Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link className="btn min-h-9" href={href(page + 1)}>
            Next
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

export const RANGE_OPTIONS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "all", label: "All time" },
];
