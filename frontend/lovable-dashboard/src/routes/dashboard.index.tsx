import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Activity, ArrowUpRight, Boxes, Gauge, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, StatCard, UsageBar, fmt } from "@/components/forge/ui";
import { api, useSession } from "@/lib/api";
import { q } from "@/lib/api/queries";

export const Route = createFileRoute("/dashboard/")({ component: Overview });

function Overview() {
  const s = useSession();
  const apps = useQuery(q.apps());
  const usages = useQueries({ queries: (apps.data ?? []).map((a) => q.usage(a.id)) });
  const total = usages.reduce((n, u) => n + (u.data?.consumed ?? 0), 0);
  const cap = usages.reduce((n, u) => n + (u.data?.limit ?? 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-primary">// overview</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Hey {s.user?.displayName?.split(" ")[0]} 👋</h1>
          <p className="text-muted-foreground">Here’s what your gateway handled this month.</p>
        </div>
        <CreateAppDialog />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Applications" value={apps.data?.length ?? "–"} icon={<Boxes className="size-4" />} />
        <StatCard label="Requests this month" value={fmt(total)} hint="across all applications" icon={<Activity className="size-4" />} />
        <StatCard label="Quota used" value={cap ? `${((total / cap) * 100).toFixed(1)}%` : "–"} hint={`${fmt(cap)} total capacity`} icon={<Gauge className="size-4" />} />
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Applications</h2>
        {apps.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>
        ) : apps.error ? (
          <Empty title="Couldn’t load applications" text={apps.error.message} />
        ) : apps.data?.length === 0 ? (
          <Empty title="No applications yet" text="Create one to mint keys and add routes." action={<CreateAppDialog />} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {apps.data?.map((a, i) => {
              const u = usages[i]?.data;
              return (
                <motion.div key={a.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -3 }}>
                  <Link to="/dashboard/apps/$appId" params={{ appId: a.id }} className="group block rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{a.name}</div>
                        <div className="truncate text-sm text-muted-foreground">{a.description || "No description"}</div>
                      </div>
                      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                    <div className="mt-5 flex justify-between font-mono text-xs text-muted-foreground">
                      <span>{u ? fmt(u.consumed) : "…"} requests</span><span>{u ? fmt(u.limit) : "…"} limit</span>
                    </div>
                    <div className="mt-2"><UsageBar consumed={u?.consumed ?? 0} limit={u?.limit ?? 1} /></div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function CreateAppDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const m = useMutation({
    mutationFn: () => api.createApplication({ name, ...(description ? { description } : {}) }),
    onSuccess: (a) => { toast.success(`${a.name} created on the Free plan`); void qc.invalidateQueries({ queryKey: ["apps"] }); setOpen(false); setName(""); setDescription(""); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button className="bg-forge text-primary-foreground hover:opacity-90"><Plus className="size-4" /> New application</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New application</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="app-name">Name</Label><Input id="app-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Payments API" /></div>
          <div className="space-y-2"><Label htmlFor="app-desc">Description</Label><Textarea id="app-desc" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does it do?" /></div>
          <DialogFooter><Button type="submit" disabled={m.isPending}>Create application</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
