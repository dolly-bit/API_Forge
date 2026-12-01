package com.apiforge.analytics;

import java.time.Instant;

public record AnalyticsLatency(
        long sampleCount,
        Double averageMs,
        Double p50Ms,
        Double p95Ms,
        Double p99Ms,
        Instant from,
        Instant to
) {
}
