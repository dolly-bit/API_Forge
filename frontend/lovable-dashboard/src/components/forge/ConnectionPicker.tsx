import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Input } from "@/components/ui/input";
import { setSession, signOut, useSession, type Mode } from "@/lib/api";

export function ConnectionPicker() {
  const s = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pick = (mode: Mode) => {
    if (mode !== s.mode) {
      signOut();
      queryClient.clear();
      setSession({ mode });
      void navigate({ to: "/login" });
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card/60 p-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
        {(["demo", "live"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => pick(m)}
            className={`rounded-md px-3 py-1.5 transition-colors ${s.mode === m ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
          >
            {m === "demo" ? "Demo data" : "My API server"}
          </button>
        ))}
      </div>
      {s.mode === "live" ? (
        <Input
          aria-label="API server URL"
          value={s.baseUrl}
          onChange={(e) => setSession({ baseUrl: e.target.value })}
          placeholder="https://api.yourdomain.com"
          className="font-mono text-xs"
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          Explore with sample data saved in this browser. Switch to your server any time.
        </p>
      )}
    </div>
  );
}
