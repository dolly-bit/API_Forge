import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "./Logo";
import { ConnectionPicker } from "./ConnectionPicker";
import { api, setSession } from "@/lib/api";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const signup = mode === "signup";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (signup && password.length < 12) { toast.error("Password must be at least 12 characters"); return; }
    setBusy(true);
    try {
      const res = signup
        ? await api.register({ email, displayName: name, password })
        : await api.login({ email, password });
      setSession({ token: res.accessToken, user: res.user, expiresAt: Date.now() + res.expiresIn * 1000 });
      toast.success(signup ? "Account created — welcome!" : `Welcome back, ${res.user.displayName}`);
      void navigate({ to: "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally { setBusy(false); }
  }

  return (
    <div className="relative grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-border bg-card lg:block">
        <div className="absolute inset-0 grid-bg opacity-60" />
        <motion.div className="absolute left-1/3 top-1/3 size-96 rounded-full bg-primary/30 blur-[100px]" animate={{ x: [0, 60, 0], y: [0, -40, 0] }} transition={{ duration: 10, repeat: Infinity }} />
        <div className="relative flex h-full flex-col justify-between p-10">
          <Logo />
          <div className="space-y-3 font-mono text-sm">
            {["POST /api/v1/auth/" + (signup ? "register" : "login"), "→ 200 OK", "→ accessToken: eyJhbGciOiJIUzI1NiJ9…", "→ expiresIn: 900"].map((l, i) => (
              <motion.div key={l} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.25 }} className={i === 0 ? "text-primary" : "text-muted-foreground"}>{l}</motion.div>
            ))}
          </div>
          <p className="max-w-sm text-2xl font-semibold leading-snug">“Keys, routes and quotas — finally in one place.”</p>
        </div>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden"><Logo /></div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{signup ? "Start forging APIs in under a minute." : "Sign in to your APIForge dashboard."}</p>
          </div>
          <ConnectionPicker />
          {signup && (
            <div className="space-y-2"><Label htmlFor="name">Display name</Label>
              <Input id="name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" /></div>
          )}
          <div className="space-y-2"><Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></div>
          <div className="space-y-2"><Label htmlFor="password">Password</Label>
            <Input id="password" type="password" required maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={signup ? "At least 12 characters" : "••••••••••••"} />
            {signup && <p className="text-xs text-muted-foreground">{password.length}/12 characters minimum</p>}
          </div>
          <Button type="submit" disabled={busy} className="w-full bg-forge text-primary-foreground hover:opacity-90">
            {busy && <Loader2 className="size-4 animate-spin" />} {signup ? "Create account" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {signup ? "Already have an account? " : "New to APIForge? "}
            <Link to={signup ? "/login" : "/signup"} className="text-primary hover:underline">{signup ? "Sign in" : "Create one"}</Link>
          </p>
        </motion.form>
      </div>
    </div>
  );
}
