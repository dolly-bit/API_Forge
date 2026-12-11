import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/lib/api";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];
const EXPOSED_HEADERS = [
  "ratelimit-limit",
  "ratelimit-remaining",
  "ratelimit-reset",
  "retry-after",
  "x-quota-limit",
  "x-quota-remaining",
  "x-quota-reset",
  "x-quota-reset-date",
];

interface GatewayResponse {
  status: number;
  statusText: string;
  durationMs: number;
  body: string;
  headers: [string, string][];
}

export function GatewayRequestPanel() {
  const session = useSession();
  const [apiKey, setApiKey] = useState("");
  const [routeKey, setRouteKey] = useState("");
  const [suffix, setSuffix] = useState("");
  const [method, setMethod] = useState("GET");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<GatewayResponse | null>(null);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResponse(null);

    if (session.mode !== "live") {
      setError("Switch the connection to My API server before sending a real gateway request.");
      return;
    }
    if (!apiKey.trim() || !routeKey.trim()) {
      setError("An API key and route key are required.");
      return;
    }

    const normalizedSuffix = suffix.trim().replace(/^\/+/, "");
    const url =
      session.baseUrl.replace(/\/+$/, "") +
      `/gateway/${encodeURIComponent(routeKey.trim())}` +
      (normalizedSuffix ? `/${normalizedSuffix}` : "");

    const headers = new Headers({ Accept: "application/json", "X-API-Key": apiKey.trim() });
    const init: RequestInit = { method, headers };

    if (!["GET", "HEAD"].includes(method) && body.trim()) {
      try {
        JSON.parse(body);
      } catch {
        setError("Request body must be valid JSON.");
        return;
      }
      headers.set("Content-Type", "application/json");
      init.body = body;
    }

    setBusy(true);
    const started = performance.now();
    try {
      const result = await fetch(url, init);
      const raw = await result.text();
      let formatted = raw;
      try {
        formatted = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        // Keep non-JSON upstream responses readable.
      }
      const responseHeaders = EXPOSED_HEADERS
        .map((name) => [name, result.headers.get(name)] as const)
        .filter((entry): entry is readonly [string, string] => entry[1] !== null)
        .map(([name, value]) => [name, value] as [string, string]);

      setResponse({
        status: result.status,
        statusText: result.statusText,
        durationMs: Math.round(performance.now() - started),
        body: formatted,
        headers: responseHeaders,
      });
    } catch {
      setError("Request failed. Check that the API is running and CORS allows this frontend origin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Live gateway request</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Send a real request through your Spring gateway. Use an active API key and an enabled route.
          The key stays in this component and is not saved.
        </p>
      </div>

      {session.mode !== "live" && (
        <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
          You are in Demo mode. Switch to “My API server” in Settings or on the sign-in screen to use the live gateway.
        </p>
      )}

      <form onSubmit={send} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="grid gap-3 md:grid-cols-[130px_1fr]">
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Method</span>
            <select
              value={method}
              onChange={(event) => setMethod(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            >
              {METHODS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Route key</span>
            <Input value={routeKey} onChange={(event) => setRouteKey(event.target.value)} placeholder="forecast" required />
          </label>
        </div>
        <label className="block space-y-2 text-sm">
          <span className="text-muted-foreground">API key</span>
          <Input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="af_live_..."
            required
          />
        </label>
        <label className="block space-y-2 text-sm">
          <span className="text-muted-foreground">Path after route key (optional)</span>
          <Input value={suffix} onChange={(event) => setSuffix(event.target.value)} placeholder="/today?units=metric" />
        </label>
        {!["GET", "HEAD"].includes(method) && (
          <label className="block space-y-2 text-sm">
            <span className="text-muted-foreground">JSON request body (optional)</span>
            <Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={5} placeholder='{"city":"Delhi"}' className="font-mono text-xs" />
          </label>
        )}
        <Button type="submit" disabled={busy || session.mode !== "live"}>
          {busy ? "Sending…" : "Send through APIForge"}
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>

      {response && (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Response</h3>
            <span className={`font-mono text-sm ${response.status >= 400 ? "text-destructive" : "text-success"}`}>
              {response.status} {response.statusText} · {response.durationMs} ms
            </span>
          </div>
          {response.headers.length > 0 && (
            <dl className="grid gap-2 rounded-lg bg-background p-3 text-xs sm:grid-cols-2">
              {response.headers.map(([name, value]) => (
                <div key={name} className="min-w-0">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="break-all font-mono">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 font-mono text-xs">
            {response.body || "(empty response body)"}
          </pre>
        </section>
      )}
    </div>
  );
}
