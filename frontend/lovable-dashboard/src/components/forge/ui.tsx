import type { ReactNode } from "react";
import { motion } from "motion/react";

export const fmt = (n: number) => n.toLocaleString();
export const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export function StatCard({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between text-sm text-muted-foreground">{label}<span className="text-primary">{icon}</span></div>
      <div className="mt-2 font-mono text-3xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </motion.div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const ok = status === "ACTIVE" || status === "COMPLETED";
  const cls = ok ? "bg-success/15 text-success" : status === "PENDING" ? "bg-info/15 text-info" : "bg-destructive/15 text-destructive";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] ${cls}`}><span className="size-1.5 rounded-full bg-current" />{status}</span>;
}

export function MethodPill({ method }: { method: string }) {
  const cls = method === "GET" ? "text-success" : method === "DELETE" ? "text-destructive" : method === "POST" ? "text-primary" : "text-info";
  return <span className={`rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold ${cls}`}>{method}</span>;
}

export function UsageBar({ consumed, limit }: { consumed: number; limit: number }) {
  const pct = limit ? Math.min(100, (consumed / limit) * 100) : 0;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <motion.div className={`h-full ${pct > 90 ? "bg-destructive" : "bg-forge"}`} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-10 text-center">
      <div className="font-medium">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
