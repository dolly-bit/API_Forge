import { queryOptions } from "@tanstack/react-query";
import { api } from "./index";

export const q = {
  me: () => queryOptions({ queryKey: ["me"], queryFn: () => api.me() }),
  apps: () => queryOptions({ queryKey: ["apps"], queryFn: () => api.listApplications() }),
  keys: (a: string) => queryOptions({ queryKey: ["apps", a, "keys"], queryFn: () => api.listKeys(a) }),
  upstreams: (a: string) => queryOptions({ queryKey: ["apps", a, "upstreams"], queryFn: () => api.listUpstreams(a) }),
  routes: (a: string, u: string) => queryOptions({ queryKey: ["apps", a, "upstreams", u, "routes"], queryFn: () => api.listRoutes(a, u) }),
  plans: () => queryOptions({ queryKey: ["plans"], queryFn: () => api.listPlans() }),
  subscription: (a: string) => queryOptions({ queryKey: ["apps", a, "subscription"], queryFn: () => api.getSubscription(a) }),
  usage: (a: string) => queryOptions({ queryKey: ["apps", a, "usage"], queryFn: () => api.getUsage(a) }),
  events: (a: string, page: number, size: number) => queryOptions({ queryKey: ["apps", a, "events", page, size], queryFn: () => api.getUsageEvents(a, page, size) }),
  analyticsSummary: (a: string, from: string, to: string) => queryOptions({ queryKey: ["apps", a, "analytics", "summary", from, to], queryFn: () => api.getAnalyticsSummary(a, from, to) }),
  analyticsLatency: (a: string, from: string, to: string) => queryOptions({ queryKey: ["apps", a, "analytics", "latency", from, to], queryFn: () => api.getAnalyticsLatency(a, from, to) }),
  analyticsRoutes: (a: string, from: string, to: string) => queryOptions({ queryKey: ["apps", a, "analytics", "routes", from, to], queryFn: () => api.getAnalyticsRoutes(a, from, to) }),
  analyticsTimeseries: (a: string, from: string, to: string, granularity: "hour" | "day") => queryOptions({ queryKey: ["apps", a, "analytics", "timeseries", from, to, granularity], queryFn: () => api.getAnalyticsTimeseries(a, from, to, granularity) }),
};
