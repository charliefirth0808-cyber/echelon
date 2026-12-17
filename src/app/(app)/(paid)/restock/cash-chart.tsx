"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type P = { label: string; cash: number; events: string[] };
const fmt = (v: number, compact = false) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(v / 100);

export function CashChart({ points }: { points: P[] }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#34d399" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "#8a919b", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tick={{ fill: "#8a919b", fontSize: 12 }} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => fmt(v, true)} />
          <ReferenceLine y={0} stroke="rgba(239,68,68,0.6)" strokeDasharray="4 4" />
          <Tooltip
            contentStyle={{ background: "#0f1114", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, fontSize: 13 }}
            formatter={(v) => [fmt(Number(v ?? 0)), "Cash"]}
            labelFormatter={(l, p) => {
              const ev = (p?.[0]?.payload as P | undefined)?.events ?? [];
              return ev.length ? `${l} · ${ev.join(", ")}` : String(l);
            }}
          />
          <Area type="monotone" dataKey="cash" stroke="#34d399" strokeWidth={2} fill="url(#cashFill)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
