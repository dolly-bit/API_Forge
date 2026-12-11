import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Empty, StatusPill, ago } from "../ui";
import { api, type CreatedApiKey } from "@/lib/api";
import { q } from "@/lib/api/queries";

export function KeysPanel({ appId }: { appId: string }) {
  const qc = useQueryClient();
  const keys = useQuery(q.keys(appId));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [expires, setExpires] = useState("");
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);

  const create = useMutation({
    mutationFn: () => api.createKey(appId, { name, ...(expires ? { expiresAt: new Date(expires).toISOString() } : {}) }),
    onSuccess: (k) => { setCreated(k); setName(""); setExpires(""); void qc.invalidateQueries({ queryKey: ["apps", appId, "keys"] }); },
    onError: (e) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeKey(appId, id),
    onSuccess: () => { toast.success("Key revoked"); void qc.invalidateQueries({ queryKey: ["apps", appId, "keys"] }); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Keys are shown once on creation. Only a hash is stored.</p>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setCreated(null); setCopied(false); } }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="size-4" /> New key</Button></DialogTrigger>
          <DialogContent>
            {created ? (
              <>
                <DialogHeader><DialogTitle>Copy your key now</DialogTitle><DialogDescription>You won’t be able to see it again.</DialogDescription></DialogHeader>
                <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-2 rounded-xl border border-primary/50 bg-primary/10 p-3">
                  <code className="min-w-0 flex-1 break-all font-mono text-sm">{created.apiKey}</code>
                  <Button size="icon" variant="ghost" aria-label="Copy key" onClick={() => { void navigator.clipboard.writeText(created.apiKey); setCopied(true); }}>
                    {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                  </Button>
                </motion.div>
                <DialogFooter><Button onClick={() => setOpen(false)}>Done</Button></DialogFooter>
              </>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-4">
                <DialogHeader><DialogTitle>New API key</DialogTitle></DialogHeader>
                <div className="space-y-2"><Label htmlFor="key-name">Name</Label><Input id="key-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Production server" /></div>
                <div className="space-y-2"><Label htmlFor="key-exp">Expires (optional)</Label><Input id="key-exp" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></div>
                <DialogFooter><Button type="submit" disabled={create.isPending}>Create key</Button></DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {keys.data?.length === 0 && <Empty title="No keys yet" text="Create a key so clients can call your gateway." />}
      <div className="space-y-2">
        <AnimatePresence>
          {keys.data?.map((k) => (
            <motion.div key={k.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-xl border border-border bg-card p-4">
              <div className="grid size-9 place-items-center rounded-lg bg-primary/15 text-primary"><KeyRound className="size-4" /></div>
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="truncate font-medium">{k.name}</span><StatusPill status={k.status} /></div>
                <div className="truncate font-mono text-xs text-muted-foreground">{k.keyPrefix}•••• · used {ago(k.lastUsedAt)} · {k.expiresAt ? `expires ${new Date(k.expiresAt).toLocaleDateString()}` : "no expiry"}</div>
              </div>
              {k.status === "ACTIVE" ? (
                <AlertDialog>
                  <AlertDialogTrigger asChild><Button size="icon" variant="ghost" aria-label={`Revoke ${k.name}`}><Trash2 className="size-4 text-destructive" /></Button></AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Revoke “{k.name}”?</AlertDialogTitle><AlertDialogDescription>Any client using this key will be rejected immediately.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => revoke.mutate(k.id)}>Revoke</AlertDialogAction></AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : <span />}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
