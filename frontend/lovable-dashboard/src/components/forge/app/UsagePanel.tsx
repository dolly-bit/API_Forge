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

/** Calculate metrics from finalized events; retained for focused regression tests. */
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
    errorRate: completed.length ? (completed.filter((event) => event.responseStatus! >= 400).length / completed.length) * 100 : 0,
    averageLatencyMs: measured.length ? measured.reduce((total, event) => total + event.durationMs!, 0) / measured.length : 0,
    completedCount: completed.length,
  };
}

export function UsagePanel({ appId }: { appId: string }) {
  const usage = useQuery(q.usage(appId));
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [appId]);
  const summary = useQuery(q.analyticsSummary(appId, range.from, range.to));
  const latency = useQuery(q.analyticsLatency(appId, range.from, range.to));
  const routes = useQuery(q.analyticsRoutes(appId, range.from, range.to));
  const timeseries = useQuery(q.analyticsTimeseries(appId, range.from, range.to, "day"));
  const u = usage.data;
  const pct = u && u.limit ? Math.min(100, (u.consumed / u.limit) * 100) : 0;
  const chartData = (timeseries.data ?? []).map((bucket) => ({
    day: new Date(bucket.bucketStart).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }),
    success: bucket.successfulRequests,
    errors: bucket.failedRequests,
  }));
  const analyticsLoading = summary.isLoading || latency.isLoading || timeseries.isLoading;
  const analyticsError = summary.isError || latency.isError || timeseries.isError || routes.isError;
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
          <StatCard label="Consumed this month" value={u ? fmt(u.consumed) : "…"} hint={`since ${u?.periodStart ?? "…"}`} />
          <StatCard label="Quota remaining" value={u ? fmt(u.remaining) : "…"} hint={`of ${u ? fmt(u.limit) : "…"}`} />
          <StatCard label="30-day requests" value={summary.data ? fmt(summary.data.totalRequests) : analyticsLoading ? "…" : "—"} hint={summary.data ? `${fmt(summary.data.successfulRequests)} successful · ${fmt(summary.data.failedRequests)} failed` : "Backend analytics"} />
          <StatCard label="Error rate" value={summary.data ? `${summary.data.errorRatePercent.toFixed(1)}%` : analyticsLoading ? "…" : "—"} hint="30-day classified requests" />
          <StatCard label="Average latency" value={latency.data?.averageMs != null ? `${Math.round(latency.data.averageMs)} ms` : analyticsLoading ? "…" : "—"} hint={latency.data ? `${fmt(latency.data.sampleCount)} measured requests` : "Recorded upstream duration"} />
          <StatCard label="P95 latency" value={latency.data?.p95Ms != null ? `${Math.round(latency.data.p95Ms)} ms` : analyticsLoading ? "…" : "—"} hint={latency.data ? `P50 ${latency.data.p50Ms == null ? "—" : Math.round(latency.data.p50Ms) + " ms"} · P99 ${latency.data.p99Ms == null ? "—" : Math.round(latency.data.p99Ms) + " ms"}` : "30-day latency distribution"} />
        </div>
      </div>
      {analyticsError && <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Analytics could not be loaded. Check the backend version and API connection, then retry.</div>}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 text-sm font-medium">Daily traffic <span className="text-muted-foreground">(last 30 days · UTC)</span></div>
        <div className="h-64">
          <ResponsiveContainer>
            <AreaChart data={chartData}>
              <defs><linearGradient id="gOk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.5} /><stop offset="1" stopColor="var(--chart-1)" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="day" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis stroke="var(--muted-foreground)" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
              <Area type="monotone" dataKey="success" name="Success" stroke="var(--chart-1)" fill="url(#gOk)" strokeWidth={2} />
              <Area type="monotone" dataKey="errors" name="Errors" stroke="var(--chart-5)" fill="transparent" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {!analyticsLoading && chartData.length === 0 && <p className="text-center text-sm text-muted-foreground">No request events in this period yet.</p>}
      </div>
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-3 text-sm font-medium">Performance by route <span className="text-muted-foreground">(last 30 days)</span></div>
        {routes.isLoading ? <p className="text-sm text-muted-foreground">Loading route analytics…</p> : routes.data?.length ? (
          <div className="space-y-3">{routes.data.map((route) => (
            <div key={route.routeId + route.method} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
              <div><div className="font-mono text-sm">{route.method} /{route.routeKey}</div><div className="text-xs text-muted-foreground">{fmt(route.requestCount)} requests · {fmt(route.successfulRequests)} successful · {fmt(route.failedRequests)} failed</div></div>
              <div className="text-right font-mono text-sm">{route.p95Ms == null ? "—" : `P95 ${Math.round(route.p95Ms)} ms`}<div className="text-xs text-muted-foreground">{route.averageMs == null ? "No latency samples" : `Avg ${Math.round(route.averageMs)} ms`}</div></div>
            </div>
          ))}</div>
        ) : <p className="text-sm text-muted-foreground">No route activity in this period.</p>}
      </div>
    </div>
  );
}
