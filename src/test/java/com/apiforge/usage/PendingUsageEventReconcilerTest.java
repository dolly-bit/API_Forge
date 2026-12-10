package com.apiforge.usage;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PendingUsageEventReconcilerTest {

    @Test
    void reconciliationUsesBoundedSkipLockedBatchAndRecordsMetric() {
        JdbcTemplate jdbc = new JdbcTemplate() {
            @Override
            public int update(String sql, Object... args) {
                assertTrue(sql.contains("FOR UPDATE SKIP LOCKED"));
                assertTrue(sql.contains("LIMIT ?"));
                assertEquals(2, args.length);
                assertTrue(args[0] instanceof Timestamp);
                assertEquals(25, args[1]);
                return 3;
            }
        };
        SimpleMeterRegistry meters = new SimpleMeterRegistry();
        PendingUsageEventReconciler reconciler = new PendingUsageEventReconciler(
                jdbc, meters, Duration.ofMinutes(5), 25);

        reconciler.reconcileStaleEvents();

        assertEquals(3.0, meters.get("apiforge.usage.events.reconciled")
                .tag("outcome", "unknown").counter().count());
    }

    @Test
    void zeroRowsDoesNotCreateAReconciliationMetric() {
        JdbcTemplate jdbc = new JdbcTemplate() {
            @Override
            public int update(String sql, Object... args) {
                return 0;
            }
        };
        SimpleMeterRegistry meters = new SimpleMeterRegistry();
        PendingUsageEventReconciler reconciler = new PendingUsageEventReconciler(
                jdbc, meters, Duration.ofMinutes(5), 25);

        reconciler.reconcileStaleEvents();

        assertEquals(0, meters.getMeters().size());
    }

    @Test
    void rejectsUnsafeBatchConfiguration() {
        JdbcTemplate jdbc = new JdbcTemplate();
        SimpleMeterRegistry meters = new SimpleMeterRegistry();

        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                () -> new PendingUsageEventReconciler(jdbc, meters,
                        Duration.ofSeconds(0), 25));
        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                () -> new PendingUsageEventReconciler(jdbc, meters,
                        Duration.ofMinutes(5), 0));
    }
}
