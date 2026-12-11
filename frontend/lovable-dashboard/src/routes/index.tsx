import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Activity, ArrowRight, Database, Gauge, KeyRound, Lock, Network, Route as RouteIcon, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/forge/Logo";
import { GatewayPlayground } from "@/components/forge/GatewayPlayground";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "APIForge — Ship your API with keys, routing & rate limits" },
      { name: "description", content: "API keys, safe upstream routing, Redis rate limits and monthly quotas in one gateway." },
      { property: "og:title", content: "APIForge — Ship your API with keys, routing & rate limits" },
      { property: "og:description", content: "API keys, safe upstream routing, Redis rate limits and monthly quotas in one gateway." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: KeyRound, title: "Application-scoped keys", text: "Keys shown once, stored only as SHA-256 hashes. Revoke in a click." },
  { icon: RouteIcon, title: "Method-aware routing", text: "Map /gateway/{route} to HTTPS upstreams. Callers never pick the host." },
  { icon: Gauge, title: "Distributed rate limits", text: "Atomic Redis windows per key + route, with RateLimit-* headers." },
  { icon: Database, title: "Monthly quotas", text: "Postgres-metered quotas shared by every key in an application." },
  { icon: ShieldCheck, title: "SSRF defenses", text: "Host allowlists, public-DNS checks, no redirects, size caps." },
  { icon: Activity, title: "Durable usage events", text: "Every admitted request logged with status and latency." },
];

const steps = [
  "Authenticate the API key",
  "Resolve the route and upstream",
  "Apply the Redis rate limit",
  "Validate body and target URL",
  "Reserve monthly quota",
  "Record a usage event",
  "Forward and finalize",
];

const plans = [
  { name: "Free", limit: "10,000", note: "For side projects" },
  { name: "Pro", limit: "100,000", note: "For growing products", hot: true },
  { name: "Enterprise", limit: "1,000,000", note: "For serious traffic" },
];

const reveal = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-80px" }, transition: { duration: 0.5 } };

function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-bg [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
      <motion.div
        className="pointer-events-none absolute -top-40 left-1/2 size-[640px] -translate-x-1/2 rounded-full bg-primary/25 blur-[120px]"
        animate={{ scale: [1, 1.15, 1], opacity: [0.6, 0.9, 0.6] }}
        transition={{ duration: 8, repeat: Infinity }}
      />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="hidden gap-8 text-sm text-muted-foreground md:flex">
          <a href="#features" className="hover:text-foreground">Features</a>
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#plans" className="hover:text-foreground">Plans</a>
        </nav>
        <div className="flex gap-2">
          <Button asChild variant="ghost"><Link to="/login">Sign in</Link></Button>
          <Button asChild className="bg-forge text-primary-foreground hover:opacity-90"><Link to="/signup">Get started</Link></Button>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 pt-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 font-mono text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-success" /> Phase 5 · quotas & metering live
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-6 text-5xl font-bold leading-[1.05] tracking-tight md:text-6xl">
            Forge your API into a <span className="text-gradient">product.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="mt-5 max-w-lg text-lg text-muted-foreground">
            Keys, safe routing, distributed rate limits and monthly quotas — one gateway in front of every service you ship.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-forge text-primary-foreground shadow-glow hover:opacity-90">
              <Link to="/signup">Start building <ArrowRight className="size-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline"><a href="#how">See the request lifecycle</a></Button>
          </motion.div>
          <div className="mt-10 grid max-w-md grid-cols-3 gap-6 font-mono">
            {[["< 5ms", "limit check"], ["1 MiB", "body cap"], ["0", "raw keys stored"]].map(([v, l]) => (
              <div key={l}><div className="text-2xl text-foreground">{v}</div><div className="text-xs text-muted-foreground">{l}</div></div>
            ))}
          </div>
        </div>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.2 }}>
          <GatewayPlayground />
        </motion.div>
      </section>

      <section id="features" className="relative z-10 mx-auto max-w-6xl px-6 py-20">
        <motion.h2 {...reveal} className="text-3xl font-bold tracking-tight md:text-4xl">Everything between the caller and your code.</motion.h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {features.map((f, i) => (
            <motion.div key={f.title} {...reveal} transition={{ duration: 0.5, delay: i * 0.06 }} whileHover={{ y: -4 }}
              className="group rounded-2xl border border-border bg-card/60 p-6 transition-colors hover:border-primary/50">
              <div className="grid size-10 place-items-center rounded-lg bg-primary/15 text-primary transition-transform group-hover:scale-110"><f.icon className="size-5" /></div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section id="how" className="relative z-10 mx-auto max-w-6xl px-6 py-20">
        <motion.h2 {...reveal} className="text-3xl font-bold tracking-tight md:text-4xl">Seven steps. Every request. Fail-closed.</motion.h2>
        <div className="relative mt-12">
          <div className="absolute left-5 top-0 h-full w-px bg-linear-to-b from-primary via-primary/30 to-transparent md:left-1/2" />
          {steps.map((s, i) => (
            <motion.div key={s} {...reveal} transition={{ duration: 0.5, delay: i * 0.05 }}
              className={`relative mb-6 flex items-center gap-4 pl-14 md:w-1/2 md:pl-0 ${i % 2 ? "md:ml-auto md:pl-12" : "md:pr-12 md:flex-row-reverse md:text-right"}`}>
              <span className={`absolute left-0 grid size-10 place-items-center rounded-full border border-primary/50 bg-background font-mono text-sm text-primary md:left-auto ${i % 2 ? "md:-left-5" : "md:-right-5"}`}>{i + 1}</span>
              <div className="flex-1 rounded-xl border border-border bg-card/60 px-5 py-4 font-medium">{s}</div>
            </motion.div>
          ))}
        </div>
      </section>

      <section id="plans" className="relative z-10 mx-auto max-w-6xl px-6 py-20">
        <motion.h2 {...reveal} className="text-3xl font-bold tracking-tight md:text-4xl">Quotas that scale with you.</motion.h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <motion.div key={p.name} {...reveal} whileHover={{ y: -6 }}
              className={`rounded-2xl border p-7 ${p.hot ? "border-primary/60 bg-primary/10 shadow-glow" : "border-border bg-card/60"}`}>
              <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">{p.name}</h3>{p.hot && <span className="rounded-full bg-forge px-2 py-0.5 text-xs text-primary-foreground">Popular</span>}</div>
              <div className="mt-4 font-mono text-4xl">{p.limit}</div>
              <div className="text-sm text-muted-foreground">requests / month · {p.note}</div>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-24">
        <motion.div {...reveal} className="relative overflow-hidden rounded-3xl border border-primary/40 bg-card p-10 text-center md:p-16">
          <div className="pointer-events-none absolute inset-0 bg-forge opacity-10" />
          <Lock className="mx-auto size-8 text-primary" />
          <h2 className="mt-4 text-3xl font-bold md:text-4xl">Put a gateway in front of it today.</h2>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">Create an account, add an upstream, mint a key. Your first route takes under a minute.</p>
          <Button asChild size="lg" className="mt-8 bg-forge text-primary-foreground hover:opacity-90"><Link to="/signup">Create your account <Network className="size-4" /></Link></Button>
        </motion.div>
      </section>

      <footer className="relative z-10 border-t border-border py-8 text-center text-sm text-muted-foreground">APIForge · Java 21 · Spring Boot · Redis · PostgreSQL</footer>
    </div>
  );
}
