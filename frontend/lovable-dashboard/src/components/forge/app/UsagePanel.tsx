import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { motion } from "motion/react";
import type { UsageEvent } from "@/lib/api";
import { StatCard, fmt } from "../ui";
import { q } from "@/lib/api/queries";

export interface UsageMetrics {
  series: { day: string; ok: number; err: number }[];
  errorRate: number;
  averageLatencyMs: number;
  completedCount: number;
}

/** Calculate traffic metrics from finalized gateway events only. */
export function deriveUsageMetrics(events: UsageEvent[]): UsageMetrics {
  const by = new Map<string, { day: string; ok: number; err: number }>();
  const completed = events.filter((event) => event.responseStatus !== null);
  const measured = completed.filter((event) => event.durationMs !== null);

  for (const event of completed) {
    const day = event.requestedAt.slice(5, 10);
    const row = by.get(day) ?? { day, ok: 0, err: 0 };
    if (event.responseStatus! < 400) row.ok++;
    else row.err++;
    by.set(day, row);
  }

  return {
    series: [...by.values()].reverse(),
    errorRate: completed.length
      ? (completed.filter((event) => event.responseStatus! >= 400).length / completed.length) * 100
      : 0,
    averageLatencyMs: measured.length
      ? measured.reduce((total, event) => total + event.durationMs!, 0) / measured.length
      : 0,
    completedCount: completed.length,
  };
}

export function UsagePanel({ appId }: { appId: string }) {
  const usage = useQuery(q.usage(appId));
  const events = useQuery(q.events(appId, 0, 100));
  const u = usage.data;
  const pct = u && u.limit ? Math.min(100, (u.consumed / u.limit) * 100) : 0;
  const metrics = useMemo(
    () => deriveUsageMetrics(events.data?.content ?? []),
    [events.data],
  );
  const R = 54, C = 2 * Math.PI * R;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card p-6">
          <svg viewBox="0 0 128 128" className="size-40 -rotate-90">
            <circle cx="64" cy="64" r={R} stroke="var(--muted)" strokeWidth="12" fill="none" />
            <motion.circle cx="64" cy="64" r={R} stroke="var(--primary)" strokeWidth="12" fill="none" strokeLinecap="round"
              strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C - (pct / 100) * C }} transition={{ duration: 1 }} />
          </svg>
          <div className="-mt-[104px] mb-16 text-center"><div className="font-mono text-2xl">{pct.toFixed(1)}%</div><div className="text-xs text-muted-foreground">of monthly quota</div></div>
          <div className="text-sm text-muted-foreground">Resets on <span className="font-mono text-foreground">{u?.resetsOn ?? "…"}</span></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Consumed" value={u ? fmt(u.consumed) : "…"} hint={`since ${u?.periodStart ?? "…"}`} />
          <StatCard label="Remaining" value={u ? fmt(u.remaining) : "…"} hint={`of ${u ? fmt(u.limit) : "…"}`} />
          <StatCard label="Error rate" value={`${metrics.errorRate.toFixed(1)}%`} hint={`${metrics.completedCount} completed requests in last 100 events`} />
          <StatCard label="Avg latency" value={`${Math.round(metrics.averageLatencyMs)}ms`} hint="completed requests with latency data" />
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 text-sm font-medium">Recent traffic <span className="text-muted-foreground">(last 100 events; pending events excluded)</span></div>
        <div className="h-64">
          <ResponsiveContainer>
            <AreaChart data={metrics.series}>
              <defs>
                <linearGradient id="gOk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.5} /><stop offset="1" stopColor="var(--chart-1)" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="day" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis stroke="var(--muted-foreground)" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
              <Area type="monotone" dataKey="ok" name="Success" stroke="var(--chart-1)" fill="url(#gOk)" strokeWidth={2} />
              <Area type="monotone" dataKey="err" name="Errors" stroke="var(--chart-5)" fill="transparent" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
