import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { motion } from "motion/react";
import { StatCard, fmt } from "../ui";
import { q } from "@/lib/api/queries";

export function UsagePanel({ appId }: { appId: string }) {
  const usage = useQuery(q.usage(appId));
  const events = useQuery(q.events(appId, 0, 100));
  const u = usage.data;
  const pct = u && u.limit ? Math.min(100, (u.consumed / u.limit) * 100) : 0;

  const series = useMemo(() => {
    const by = new Map<string, { day: string; ok: number; err: number }>();
    for (const e of events.data?.content ?? []) {
      const day = e.requestedAt.slice(5, 10);
      const row = by.get(day) ?? { day, ok: 0, err: 0 };
      if ((e.responseStatus ?? 0) < 400) row.ok++; else row.err++;
      by.set(day, row);
    }
    return [...by.values()].reverse();
  }, [events.data]);
  const evs = events.data?.content ?? [];
  const errRate = evs.length ? (evs.filter((e) => (e.responseStatus ?? 0) >= 400).length / evs.length) * 100 : 0;
  const avgMs = evs.length ? evs.reduce((n, e) => n + (e.durationMs ?? 0), 0) / evs.length : 0;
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
          <StatCard label="Error rate" value={`${errRate.toFixed(1)}%`} hint="last 100 requests" />
          <StatCard label="Avg latency" value={`${Math.round(avgMs)}ms`} hint="last 100 requests" />
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 text-sm font-medium">Recent traffic <span className="text-muted-foreground">(last 100 requests)</span></div>
        <div className="h-64">
          <ResponsiveContainer>
            <AreaChart data={series}>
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
