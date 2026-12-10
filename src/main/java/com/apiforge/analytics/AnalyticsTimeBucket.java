package com.apiforge.analytics;

import java.time.Instant;

public record AnalyticsTimeBucket(
        Instant bucketStart,
        long totalRequests,
        long successfulRequests,
        long failedRequests,
        long interruptedRequests,
        long pendingRequests
) {
}
