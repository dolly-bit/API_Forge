import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Check, Crown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmt } from "../ui";
import { api, useSession } from "@/lib/api";
import { q } from "@/lib/api/queries";

export function PlanPanel({ appId }: { appId: string }) {
  const qc = useQueryClient();
  const admin = useSession().user?.role === "ADMIN";
  const plans = useQuery(q.plans());
  const sub = useQuery(q.subscription(appId));
  const assign = useMutation({
    mutationFn: (code: string) => api.assignPlan(appId, code),
    onSuccess: (updated) => {
      toast.success(`Moved to ${updated.planName}`);
      void qc.invalidateQueries({ queryKey: ["apps", appId] });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {admin
          ? "As an administrator you can move this application between plans."
          : "Plan changes are restricted to administrators. New registrations receive the USER role."}
        {sub.data && (
          <> Current period: <span className="font-mono text-foreground">{sub.data.periodStart} → {sub.data.periodEnd}</span></>
        )}
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {plans.data?.map((p) => {
          const current = sub.data?.planCode === p.code;
          return (
            <motion.div
              key={p.id}
              whileHover={{ y: -4 }}
              className={`rounded-2xl border p-6 ${current ? "border-primary/60 bg-primary/10 shadow-glow" : "border-border bg-card"}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.name}</h3>
                {current && <span className="flex items-center gap-1 text-xs text-primary"><Check className="size-3" /> Current</span>}
              </div>
              <div className="mt-3 font-mono text-3xl">{fmt(p.monthlyRequestLimit)}</div>
              <div className="text-xs text-muted-foreground">requests / month</div>
              {admin && !current && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-4 w-full"
                  disabled={assign.isPending}
                  onClick={() => assign.mutate(p.code)}
                >
                  <Crown className="size-4" /> Assign {p.name}
                </Button>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
