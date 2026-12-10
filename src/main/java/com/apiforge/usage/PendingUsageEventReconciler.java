package com.apiforge.usage;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;

/**
 * Converts abandoned PENDING events into UNKNOWN after a safety interval.
 *
 * A process crash may happen after an upstream request was sent, so the
 * original response cannot safely be reconstructed. UNKNOWN is terminal and
 * preserves the durable quota reservation without fabricating a status code.
 * SKIP LOCKED permits multiple application instances to run this worker.
 */
@Component
public class PendingUsageEventReconciler {

    private final JdbcTemplate jdbc;
    private final MeterRegistry meters;
    private final Duration staleAfter;
    private final int batchSize;

    public PendingUsageEventReconciler(
            JdbcTemplate jdbc,
            MeterRegistry meters,
            @Value("${apiforge.usage.reconciliation.stale-after:PT5M}") Duration staleAfter,
            @Value("${apiforge.usage.reconciliation.batch-size:100}") int batchSize) {
        if (staleAfter.isNegative() || staleAfter.isZero()) {
            throw new IllegalArgumentException("Usage reconciliation stale-after must be positive");
        }
        if (batchSize < 1 || batchSize > 1000) {
            throw new IllegalArgumentException("Usage reconciliation batch-size must be between 1 and 1000");
        }
        this.jdbc = jdbc;
        this.meters = meters;
        this.staleAfter = staleAfter;
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelayString = "${apiforge.usage.reconciliation.interval:PT1M}")
    public void reconcileStaleEvents() {
        Instant cutoff = Instant.now().minus(staleAfter);
        int reconciled = jdbc.update("""
                WITH stale AS (
                    SELECT id
                    FROM usage_events
                    WHERE state = 'PENDING'
                      AND requested_at < ?
                    ORDER BY requested_at
                    LIMIT ?
                    FOR UPDATE SKIP LOCKED
                )
                UPDATE usage_events event
                SET state = 'UNKNOWN',
                    completed_at = CURRENT_TIMESTAMP
                WHERE event.id IN (SELECT id FROM stale)
                """, Timestamp.from(cutoff), batchSize);
        if (reconciled > 0) {
            meters.counter("apiforge.usage.events.reconciled",
                    "outcome", "unknown").increment(reconciled);
        }
    }
}
