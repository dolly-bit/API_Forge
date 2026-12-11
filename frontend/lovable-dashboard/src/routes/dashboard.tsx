import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Boxes, LayoutDashboard, LogOut, Settings } from "lucide-react";
import { Logo } from "@/components/forge/Logo";
import { Button } from "@/components/ui/button";
import { isSignedIn, signOut, useSession } from "@/lib/api";
import { q } from "@/lib/api/queries";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  beforeLoad: () => { if (!isSignedIn()) throw redirect({ to: "/login" }); },
  head: () => ({ meta: [{ title: "Dashboard — APIForge" }, { name: "robots", content: "noindex" }] }),
  component: DashboardLayout,
});

function DashboardLayout() {
  const s = useSession();
  const navigate = useNavigate();
  const apps = useQuery(q.apps());
  const link = "flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground";
  const active = { className: "bg-sidebar-accent text-foreground" };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <div className="px-2 py-1"><Logo /></div>
        <nav className="mt-8 space-y-1">
          <Link to="/dashboard" activeOptions={{ exact: true }} className={link} activeProps={active}><LayoutDashboard className="size-4" /> Overview</Link>
          <Link to="/dashboard/settings" className={link} activeProps={active}><Settings className="size-4" /> Settings</Link>
        </nav>
        <div className="mt-8 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Applications</div>
        <nav className="mt-2 flex-1 space-y-1 overflow-y-auto">
          {apps.data?.map((a) => (
            <Link key={a.id} to="/dashboard/apps/$appId" params={{ appId: a.id }} className={link} activeProps={active}>
              <Boxes className="size-4 shrink-0" /><span className="truncate">{a.name}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-4 rounded-xl border border-border bg-card p-3">
          <div className="truncate text-sm font-medium">{s.user?.displayName}</div>
          <div className="truncate text-xs text-muted-foreground">{s.user?.email}</div>
          <div className="mt-2 flex items-center justify-between">
            <span className="rounded-full bg-primary/15 px-2 py-0.5 font-mono text-[10px] text-primary">{s.mode === "demo" ? "DEMO" : "LIVE"} · {s.user?.role}</span>
            <Button size="icon" variant="ghost" aria-label="Sign out" onClick={() => { signOut(); void navigate({ to: "/login" }); }}><LogOut className="size-4" /></Button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b border-border p-4 md:hidden">
          <Logo />
          <div className="flex gap-1">
            <Button asChild size="sm" variant="ghost"><Link to="/dashboard">Overview</Link></Button>
            <Button asChild size="sm" variant="ghost"><Link to="/dashboard/settings">Settings</Link></Button>
          </div>
        </div>
        <div className="mx-auto max-w-6xl p-6 md:p-10"><Outlet /></div>
      </main>
    </div>
  );
}
