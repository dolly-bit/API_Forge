import { getSession } from "./session";
import { ApiError, type ApiForgeClient } from "./types";

async function req<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const s = getSession();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && s.token) headers["Authorization"] = `Bearer ${s.token}`;

  let res: Response;
  try {
    res = await fetch(s.baseUrl.replace(/\/$/, "") + path, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, "Can't reach the API server. Check the URL and that CORS allows this site.");
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text.slice(0, 500) };
    }
  }

  if (!res.ok) {
    const d = (data ?? {}) as Record<string, unknown>;
    const msg = d["message"] ?? d["detail"] ?? d["error"] ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, String(msg));
  }
  return data as T;
}

const A = "/api/v1/applications";
export const httpClient: ApiForgeClient = {
  register: (b) => req("POST", "/api/v1/auth/register", b, false),
  login: (b) => req("POST", "/api/v1/auth/login", b, false),
  me: () => req("GET", "/api/v1/users/me"),
  listApplications: () => req("GET", A),
  createApplication: (b) => req("POST", A, b),
  listKeys: (a) => req("GET", `${A}/${a}/keys`),
  createKey: (a, b) => req("POST", `${A}/${a}/keys`, b),
  revokeKey: (a, k) => req("DELETE", `${A}/${a}/keys/${k}`),
  listUpstreams: (a) => req("GET", `${A}/${a}/upstreams`),
  createUpstream: (a, b) => req("POST", `${A}/${a}/upstreams`, b),
  setUpstreamStatus: (a, u, status) => req("PATCH", `${A}/${a}/upstreams/${u}/status`, { status }),
  listRoutes: (a, u) => req("GET", `${A}/${a}/upstreams/${u}/routes`),
  createRoute: (a, u, b) => req("POST", `${A}/${a}/upstreams/${u}/routes`, b),
  setRouteStatus: (a, u, r, status) => req("PATCH", `${A}/${a}/upstreams/${u}/routes/${r}/status`, { status }),
  listPlans: () => req("GET", "/api/v1/plans"),
  getSubscription: (a) => req("GET", `${A}/${a}/subscription`),
  assignPlan: async (a, planCode) => {
    await req("PUT", `/api/v1/admin/applications/${a}/subscription/plan`, { planCode });
    return req("GET", `${A}/${a}/subscription`);
  },
  getUsage: (a) => req("GET", `${A}/${a}/usage`),
  getUsageEvents: (a, p, s) => req("GET", `${A}/${a}/usage/events?page=${p}&size=${s}`),
  getAnalyticsSummary: (a, from, to) => req("GET", `${A}/${a}/analytics/summary?${new URLSearchParams({ from, to })}`),
  getAnalyticsLatency: (a, from, to) => req("GET", `${A}/${a}/analytics/latency?${new URLSearchParams({ from, to })}`),
  getAnalyticsRoutes: (a, from, to) => req("GET", `${A}/${a}/analytics/routes?${new URLSearchParams({ from, to })}`),
  getAnalyticsTimeseries: (a, from, to, granularity) => req("GET", `${A}/${a}/analytics/timeseries?${new URLSearchParams({ from, to, granularity })}`),
};
