import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ConnectionPicker } from "@/components/forge/ConnectionPicker";
import { q } from "@/lib/api/queries";

export const Route = createFileRoute("/dashboard/settings")({ component: SettingsPage });

function SettingsPage() {
  const me = useQuery(q.me());
  return (
    <div className="max-w-2xl space-y-8">
      <div><p className="font-mono text-xs text-primary">// settings</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Settings</h1></div>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-6">
        <h2 className="font-semibold">Account</h2>
        {me.error ? <p className="text-sm text-destructive">{me.error.message}</p> : (
          <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name</dt><dd>{me.data?.displayName ?? "…"}</dd>
            <dt className="text-muted-foreground">Email</dt><dd>{me.data?.email ?? "…"}</dd>
            <dt className="text-muted-foreground">Role</dt><dd className="font-mono">{me.data?.role ?? "…"}</dd>
          </dl>
        )}
      </section>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-6">
        <h2 className="font-semibold">Connection</h2>
        <p className="text-sm text-muted-foreground">Switching connection signs you out. Your Spring server must allow this site in its CORS settings.</p>
        <ConnectionPicker />
      </section>
    </div>
  );
}
