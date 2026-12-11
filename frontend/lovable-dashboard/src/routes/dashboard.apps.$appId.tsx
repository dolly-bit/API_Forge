import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/forge/ui";
import { UsagePanel } from "@/components/forge/app/UsagePanel";
import { KeysPanel } from "@/components/forge/app/KeysPanel";
import { RoutingPanel } from "@/components/forge/app/RoutingPanel";
import { ActivityPanel } from "@/components/forge/app/ActivityPanel";
import { PlanPanel } from "@/components/forge/app/PlanPanel";
import { GatewayRequestPanel } from "@/components/forge/app/GatewayRequestPanel";
import { q } from "@/lib/api/queries";

const TABS = ["usage", "keys", "routing", "playground", "activity", "plan"] as const;

export const Route = createFileRoute("/dashboard/apps/$appId")({
  validateSearch: z.object({ tab: z.string().optional() }),
  component: AppPage,
});

function AppPage() {
  const { appId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const apps = useQuery(q.apps());
  const sub = useQuery(q.subscription(appId));
  const app = apps.data?.find((a) => a.id === appId);
  const current = TABS.find((t) => t === tab) ?? "usage";

  if (apps.isLoading) return <Skeleton className="h-40 rounded-2xl" />;
  if (!app) return <Empty title="Application not found" text="It may belong to another account." action={<Link to="/dashboard" className="text-primary">Back to overview</Link>} />;

  return (
    <div className="space-y-6">
      <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Overview</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs text-primary">// application</p>
          <h1 className="truncate text-3xl font-bold tracking-tight">{app.name}</h1>
          <p className="text-muted-foreground">{app.description || "No description"}</p>
        </div>
        {sub.data && <span className="rounded-full border border-primary/50 bg-primary/10 px-3 py-1 font-mono text-xs text-primary">{sub.data.planName} plan</span>}
      </div>
      <Tabs value={current} onValueChange={(v) => void navigate({ search: { tab: v } })}>
        <TabsList>
          {TABS.map((t) => <TabsTrigger key={t} value={t} className="capitalize">{t}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="usage" className="mt-6"><UsagePanel appId={appId} /></TabsContent>
        <TabsContent value="keys" className="mt-6"><KeysPanel appId={appId} /></TabsContent>
        <TabsContent value="routing" className="mt-6"><RoutingPanel appId={appId} /></TabsContent>
        <TabsContent value="playground" className="mt-6"><GatewayRequestPanel /></TabsContent>
        <TabsContent value="activity" className="mt-6"><ActivityPanel appId={appId} /></TabsContent>
        <TabsContent value="plan" className="mt-6"><PlanPanel appId={appId} /></TabsContent>
      </Tabs>
    </div>
  );
}
