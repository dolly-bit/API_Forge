import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { ArrowRight, Plus, Server } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Empty, MethodPill, StatusPill } from "../ui";
import { api, type Upstream } from "@/lib/api";
import { q } from "@/lib/api/queries";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];

export function RoutingPanel({ appId }: { appId: string }) {
  const qc = useQueryClient();
  const ups = useQuery(q.upstreams(appId));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("https://");
  const create = useMutation({
    mutationFn: () => api.createUpstream(appId, { name, baseUrl }),
    onSuccess: () => { toast.success("Upstream added"); setOpen(false); setName(""); setBaseUrl("https://"); void qc.invalidateQueries({ queryKey: ["apps", appId, "upstreams"] }); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Upstreams must use HTTPS and be on the server’s allowed-hosts list.</p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="size-4" /> Add upstream</Button></DialogTrigger>
          <DialogContent>
            <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-4">
              <DialogHeader><DialogTitle>Add upstream</DialogTitle></DialogHeader>
              <div className="space-y-2"><Label htmlFor="up-name">Name</Label><Input id="up-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Orders service" /></div>
              <div className="space-y-2"><Label htmlFor="up-url">Base URL</Label><Input id="up-url" required maxLength={500} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="font-mono" /></div>
              <DialogFooter><Button type="submit" disabled={create.isPending}>Add upstream</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {ups.data?.length === 0 && <Empty title="No upstreams" text="Add the service the gateway should forward to." />}
      {ups.data?.map((u) => <UpstreamCard key={u.id} appId={appId} up={u} />)}
    </div>
  );
}

function UpstreamCard({ appId, up }: { appId: string; up: Upstream }) {
  const qc = useQueryClient();
  const routes = useQuery(q.routes(appId, up.id));
  const [routeKey, setRouteKey] = useState("");
  const [method, setMethod] = useState("GET");
  const [prefix, setPrefix] = useState("");
  const inval = () => qc.invalidateQueries({ queryKey: ["apps", appId, "upstreams"] });
  const toggleUp = useMutation({ mutationFn: (on: boolean) => api.setUpstreamStatus(appId, up.id, on ? "ACTIVE" : "DISABLED"), onSuccess: inval, onError: (e) => toast.error(e.message) });
  const toggleRoute = useMutation({ mutationFn: (v: { id: string; on: boolean }) => api.setRouteStatus(appId, up.id, v.id, v.on ? "ACTIVE" : "DISABLED"), onSuccess: inval, onError: (e) => toast.error(e.message) });
  const addRoute = useMutation({
    mutationFn: () => api.createRoute(appId, up.id, { routeKey, httpMethod: method, ...(prefix ? { upstreamPathPrefix: prefix } : {}) }),
    onSuccess: () => { toast.success(`Route /gateway/${routeKey} live`); setRouteKey(""); setPrefix(""); void inval(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-border bg-card">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b border-border p-4">
        <div className="grid size-9 place-items-center rounded-lg bg-info/15 text-info"><Server className="size-4" /></div>
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="truncate font-medium">{up.name}</span><StatusPill status={up.status} /></div>
          <div className="truncate font-mono text-xs text-muted-foreground">{up.baseUrl}</div>
        </div>
        <Switch aria-label={`Enable ${up.name}`} checked={up.status === "ACTIVE"} onCheckedChange={(v) => toggleUp.mutate(v)} />
      </div>
      <div className="space-y-2 p-4">
        {routes.data?.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-background/60 px-3 py-2 sm:flex">
            <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-xs">
              <MethodPill method={r.httpMethod} />
              <span className="truncate">/gateway/{r.routeKey}</span>
              <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate text-muted-foreground">{up.baseUrl}{r.upstreamPathPrefix ?? ""}</span>
            </div>
            <Switch aria-label={`Enable route ${r.routeKey}`} checked={r.status === "ACTIVE"} onCheckedChange={(on) => toggleRoute.mutate({ id: r.id, on })} />
          </div>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); addRoute.mutate(); }} className="grid gap-2 pt-2 sm:grid-cols-[110px_1fr_1fr_auto]">
          <Select value={method} onValueChange={setMethod}>
            <SelectTrigger aria-label="HTTP method"><SelectValue /></SelectTrigger>
            <SelectContent>{METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
          </Select>
          <Input aria-label="Route key" required value={routeKey} onChange={(e) => setRouteKey(e.target.value)} placeholder="route-key" className="font-mono" />
          <Input aria-label="Upstream path prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="/v1/path (optional)" className="font-mono" />
          <Button type="submit" variant="secondary" disabled={addRoute.isPending}><Plus className="size-4" /> Route</Button>
        </form>
      </div>
    </motion.div>
  );
}
