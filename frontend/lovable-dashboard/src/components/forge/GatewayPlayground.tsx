import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Send, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";

const LIMIT = 8;
const WINDOW_MS = 15_000;
interface Packet { id: number; ok: boolean }
interface Line { id: number; status: number; text: string }

export function GatewayPlayground() {
  const [used, setUsed] = useState(0);
  const [windowStart, setWindowStart] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [packets, setPackets] = useState<Packet[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [quota, setQuota] = useState(9_412);
  const seq = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (now - windowStart >= WINDOW_MS) { setWindowStart(now); setUsed(0); }
  }, [now, windowStart]);

  const remaining = Math.max(0, LIMIT - used);
  const resetIn = Math.max(0, Math.ceil((WINDOW_MS - (now - windowStart)) / 1000));

  function send() {
    const id = ++seq.current;
    const ok = remaining > 0;
    if (ok) { setUsed((u) => u + 1); setQuota((q) => q - 1); }
    setPackets((p) => [...p, { id, ok }]);
    setTimeout(() => setPackets((p) => p.filter((x) => x.id !== id)), 1400);
    setTimeout(() => {
      setLines((l) => [
        { id, status: ok ? 200 : 429, text: ok ? `RateLimit-Remaining: ${remaining - 1}  X-Quota-Remaining: ${quota - 1}` : `Retry-After: ${resetIn}  {"error":"rate_limit_exceeded"}` },
        ...l,
      ].slice(0, 5));
    }, 700);
  }

  return (
    <div className="relative rounded-2xl border border-border bg-card/70 p-5 shadow-glow backdrop-blur-xl">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <span className="size-2 rounded-full bg-success" /> interactive simulation · demo only
        </div>
        <div className="font-mono text-xs text-muted-foreground">window resets in {resetIn}s</div>
      </div>

      {/* Flow lane */}
      <div className="relative grid h-28 grid-cols-3 items-center rounded-xl border border-border bg-background/60 px-4">
        {[{ l: "Client", i: Send }, { l: "Gateway", i: ShieldCheck }, { l: "Upstream", i: Zap }].map(({ l, i: Icon }, idx) => (
          <div key={l} className={`z-10 flex flex-col items-center gap-1 ${idx === 0 ? "justify-self-start" : idx === 2 ? "justify-self-end" : "justify-self-center"}`}>
            <div className={`grid size-11 place-items-center rounded-xl border ${idx === 1 ? "border-primary/60 bg-primary/15 text-primary" : "border-border bg-secondary text-foreground"}`}>
              <Icon className="size-5" />
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{l}</span>
          </div>
        ))}
        <div className="absolute inset-x-12 top-[42%] h-px bg-linear-to-r from-border via-primary/40 to-border" />
        <AnimatePresence>
          {packets.map((p) => (
            <motion.span
              key={p.id}
              className={`absolute top-[42%] size-3 -translate-y-1/2 rounded-full ${p.ok ? "bg-primary shadow-glow" : "bg-destructive"}`}
              initial={{ left: "8%", opacity: 0 }}
              animate={p.ok ? { left: ["8%", "50%", "90%"], opacity: [1, 1, 0] } : { left: ["8%", "48%", "40%"], opacity: [1, 1, 0], scale: [1, 1.6, 0.4] }}
              transition={{ duration: 1.2, ease: "easeInOut" }}
            />
          ))}
        </AnimatePresence>
      </div>

      {/* Meters */}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="text-xs text-muted-foreground">Rate limit (per key + route)</div>
          <div className="mt-1 font-mono text-xl">{remaining}<span className="text-sm text-muted-foreground">/{LIMIT}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <motion.div className="h-full bg-forge" animate={{ width: `${(remaining / LIMIT) * 100}%` }} />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-background/60 p-3">
          <div className="text-xs text-muted-foreground">Monthly quota left</div>
          <div className="mt-1 font-mono text-xl">{quota.toLocaleString()}<span className="text-sm text-muted-foreground">/10,000</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-success" style={{ width: `${quota / 100}%` }} />
          </div>
        </div>
      </div>

      {/* Terminal */}
      <div className="mt-4 rounded-xl border border-border bg-background p-3 font-mono text-xs">
        <div className="text-muted-foreground">
          <span className="text-primary">$</span> curl -H "X-API-Key: af_live_••••" /gateway/forecast/today<span className="caret">▍</span>
        </div>
        <div className="mt-2 min-h-[92px] space-y-1">
          <AnimatePresence initial={false}>
            {lines.map((l) => (
              <motion.div key={l.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="truncate">
                <span className={l.status === 200 ? "text-success" : "text-destructive"}>HTTP {l.status}</span>{" "}
                <span className="text-muted-foreground">{l.text}</span>
              </motion.div>
            ))}
          </AnimatePresence>
          {lines.length === 0 && <div className="text-muted-foreground/60">Simulation only. No request is sent to your API server.</div>}
        </div>
      </div>

      <Button onClick={send} className="mt-4 w-full bg-forge text-primary-foreground hover:opacity-90">
        <Send className="size-4" /> Simulate request
      </Button>
    </div>
  );
}
