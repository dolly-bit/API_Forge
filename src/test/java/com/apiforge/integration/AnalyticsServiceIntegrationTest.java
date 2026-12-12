package com.apiforge.integration;

import com.apiforge.apikey.ApiKey;
import com.apiforge.apikey.ApiKeyRepository;
import com.apiforge.application.ApplicationService;
import com.apiforge.application.PlatformApplication;
import com.apiforge.analytics.AnalyticsLatency;
import com.apiforge.analytics.AnalyticsRoute;
import com.apiforge.analytics.AnalyticsService;
import com.apiforge.analytics.AnalyticsSummary;
import com.apiforge.analytics.AnalyticsTimeBucket;
import com.apiforge.route.ApiRoute;
import com.apiforge.route.ApiRouteRepository;
import com.apiforge.upstream.Upstream;
import com.apiforge.upstream.UpstreamRepository;
import com.apiforge.usage.QuotaReservation;
import com.apiforge.usage.UsageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Testcontainers
@SpringBootTest
class AnalyticsServiceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        // Flyway has an explicit URL, so override it separately for Testcontainers.
        registry.add("spring.flyway.url", POSTGRES::getJdbcUrl);
        registry.add("spring.flyway.user", POSTGRES::getUsername);
        registry.add("spring.flyway.password", POSTGRES::getPassword);
        registry.add("security.jwt.secret",
                () -> "integration-test-secret-with-at-least-32-bytes");
        registry.add("management.health.redis.enabled", () -> "false");
        registry.add("spring.data.redis.repositories.enabled", () -> "false");
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired ApplicationService applications;
    @Autowired ApiKeyRepository apiKeys;
    @Autowired UpstreamRepository upstreams;
    @Autowired ApiRouteRepository routes;
    @Autowired UsageService usage;
    @Autowired AnalyticsService analytics;

    @Test
    void aggregatesOutcomesLatencyRoutesAndUtcTimeBuckets() {
        UUID ownerId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO platform_users (id, email, display_name, password_hash, role, status)
                VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')
                """, ownerId, ownerId + "@analytics.example.test",
                "Analytics Test", "test-password-hash");

        PlatformApplication application = applications.create(
                ownerId, "Analytics " + ownerId.toString().substring(0, 8), null);
        UUID applicationId = application.getId();

        ApiKey apiKey = apiKeys.save(new ApiKey(applicationId, "Analytics key",
                "af_live_test", UUID.randomUUID().toString().replace("-", "").repeat(2), null));
        Upstream upstream = upstreams.save(new Upstream(
                applicationId, "Orders", "https://api.example.com/v1"));
        ApiRoute route = routes.save(new ApiRoute(
                applicationId, upstream.getId(), "orders", "GET", "/orders"));

        QuotaReservation success = reserve(applicationId, apiKey.getId(), route.getId());
        QuotaReservation failure = reserve(applicationId, apiKey.getId(), route.getId());
        QuotaReservation interrupted = reserve(applicationId, apiKey.getId(), route.getId());
        QuotaReservation pending = reserve(applicationId, apiKey.getId(), route.getId());

        usage.finish(success.eventId(), 200, 120, false);
        usage.finish(failure.eventId(), 404, 300, false);
        usage.finish(interrupted.eventId(), 504, 600, true);

        Instant from = Instant.now().minusSeconds(86_400);
        Instant to = Instant.now().plusSeconds(5);

        AnalyticsSummary summary = analytics.summary(applicationId, from, to);
        assertEquals(4, summary.totalRequests());
        assertEquals(1, summary.successfulRequests());
        assertEquals(2, summary.failedRequests());
        assertEquals(1, summary.interruptedRequests());
        assertEquals(1, summary.pendingRequests());
        assertEquals(0, summary.unclassifiedRequests());
        assertEquals(100.0 / 3.0, summary.successRatePercent(), 0.0001);
        assertEquals(200.0 / 3.0, summary.errorRatePercent(), 0.0001);

        AnalyticsLatency latency = analytics.latency(applicationId, from, to);
        assertEquals(3, latency.sampleCount());
        assertEquals(340.0, latency.averageMs(), 0.0001);
        assertEquals(300.0, latency.p50Ms(), 0.0001);
        assertEquals(570.0, latency.p95Ms(), 0.0001);
        assertEquals(594.0, latency.p99Ms(), 0.0001);

        List<AnalyticsRoute> routeStats = analytics.routes(applicationId, from, to);
        assertEquals(1, routeStats.size());
        assertEquals(route.getId(), routeStats.getFirst().routeId());
        assertEquals(4, routeStats.getFirst().requestCount());
        assertEquals(1, routeStats.getFirst().successfulRequests());
        assertEquals(2, routeStats.getFirst().failedRequests());
        assertEquals(1, routeStats.getFirst().interruptedRequests());
        assertEquals(340.0, routeStats.getFirst().averageMs(), 0.0001);
        assertEquals(570.0, routeStats.getFirst().p95Ms(), 0.0001);

        List<AnalyticsTimeBucket> buckets =
                analytics.timeseries(applicationId, from, to, "day");
        assertEquals(1, buckets.size());
        assertEquals(4, buckets.getFirst().totalRequests());
        assertEquals(1, buckets.getFirst().successfulRequests());
        assertEquals(2, buckets.getFirst().failedRequests());
        assertEquals(1, buckets.getFirst().interruptedRequests());
        assertEquals(1, buckets.getFirst().pendingRequests());
        assertNotNull(buckets.getFirst().bucketStart());

        assertThrows(ResponseStatusException.class,
                () -> analytics.timeseries(applicationId, from, to, "month"));
    }

    @Test
    void emptyLatencyWindowReturnsNullPercentiles() {
        UUID ownerId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO platform_users (id, email, display_name, password_hash, role, status)
                VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')
                """, ownerId, ownerId + "@empty-analytics.example.test",
                "Empty Analytics Test", "test-password-hash");

        PlatformApplication application = applications.create(
                ownerId, "Empty analytics " + ownerId.toString().substring(0, 8), null);

        Instant from = Instant.now().minusSeconds(86_400);
        Instant to = Instant.now();

        AnalyticsLatency latency = analytics.latency(application.getId(), from, to);
        assertEquals(0, latency.sampleCount());
        assertNull(latency.averageMs());
        assertNull(latency.p50Ms());
        assertNull(latency.p95Ms());
        assertNull(latency.p99Ms());
    }

    private QuotaReservation reserve(UUID applicationId, UUID apiKeyId, UUID routeId) {
        QuotaReservation reservation = usage.reserve(
                applicationId, apiKeyId, routeId, "GET", "orders");
        assertTrue(reservation.allowed());
        return reservation;
    }
}
