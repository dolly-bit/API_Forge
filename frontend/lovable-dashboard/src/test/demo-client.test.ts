import { beforeEach, describe, expect, it } from "vitest";
import { demoClient } from "@/lib/api/demo";
import { setSession } from "@/lib/api/session";

describe("demo API mirrors server rules", () => {
  beforeEach(() => localStorage.clear());

  it("rejects passwords shorter than 12 characters", async () => {
    await expect(demoClient.register({ email: "a@b.co", displayName: "Ann", password: "short" })).rejects.toThrow(/12/);
  });

  it("returns analytics summaries and route metrics from demo events", async () => {
    const r = await demoClient.register({ email: "analytics@demo.test", displayName: "Analytics User", password: "a-long-password-1" });
    setSession({ mode: "demo", token: r.accessToken, user: r.user });
    const [app] = await demoClient.listApplications();
    const to = new Date().toISOString();
    const from = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
    const [summary, latency, routeStats, buckets] = await Promise.all([
      demoClient.getAnalyticsSummary(app!.id, from, to),
      demoClient.getAnalyticsLatency(app!.id, from, to),
      demoClient.getAnalyticsRoutes(app!.id, from, to),
      demoClient.getAnalyticsTimeseries(app!.id, from, to, "day"),
    ]);
    expect(summary.totalRequests).toBeGreaterThan(0);
    expect(summary.successfulRequests + summary.failedRequests).toBeLessThanOrEqual(summary.totalRequests);
    expect(latency.sampleCount).toBeGreaterThan(0);
    expect(latency.p95Ms).not.toBeNull();
    expect(routeStats.length).toBeGreaterThan(0);
    expect(buckets.reduce((total, bucket) => total + bucket.totalRequests, 0)).toBe(summary.totalRequests);
  });

  it("only accepts HTTPS upstreams", async () => {
    const r = await demoClient.register({ email: "a@b.co", displayName: "Ann", password: "a-long-password-1" });
    setSession({ mode: "demo", token: r.accessToken, user: r.user });
    const [app] = await demoClient.listApplications();
    await expect(demoClient.createUpstream(app!.id, { name: "x", baseUrl: "http://plain.example.com" })).rejects.toThrow(/HTTPS/);
  });
});
