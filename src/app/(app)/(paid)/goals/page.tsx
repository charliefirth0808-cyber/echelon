import { Target, Trophy } from "lucide-react";
import { PageHeader } from "@/components/page";
import { userStores } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { currentGoals, fmtGoal, goalHistory, METRICS, monthLabel, monthKey, monthToDate, streak } from "@/lib/insights/goals";
import { getSettings } from "@/lib/notify";
import { saveGoal, setGoalsPublic } from "./actions";

export const metadata = { title: "Goals & Wins" };

export default async function GoalsPage() {
  const user = await requireUser();
  const stores = await userStores(user.id);
  const real = stores.filter((s) => !s.isDemo);
  const scope = (real.length ? real : stores).map((s) => s.id);
  const [goals, mtd, history, settings] = await Promise.all([currentGoals(user.id, user.timezone), monthToDate(user.id, scope, user.timezone), goalHistory(user.id), getSettings(user.id)]);
  const month = monthKey(user.timezone);
  const past = history.filter((g) => g.month !== month);
  const months = [...new Set(past.map((g) => g.month))].slice(0, 6);
  const run = streak(history, user.timezone);
  const pace = mtd.day / mtd.daysInMonth;

  return (
    <>
      <PageHeader title="Goals & Wins" subtitle={`Set a target for ${monthLabel(month)}. Hit it and Echelon tells you, and can share the win in the Discord.`} />
      {!real.length && stores.length > 0 && <p className="glass px-5 py-3 text-sm text-muted">Showing sample data. Wins are only announced from real connected stores.</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        {METRICS.map((m) => {
          const g = goals.find((x) => x.metric === m.id);
          const v = mtd.values[m.id];
          const progress = g ? Math.max(0, Math.min(1, v / g.target)) : 0;
          const projected = pace > 0 ? v / pace : v;
          const onPace = g ? projected >= g.target : false;
          const hit = g ? Boolean(g.achievedAt) || v >= g.target : false;
          return (
            <section key={m.id} className={`glass flex flex-col gap-4 p-5 ${hit ? "border-brand-bright/50" : ""}`}>
              <div>
                <h2 className="font-display text-lg font-semibold">{m.label}</h2>
                <p className="text-xs text-muted">{m.hint}</p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <span className="font-display text-3xl font-semibold">{fmtGoal(m.id, v)}</span>
                {g && <span className="text-sm text-muted">of {fmtGoal(m.id, g.target)}</span>}
              </div>
              {g ? (
                <>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/8" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${m.label} progress`}>
                    <div className={`h-full rounded-full ${hit ? "bg-brand-bright" : onPace ? "bg-brand" : "bg-warn"}`} style={{ width: `${progress * 100}%` }} />
                  </div>
                  <p className="text-sm">
                    {hit ? (
                      <span className="font-semibold text-brand-soft">🎯 Goal hit! Nice work.</span>
                    ) : onPace ? (
                      <span className="text-brand-soft">On pace for {fmtGoal(m.id, Math.round(projected))} by month end.</span>
                    ) : (
                      <span className="text-warn">Behind pace: heading for {fmtGoal(m.id, Math.round(projected))}. You need {fmtGoal(m.id, Math.max(0, Math.round((g.target - v) / Math.max(1, mtd.daysInMonth - mtd.day + 1))))} a day from here.</span>
                    )}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted">No goal set for this month.</p>
              )}
              <form action={saveGoal} className="mt-auto flex items-end gap-2">
                <input type="hidden" name="metric" value={m.id} />
                <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
                  {m.money ? "Target ($)" : "Target (orders)"}
                  <input name="target" inputMode="decimal" defaultValue={g ? (m.money ? (g.target / 100).toFixed(0) : String(g.target)) : ""} placeholder={m.money ? "e.g. 1000" : "e.g. 50"} className="input min-h-10" />
                </label>
                <button className="btn min-h-10">{g ? "Update" : "Set goal"}</button>
              </form>
            </section>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Trophy size={18} className="text-warn" aria-hidden="true" /> Your record
          </h2>
          <p className="text-sm">
            <span className="font-display text-2xl font-semibold">{run}</span> month{run === 1 ? "" : "s"} in a row with a goal hit
          </p>
          {months.length === 0 ? (
            <p className="text-sm text-muted">Past months show up here once you&apos;ve set goals.</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {months.map((mk) => {
                const gs = past.filter((g) => g.month === mk);
                return (
                  <li key={mk} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/6 py-1.5 last:border-0">
                    <span>{monthLabel(mk)}</span>
                    <span className="flex flex-wrap gap-1.5">
                      {gs.map((g) => (
                        <span key={g.id} className={`badge ${g.achievedAt ? "bg-brand/14 text-brand-soft" : "bg-white/8 text-muted"}`}>
                          {g.achievedAt ? "✓" : "✕"} {METRICS.find((x) => x.id === g.metric)?.label} {fmtGoal(g.metric, g.target)}
                        </span>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Target size={18} className="text-brand-bright" aria-hidden="true" /> Share wins in the Discord
          </h2>
          <p className="text-sm text-muted">
            When you hit a goal, Echelon DMs you. Turn this on to also post it in #wins-and-milestones. The post shows the goal you hit, never your full numbers.
          </p>
          {!user.discordId && <p className="text-sm text-warn">Link your Discord account in Settings to get goal messages.</p>}
          <form action={setGoalsPublic} className="flex items-center gap-3">
            <input type="hidden" name="on" value={settings.goalsPublic ? "false" : "true"} />
            <span className={`badge ${settings.goalsPublic ? "bg-brand/14 text-brand-soft" : "bg-white/8 text-muted"}`}>{settings.goalsPublic ? "On" : "Off"}</span>
            <button className="btn min-h-10">{settings.goalsPublic ? "Stop sharing wins" : "Share my wins"}</button>
          </form>
        </section>
      </div>
    </>
  );
}
