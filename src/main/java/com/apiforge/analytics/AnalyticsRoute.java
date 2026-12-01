package com.apiforge.analytics;

import java.util.UUID;

public record AnalyticsRoute(
        UUID routeId,
        String routeKey,
        String method,
        long requestCount,
        long successfulRequests,
        long failedRequests,
        long interruptedRequests,
        Double averageMs,
        Double p95Ms
) {
}
