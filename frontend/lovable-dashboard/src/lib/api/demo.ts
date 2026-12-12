// In-browser stand-in for the Spring API so the dashboard can be explored without a server.
// It mirrors the server's validation rules (password length, HTTPS upstreams, route keys, plans).
import { ApiError, type ApiForgeClient, type ApiKeySummary, type ApiRoute, type Application, type Plan, type Upstream, type UsageEvent, type User, type AnalyticsSummary, type AnalyticsLatency, type AnalyticsRoute, type AnalyticsTimeBucket } from "./types";
import { getSession } from "./session";

interface DemoUser extends User { password: string }
interface Db {
  users: DemoUser[];
  apps: (Application & { ownerId: string; planCode: string })[];
  keys: (ApiKeySummary & { appId: string })[];
  upstreams: Upstream[];
  routes: ApiRoute[];
  events: (UsageEvent & { appId: string })[];
}
const KEY = "apiforge.demo-db";
export const PLANS: Plan[] = [
  { id: "p-free", code: "FREE", name: "Free", monthlyRequestLimit: 10_000 },
  { id: "p-pro", code: "PRO", name: "Pro", monthlyRequestLimit: 100_000 },
  { id: "p-ent", code: "ENTERPRISE", name: "Enterprise", monthlyRequestLimit: 1_000_000 },
];
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 180 + Math.random() * 220));

function read(): Db {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Db) : { users: [], apps: [], keys: [], upstreams: [], routes: [], events: [] };
}
function write(db: Db) { localStorage.setItem(KEY, JSON.stringify(db)); }
function strip({ password: _p, ...u }: DemoUser): User { return u; }

function currentUser(db: Db): DemoUser {
  const id = getSession().user?.id;
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new ApiError(401, "Your session has expired. Please sign in again.");
  return u;
}
function ownedApp(db: Db, appId: string) {
  const u = currentUser(db);
  const a = db.apps.find((x) => x.id === appId && x.ownerId === u.id);
  if (!a) throw new ApiError(404, "Application not found");
  return a;
}
function token(u: User) {
  return { accessToken: `demo.${btoa(u.id)}`, tokenType: "Bearer", expiresIn: 900, user: u };
}
function monthBounds() {
  const d = new Date();
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const reset = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return { start: start.toISOString().slice(0, 10), reset: reset.toISOString().slice(0, 10), startMs: start.getTime() };
}

