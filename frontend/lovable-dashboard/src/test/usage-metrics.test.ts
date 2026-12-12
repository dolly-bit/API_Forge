import { describe, expect, it } from "vitest";
import type { UsageEvent } from "@/lib/api";
import { deriveUsageMetrics } from "@/components/forge/app/UsagePanel";

function event(overrides: Partial<UsageEvent> = {}): UsageEvent {
  return {
    id: "event-1",
    apiKeyId: "key-1",
    routeId: "route-1",
    method: "GET",
    routeKey: "forecast",
    requestedAt: "2026-12-12T10:00:00Z",
    state: "COMPLETED",
    responseStatus: 200,
    durationMs: 100,
    completedAt: "2026-12-12T10:00:00Z",
    ...overrides,
  };
}

describe("deriveUsageMetrics", () => {
  it("excludes pending events from success rate, error rate, latency, and chart counts", () => {
    const metrics = deriveUsageMetrics([
      event({ id: "success", responseStatus: 200, durationMs: 100 }),
      event({ id: "error", responseStatus: 502, durationMs: 300 }),
      event({ id: "pending", state: "PENDING", responseStatus: null, durationMs: null }),
    ]);

    expect(metrics.completedCount).toBe(2);
    expect(metrics.errorRate).toBe(50);
    expect(metrics.averageLatencyMs).toBe(200);
    expect(metrics.series).toEqual([{ day: "12-12", ok: 1, err: 1 }]);
  });

  it("returns zeroed metrics when there are no completed events", () => {
    const metrics = deriveUsageMetrics([
      event({ state: "PENDING", responseStatus: null, durationMs: null }),
    ]);

    expect(metrics).toEqual({
      series: [],
      errorRate: 0,
      averageLatencyMs: 0,
      completedCount: 0,
    });
  });
});
