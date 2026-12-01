package com.apiforge.analytics;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@Transactional(readOnly = true)
public class AnalyticsService {

    private static final Duration MAX_WINDOW = Duration.ofDays(366);

    private final AnalyticsRepository analytics;

    public AnalyticsService(AnalyticsRepository analytics) {
        this.analytics = analytics;
    }

    public AnalyticsSummary summary(UUID applicationId, Instant from, Instant to) {
        validateWindow(from, to);
        return analytics.summary(applicationId, from, to);
    }

    public AnalyticsLatency latency(UUID applicationId, Instant from, Instant to) {
        validateWindow(from, to);
        return analytics.latency(applicationId, from, to);
    }

    public List<AnalyticsRoute> routes(UUID applicationId, Instant from, Instant to) {
        validateWindow(from, to);
        return analytics.routes(applicationId, from, to);
    }

    public List<AnalyticsTimeBucket> timeseries(
            UUID applicationId, Instant from, Instant to, String granularity) {
        validateWindow(from, to);
        if (!"hour".equals(granularity) && !"day".equals(granularity)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Granularity must be 'hour' or 'day'");
        }
        return analytics.timeseries(applicationId, from, to, granularity);
    }

    private void validateWindow(Instant from, Instant to) {
        if (from == null || to == null || !from.isBefore(to)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "'from' must be earlier than 'to'");
        }
        if (Duration.between(from, to).compareTo(MAX_WINDOW) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Analytics time window cannot exceed 366 days");
        }
    }
}