function seed(db: Db, ownerId: string) {
  const appId = uid();
  db.apps.push({ id: appId, ownerId, name: "Weather Service", description: "Public forecast API for partner apps", status: "ACTIVE", createdAt: now(), planCode: "FREE" });
  const k1 = uid(), k2 = uid();
  db.keys.push(
    { id: k1, appId, name: "Production", keyPrefix: "af_live_7Qm2", status: "ACTIVE", expiresAt: null, lastUsedAt: now(), createdAt: now() },
    { id: k2, appId, name: "Staging", keyPrefix: "af_live_Zp81", status: "ACTIVE", expiresAt: null, lastUsedAt: null, createdAt: now() },
  );
  const up = uid();
  db.upstreams.push({ id: up, applicationId: appId, name: "Forecast backend", baseUrl: "https://api.weather.example.com", status: "ACTIVE", createdAt: now(), updatedAt: now() });
  const r1 = uid(), r2 = uid();
  db.routes.push(
    { id: r1, applicationId: appId, upstreamId: up, routeKey: "forecast", httpMethod: "GET", upstreamPathPrefix: "/v2/forecast", status: "ACTIVE", createdAt: now(), updatedAt: now() },
    { id: r2, applicationId: appId, upstreamId: up, routeKey: "alerts", httpMethod: "POST", upstreamPathPrefix: "/v2/alerts", status: "ACTIVE", createdAt: now(), updatedAt: now() },
  );
  const { startMs } = monthBounds();
  const span = Date.now() - startMs;
  for (let i = 0; i < 1840; i++) {
    const r = Math.random() < 0.7 ? r1 : r2;
    const status = Math.random() < 0.92 ? 200 : Math.random() < 0.6 ? 429 : 502;
    const t = new Date(startMs + Math.pow(Math.random(), 0.7) * span).toISOString();
    db.events.push({ id: uid(), appId, apiKeyId: Math.random() < 0.8 ? k1 : k2, routeId: r, method: r === r1 ? "GET" : "POST", routeKey: r === r1 ? "forecast" : "alerts", requestedAt: t, state: "COMPLETED", responseStatus: status, durationMs: Math.round(40 + Math.random() * 260), completedAt: t });
  }
  db.events.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

const usageFor = (db: Db, appId: string) => {
  const { start, reset, startMs } = monthBounds();
  const app = db.apps.find((a) => a.id === appId)!;
  const limit = PLANS.find((p) => p.code === app.planCode)?.monthlyRequestLimit ?? 10_000;
  const consumed = db.events.filter((e) => e.appId === appId && Date.parse(e.requestedAt) >= startMs).length;
  return { consumed, limit, remaining: Math.max(0, limit - consumed), periodStart: start, resetsOn: reset };


};

export const demoClient: ApiForgeClient = {
  async register({ email, displayName, password }) {
    const db = read();
    if (password.length < 12) throw new ApiError(400, "Password must be at least 12 characters");
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new ApiError(409, "An account with this email already exists");
    const u: DemoUser = { id: uid(), email, displayName, role: db.users.length === 0 ? "ADMIN" : "USER", password };
    db.users.push(u); seed(db, u.id); write(db);
    return wait(token(strip(u)));
  },
  async login({ email, password }) {
    const db = read();
    const u = db.users.find((x) => x.email.toLowerCase() === email.toLowerCase() && x.password === password);
    if (!u) throw new ApiError(401, "Invalid email or password");
    return wait(token(strip(u)));
  },
  async me() { return wait(strip(currentUser(read()))); },
  async listApplications() {
    const db = read(); const u = currentUser(db);
    return wait(db.apps.filter((a) => a.ownerId === u.id).map(({ ownerId: _o, planCode: _p, ...a }) => a));
  },
  async createApplication({ name, description }) {
    const db = read(); const u = currentUser(db);
    if (name.trim().length < 2) throw new ApiError(400, "Name must be at least 2 characters");
    const a = { id: uid(), ownerId: u.id, name, description: description ?? null, status: "ACTIVE", createdAt: now(), planCode: "FREE" };
    db.apps.push(a); write(db);
    const { ownerId: _o, planCode: _p, ...rest } = a; return wait(rest);
  },
  async listKeys(appId) { const db = read(); ownedApp(db, appId); return wait(db.keys.filter((k) => k.appId === appId)); },
  async createKey(appId, { name, expiresAt }) {
    const db = read(); ownedApp(db, appId);
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join("");
    const apiKey = `af_live_${secret}`;
    const k = { id: uid(), appId, name, keyPrefix: apiKey.slice(0, 12), status: "ACTIVE", expiresAt: expiresAt ?? null, lastUsedAt: null, createdAt: now() };
    db.keys.push(k); write(db);
    return wait({ id: k.id, name, keyPrefix: k.keyPrefix, apiKey, expiresAt: k.expiresAt, createdAt: k.createdAt });
  },
  async revokeKey(appId, keyId) {
    const db = read(); ownedApp(db, appId);
    const k = db.keys.find((x) => x.id === keyId && x.appId === appId);
    if (!k) throw new ApiError(404, "API key not found");
    k.status = "REVOKED"; write(db); return wait(undefined);
  },
  async listUpstreams(appId) { const db = read(); ownedApp(db, appId); return wait(db.upstreams.filter((u) => u.applicationId === appId)); },
  async createUpstream(appId, { name, baseUrl }) {
    const db = read(); ownedApp(db, appId);
    let url: URL;
    try { url = new URL(baseUrl); } catch { throw new ApiError(400, "Base URL is not a valid URL"); }
    if (url.protocol !== "https:") throw new ApiError(400, "Upstream URLs must use HTTPS");
    const u = { id: uid(), applicationId: appId, name, baseUrl: baseUrl.replace(/\/$/, ""), status: "ACTIVE", createdAt: now(), updatedAt: now() };
    db.upstreams.push(u); write(db); return wait(u);
  },
  async setUpstreamStatus(appId, id, status) {
    const db = read(); ownedApp(db, appId);
    const u = db.upstreams.find((x) => x.id === id && x.applicationId === appId);
    if (!u) throw new ApiError(404, "Upstream not found");
    u.status = status; u.updatedAt = now(); write(db); return wait(u);
  },
  async listRoutes(appId, upId) { const db = read(); ownedApp(db, appId); return wait(db.routes.filter((r) => r.upstreamId === upId)); },
  async createRoute(appId, upId, { routeKey, httpMethod, upstreamPathPrefix }) {
    const db = read(); ownedApp(db, appId);
    if (!/^[A-Za-z][A-Za-z0-9-]{1,62}$/.test(routeKey)) throw new ApiError(400, "Route key must start with a letter and use letters, digits or hyphens (2–63 chars)");
    if (db.routes.some((r) => r.applicationId === appId && r.routeKey === routeKey && r.httpMethod === httpMethod)) throw new ApiError(409, "That route key and method already exist");
    const r = { id: uid(), applicationId: appId, upstreamId: upId, routeKey, httpMethod, upstreamPathPrefix: upstreamPathPrefix ?? null, status: "ACTIVE", createdAt: now(), updatedAt: now() };
    db.routes.push(r); write(db); return wait(r);
  },
  async setRouteStatus(appId, _u, id, status) {
    const db = read(); ownedApp(db, appId);
    const r = db.routes.find((x) => x.id === id);
    if (!r) throw new ApiError(404, "Route not found");
    r.status = status; r.updatedAt = now(); write(db); return wait(r);
  },
  async listPlans() { return wait(PLANS); },
  async getSubscription(appId) {
    const db = read(); const a = ownedApp(db, appId);
    const p = PLANS.find((x) => x.code === a.planCode) ?? PLANS[0]!;
    const { start, reset } = monthBounds();
    return wait({ id: `sub-${appId}`, applicationId: appId, planCode: p.code, planName: p.name, monthlyRequestLimit: p.monthlyRequestLimit, status: "ACTIVE", periodStart: start, periodEnd: reset });
  },
  async assignPlan(appId, planCode) {
    const db = read(); const u = currentUser(db);
    if (u.role !== "ADMIN") throw new ApiError(403, "Only administrators can change plans");
    const a = db.apps.find((x) => x.id === appId);
    if (!a) throw new ApiError(404, "Application not found");
    if (!PLANS.some((p) => p.code === planCode)) throw new ApiError(400, "Unknown plan");
    a.planCode = planCode; write(db);
    return demoClient.getSubscription(appId);
  },
  async getUsage(appId) { const db = read(); ownedApp(db, appId); return wait(usageFor(db, appId)); },
  async getUsageEvents(appId, page, size) {
    const db = read(); ownedApp(db, appId);
    const all = db.events.filter((e) => e.appId === appId);
    return wait({ content: all.slice(page * size, page * size + size), page, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) });
  },
  async getAnalyticsSummary(appId, from, to): Promise<AnalyticsSummary> {
    const db = read(); ownedApp(db, appId);
    const rows = db.events.filter((e) => e.appId === appId && e.requestedAt >= from && e.requestedAt < to);
    const successfulRequests = rows.filter((e) => e.responseStatus !== null && e.responseStatus >= 200 && e.responseStatus < 400).length;
    const failedRequests = rows.filter((e) => e.responseStatus !== null && e.responseStatus >= 400).length;
    const classified = successfulRequests + failedRequests;
    return wait({ totalRequests: rows.length, successfulRequests, failedRequests,
      interruptedRequests: rows.filter((e) => e.state === "INTERRUPTED").length,
      pendingRequests: rows.filter((e) => e.state === "PENDING").length,
      unclassifiedRequests: rows.filter((e) => e.responseStatus !== null && e.responseStatus < 200).length,
      successRatePercent: classified ? successfulRequests / classified * 100 : 0,
      errorRatePercent: classified ? failedRequests / classified * 100 : 0, from, to });
  },
  async getAnalyticsLatency(appId, from, to): Promise<AnalyticsLatency> {
    const db = read(); ownedApp(db, appId);
    const values = db.events.filter((e) => e.appId === appId && e.requestedAt >= from && e.requestedAt < to && e.durationMs !== null)
      .map((e) => e.durationMs as number).sort((a, b) => a - b);
    const percentile = (p: number) => values.length ? values[Math.min(values.length - 1, Math.ceil(p * values.length) - 1)]! : null;
    return wait({ sampleCount: values.length, averageMs: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      p50Ms: percentile(0.5), p95Ms: percentile(0.95), p99Ms: percentile(0.99), from, to });
  },
  async getAnalyticsRoutes(appId, from, to): Promise<AnalyticsRoute[]> {
    const db = read(); ownedApp(db, appId);
    const rows = db.events.filter((e) => e.appId === appId && e.requestedAt >= from && e.requestedAt < to);
    const grouped = new Map<string, UsageEvent[]>();
    rows.forEach((e) => { const key = e.routeId + ":" + e.method; grouped.set(key, [...(grouped.get(key) ?? []), e]); });
    return wait([...grouped.values()].map((items) => {
      const measured = items.filter((e) => e.durationMs !== null).map((e) => e.durationMs as number).sort((a,b)=>a-b);
      const first = items[0]!;
      return { routeId: first.routeId, routeKey: first.routeKey, method: first.method, requestCount: items.length,
        successfulRequests: items.filter((e) => e.responseStatus !== null && e.responseStatus < 400).length,
        failedRequests: items.filter((e) => e.responseStatus !== null && e.responseStatus >= 400).length,
        interruptedRequests: items.filter((e) => e.state === "INTERRUPTED").length,
        averageMs: measured.length ? measured.reduce((a,b)=>a+b,0)/measured.length : null,
        p95Ms: measured.length ? measured[Math.min(measured.length-1, Math.ceil(measured.length*0.95)-1)]! : null };
    }));
  },
  async getAnalyticsTimeseries(appId, from, to, granularity): Promise<AnalyticsTimeBucket[]> {
    const db = read(); ownedApp(db, appId);
    const unit = granularity === "hour" ? 3600000 : 86400000;
    const buckets = new Map<number, UsageEvent[]>();
    db.events.filter((e) => e.appId === appId && e.requestedAt >= from && e.requestedAt < to).forEach((e) => {
      const start = Math.floor(Date.parse(e.requestedAt) / unit) * unit;
      buckets.set(start, [...(buckets.get(start) ?? []), e]);
    });
    return wait([...buckets.entries()].sort((a,b)=>a[0]-b[0]).map(([start, rows]) => ({
      bucketStart: new Date(start).toISOString(), totalRequests: rows.length,
      successfulRequests: rows.filter((e)=>e.responseStatus !== null && e.responseStatus >= 200 && e.responseStatus < 400).length,
      failedRequests: rows.filter((e)=>e.responseStatus !== null && e.responseStatus >= 400).length,
      interruptedRequests: rows.filter((e)=>e.state === "INTERRUPTED").length,
      pendingRequests: rows.filter((e)=>e.state === "PENDING").length,
    })));
  },

};
