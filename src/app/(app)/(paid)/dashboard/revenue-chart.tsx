"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pill } from "./filters";

type Point = {
  label: string;
  revenue: number;
  orders: number;
  profit: number;
  prevRevenue: number;
  prevOrders: number;
  prevProfit: number;
};

const METRICS = {
  revenue: { label: "Revenue", prev: "prevRevenue", money: true },
  orders: { label: "Orders", prev: "prevOrders", money: false },
  profit: { label: "Est. profit", prev: "prevProfit", money: true },
} as const;
type Metric = keyof typeof METRICS;

const fmt = (v: number, money: boolean, compact = false) =>
  money
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(v / 100)
    : new Intl.NumberFormat("en-US", { notation: compact ? "compact" : "standard" }).format(v);

export function RevenueChart({ points }: { points: Point[] }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const m = METRICS[metric];
  const cur = points.reduce((a, p) => a + p[metric], 0);
  const prev = points.reduce((a, p) => a + p[m.prev], 0);
  const change = prev ? ((cur - prev) / Math.abs(prev)) * 100 : null;

  return (
    <section className="glass flex min-w-0 flex-col gap-4 p-5" aria-label="Performance over time">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{m.label}</span>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-display text-[28px] font-semibold">{fmt(cur, m.money)}</span>
            {change !== null && (
              <span className={`text-[13px] font-semibold ${change >= 0 ? "text-brand-bright" : "text-danger"}`}>
                {change >= 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}%
              </span>
            )}
            <span className="text-xs text-faint">vs {fmt(prev, m.money)} previous period</span>
          </div>
        </div>
        <div className="flex gap-1.5">
          {(Object.keys(METRICS) as Metric[]).map((k) => (
            <Pill key={k} active={metric === k} onClick={() => setMetric(k)}>
              {METRICS[k].label}
            </Pill>
          ))}
        </div>
      </div>
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="fillCur" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#10B981" stopOpacity={0.28} />
                <stop offset="1" stopColor="#10B981" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "#8A919B", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={{ fill: "#8A919B", fontSize: 11 }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => fmt(v, m.money, true)} />
            <Tooltip
              cursor={{ stroke: "rgba(255,255,255,0.15)" }}
              contentStyle={{ background: "#111316", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }}
              labelStyle={{ color: "#F4F5F6", fontWeight: 600 }}
              formatter={(v, name) => [fmt(Number(v ?? 0), m.money), name === metric ? "This period" : "Previous period"]}
            />
            <Line type="monotone" dataKey={m.prev} stroke="#6B7280" strokeWidth={1.5} strokeDasharray="5 5" dot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey={metric} stroke="#34D399" strokeWidth={2.25} fill="url(#fillCur)" dot={false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="flex gap-5 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-brand-bright" aria-hidden="true" /> This period
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 border-t-2 border-dashed border-[#6B7280]" aria-hidden="true" /> Previous period
        </span>
      </div>
    </section>
  );
}
