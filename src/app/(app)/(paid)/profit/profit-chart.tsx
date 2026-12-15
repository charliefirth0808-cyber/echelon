"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type P = { label: string; gross: number; net: number };
const fmt = (v: number, compact = false) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(v / 100);

export function ProfitChart({ points }: { points: P[] }) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "#8a919b", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis tick={{ fill: "#8a919b", fontSize: 12 }} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => fmt(v, true)} />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{ background: "#0f1114", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, fontSize: 13 }}
            formatter={(v, n) => [fmt(Number(v ?? 0)), String(n)]}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "#8a919b" }} />
          <Bar dataKey="gross" name="Gross profit" fill="#10b981" fillOpacity={0.35} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="net" name="Net profit (after expenses)" fill="#34d399" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
