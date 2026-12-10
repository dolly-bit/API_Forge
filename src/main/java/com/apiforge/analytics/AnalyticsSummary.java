package com.apiforge.analytics;

import java.time.Instant;

public record AnalyticsSummary(
        long totalRequests,
        long successfulRequests,
        long failedRequests,
        long interruptedRequests,
        long pendingRequests,
        long unclassifiedRequests,
        double successRatePercent,
        double errorRatePercent,
        Instant from,
        Instant to
) {
}
