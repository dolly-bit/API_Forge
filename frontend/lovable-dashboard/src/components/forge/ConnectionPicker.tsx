import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setSession, signOut, useSession, type Mode } from "@/lib/api";

export function ConnectionPicker() {
  const s = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [baseUrl, setBaseUrl] = useState(s.baseUrl);
  const [urlError, setUrlError] = useState("");

  const pick = (mode: Mode) => {
    if (mode !== s.mode) {
      signOut();
      queryClient.clear();
      setSession({ mode });
      void navigate({ to: "/login" });
    }
  };

  const saveBaseUrl = () => {
    const next = baseUrl.trim().replace(/\/+$/, "");
    try {
      const parsed = new URL(next);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Use an HTTP or HTTPS API URL.");
      }
    } catch {
      setUrlError("Enter a valid API URL, including http:// or https://.");
      return;
    }

    setUrlError("");
    if (next !== s.baseUrl) {
      signOut();
      queryClient.clear();
      setSession({ baseUrl: next });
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
        <div className="space-y-2">
          <Input
            aria-label="API server URL"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveBaseUrl();
              }
            }}
            placeholder="https://api.yourdomain.com"
            className="font-mono text-xs"
          />
          <Button type="button" size="sm" variant="secondary" onClick={saveBaseUrl}>
            Save API URL
          </Button>
          {urlError && <p role="alert" className="text-xs text-destructive">{urlError}</p>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Explore with sample data saved in this browser. Switch to your server any time.
        </p>
      )}
    </div>
  );
}
