package com.apiforge.integration;

import com.apiforge.apikey.ApiKey;
import com.apiforge.apikey.ApiKeyRepository;
import com.apiforge.application.ApplicationService;
import com.apiforge.application.PlatformApplication;
import com.apiforge.subscription.SubscriptionService;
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

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

@Testcontainers
@SpringBootTest
class UsageServiceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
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
    @Autowired SubscriptionService subscriptions;

    @Test
    void concurrentReservationsNeverExceedTheApplicationMonthlyQuota() throws Exception {
        jdbc.update("UPDATE plans SET monthly_request_limit = 10 WHERE code = 'FREE'");

        UUID ownerId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO platform_users (id, email, display_name, password_hash, role, status)
                VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')
                """, ownerId, ownerId + "@example.test", "Quota Test", "test-password-hash");

        PlatformApplication application = applications.create(
                ownerId, "Quota concurrency " + ownerId.toString().substring(0, 8), null);
        UUID applicationId = application.getId();

        ApiKey apiKey = apiKeys.save(new ApiKey(applicationId, "Integration key",
                "af_live_test", UUID.randomUUID().toString().replace("-", "").repeat(2), null));
        Upstream upstream = upstreams.save(new Upstream(
                applicationId, "Orders", "https://api.example.com/v1"));
        ApiRoute route = routes.save(new ApiRoute(
                applicationId, upstream.getId(), "orders", "GET", "/orders"));

        jdbc.update("""
                UPDATE subscriptions
                SET current_period_start =
                        (date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '1 month')::date,
                    current_period_end =
                        date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
                WHERE application_id = ?
                """, applicationId);

        int workers = 40;
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(workers);
        List<Future<QuotaReservation>> futures = new ArrayList<>();

        try {
            for (int i = 0; i < workers; i++) {
                futures.add(executor.submit(() -> {
                    ready.countDown();
                    start.await();
                    return usage.reserve(applicationId, apiKey.getId(), route.getId(),
                            "GET", "orders");
                }));
            }

            ready.await();
            start.countDown();

            int allowed = 0;
            int rejected = 0;
            for (Future<QuotaReservation> future : futures) {
                if (future.get().allowed()) allowed++;
                else rejected++;
            }

            assertEquals(10, allowed);
            assertEquals(30, rejected);
            Long consumed = jdbc.queryForObject("""
                    SELECT request_count FROM monthly_usage
                    WHERE application_id = ? AND period_start =
                        date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
                    """, Long.class, applicationId);
            Long eventCount = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM usage_events WHERE application_id = ?
                    """, Long.class, applicationId);

            assertNotNull(consumed);
            assertEquals(10L, consumed);
            assertEquals(10L, eventCount);

            LocalDate expectedPeriodStart = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
            LocalDate actualPeriodStart = jdbc.queryForObject("""
                    SELECT current_period_start FROM subscriptions WHERE application_id = ?
                    """, LocalDate.class, applicationId);
            LocalDate actualPeriodEnd = jdbc.queryForObject("""
                    SELECT current_period_end FROM subscriptions WHERE application_id = ?
                    """, LocalDate.class, applicationId);
            assertEquals(expectedPeriodStart, actualPeriodStart);
            assertEquals(expectedPeriodStart.plusMonths(1), actualPeriodEnd);
        } finally {
            executor.shutdownNow();
        }
    }
    @Test
    void administrativePlanChangeUpdatesQuotaAndRejectsAnUnsafeDowngrade() {
        jdbc.update("UPDATE plans SET monthly_request_limit = 10 WHERE code = 'FREE'");

        UUID ownerId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO platform_users (id, email, display_name, password_hash, role, status)
                VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')
                """, ownerId, ownerId + "@plan-change.example.test",
                "Plan Change Test", "test-password-hash");

        PlatformApplication application = applications.create(
                ownerId, "Plan change " + ownerId.toString().substring(0, 8), null);
        UUID applicationId = application.getId();
        ApiKey apiKey = apiKeys.save(new ApiKey(applicationId, "Plan test key",
                "af_live_test", UUID.randomUUID().toString().replace("-", "").repeat(2), null));
        Upstream upstream = upstreams.save(new Upstream(
                applicationId, "Orders", "https://api.example.com/v1"));
        ApiRoute route = routes.save(new ApiRoute(
                applicationId, upstream.getId(), "orders", "GET", "/orders"));

        QuotaReservation reservation = usage.reserve(applicationId, apiKey.getId(),
                route.getId(), "GET", "orders");
        assertTrue(reservation.allowed());

        subscriptions.assignPlan(applicationId, "PRO");
        Long upgradedLimit = jdbc.queryForObject("""
                SELECT quota_limit FROM monthly_usage
                WHERE application_id = ? AND period_start =
                    date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
                """, Long.class, applicationId);
        assertEquals(100000L, upgradedLimit);

        jdbc.update("""
                UPDATE monthly_usage SET request_count = 11
                WHERE application_id = ? AND period_start =
                    date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
                """, applicationId);

        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> subscriptions.assignPlan(applicationId, "FREE"));

        Long retainedLimit = jdbc.queryForObject("""
                SELECT quota_limit FROM monthly_usage
                WHERE application_id = ? AND period_start =
                    date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
                """, Long.class, applicationId);
        assertEquals(100000L, retainedLimit);
    }

}
