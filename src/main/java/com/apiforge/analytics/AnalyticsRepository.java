package com.apiforge.analytics;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class AnalyticsRepository {

    private final JdbcTemplate jdbc;

    public AnalyticsRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public AnalyticsSummary summary(UUID applicationId, Instant from, Instant to) {
        return jdbc.queryForObject("""
                SELECT
                    COUNT(*) AS total_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 200 AND 399
                    ) AS successful_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 400 AND 599
                    ) AS failed_requests,
                    COUNT(*) FILTER (WHERE state = 'INTERRUPTED') AS interrupted_requests,
                    COUNT(*) FILTER (WHERE state = 'PENDING') AS pending_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 100 AND 199
                    ) AS unclassified_requests
                FROM usage_events
                WHERE application_id = ?
                  AND requested_at >= ?
                  AND requested_at < ?
                """, (rs, row) -> {
            long successful = rs.getLong("successful_requests");
            long failed = rs.getLong("failed_requests");
            long classified = successful + failed;
            double successRate = classified == 0 ? 0.0 : successful * 100.0 / classified;
            double errorRate = classified == 0 ? 0.0 : failed * 100.0 / classified;

            return new AnalyticsSummary(
                    rs.getLong("total_requests"),
                    successful,
                    failed,
                    rs.getLong("interrupted_requests"),
                    rs.getLong("pending_requests"),
                    rs.getLong("unclassified_requests"),
                    successRate,
                    errorRate,
                    from,
                    to
            );
        }, applicationId, Timestamp.from(from), Timestamp.from(to));
    }

    public AnalyticsLatency latency(UUID applicationId, Instant from, Instant to) {
        return jdbc.queryForObject("""
                SELECT
                    COUNT(duration_ms) AS sample_count,
                    AVG(duration_ms)::double precision AS average_ms,
                    percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms) AS p50_ms,
                    percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms,
                    percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99_ms
                FROM usage_events
                WHERE application_id = ?
                  AND requested_at >= ?
                  AND requested_at < ?
                  AND duration_ms IS NOT NULL
                """, (rs, row) -> new AnalyticsLatency(
                rs.getLong("sample_count"),
                nullableDouble(rs, "average_ms"),
                nullableDouble(rs, "p50_ms"),
                nullableDouble(rs, "p95_ms"),
                nullableDouble(rs, "p99_ms"),
                from,
                to
        ), applicationId, Timestamp.from(from), Timestamp.from(to));
    }

    public List<AnalyticsRoute> routes(UUID applicationId, Instant from, Instant to) {
        return jdbc.query("""
                SELECT
                    route_id,
                    route_key,
                    request_method,
                    COUNT(*) AS request_count,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 200 AND 399
                    ) AS successful_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 400 AND 599
                    ) AS failed_requests,
                    COUNT(*) FILTER (WHERE state = 'INTERRUPTED') AS interrupted_requests,
                    AVG(duration_ms)::double precision AS average_ms,
                    percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms
                FROM usage_events
                WHERE application_id = ?
                  AND requested_at >= ?
                  AND requested_at < ?
                GROUP BY route_id, route_key, request_method
                ORDER BY request_count DESC, route_key ASC, request_method ASC
                """, (rs, row) -> new AnalyticsRoute(
                rs.getObject("route_id", UUID.class),
                rs.getString("route_key"),
                rs.getString("request_method"),
                rs.getLong("request_count"),
                rs.getLong("successful_requests"),
                rs.getLong("failed_requests"),
                rs.getLong("interrupted_requests"),
                nullableDouble(rs, "average_ms"),
                nullableDouble(rs, "p95_ms")
        ), applicationId, Timestamp.from(from), Timestamp.from(to));
    }

    public List<AnalyticsTimeBucket> timeseries(
            UUID applicationId, Instant from, Instant to, String granularity) {
        return jdbc.query("""
                SELECT
                    date_trunc(?, requested_at AT TIME ZONE 'UTC')
                        AT TIME ZONE 'UTC' AS bucket_start,
                    COUNT(*) AS total_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 200 AND 399
                    ) AS successful_requests,
                    COUNT(*) FILTER (
                        WHERE response_status BETWEEN 400 AND 599
                    ) AS failed_requests,
                    COUNT(*) FILTER (WHERE state = 'INTERRUPTED') AS interrupted_requests,
                    COUNT(*) FILTER (WHERE state = 'PENDING') AS pending_requests
                FROM usage_events
                WHERE application_id = ?
                  AND requested_at >= ?
                  AND requested_at < ?
                GROUP BY bucket_start
                ORDER BY bucket_start ASC
                """, (rs, row) -> new AnalyticsTimeBucket(
                rs.getTimestamp("bucket_start").toInstant(),
                rs.getLong("total_requests"),
                rs.getLong("successful_requests"),
                rs.getLong("failed_requests"),
                rs.getLong("interrupted_requests"),
                rs.getLong("pending_requests")
        ), granularity, applicationId, Timestamp.from(from), Timestamp.from(to));
    }

    private static Double nullableDouble(ResultSet rs, String column) throws SQLException {
        double value = rs.getDouble(column);
        return rs.wasNull() ? null : value;
    }
}
