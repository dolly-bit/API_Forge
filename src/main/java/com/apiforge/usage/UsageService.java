package com.apiforge.usage;

import com.apiforge.plan.Plan;
import com.apiforge.plan.PlanRepository;
import com.apiforge.subscription.Subscription;
import com.apiforge.subscription.SubscriptionRepository;
import com.apiforge.subscription.SubscriptionStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class UsageService {

    private final JdbcTemplate jdbc;
    private final SubscriptionRepository subscriptions;
    private final PlanRepository plans;
    private final UsageEventRepository events;

    public UsageService(JdbcTemplate jdbc, SubscriptionRepository subscriptions,
                        PlanRepository plans, UsageEventRepository events) {
        this.jdbc = jdbc;
        this.subscriptions = subscriptions;
        this.plans = plans;
        this.events = events;
    }

    /**
     * Atomically reserves one request from the application's UTC calendar-month quota.
     * The counter update and event insert share one PostgreSQL transaction.
     */
    @Transactional
    public QuotaReservation reserve(UUID applicationId, UUID apiKeyId, UUID routeId,
                                    String method, String routeKey) {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate periodStart = today.withDayOfMonth(1);
        LocalDate periodEnd = periodStart.plusMonths(1);

        Subscription subscription = subscriptions.findByApplicationIdAndStatus(
                        applicationId, SubscriptionStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE, "Application subscription is unavailable"));

        Plan plan = plans.findById(subscription.getPlanId())
                .filter(Plan::isActive)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE, "Application plan is unavailable"));

        if (!periodStart.equals(subscription.getCurrentPeriodStart())
                || !periodEnd.equals(subscription.getCurrentPeriodEnd())) {
            // Update only the period columns so a concurrent ADMIN plan change
            // cannot be overwritten by a stale managed subscription entity.
            jdbc.update("""
                    UPDATE subscriptions
                    SET current_period_start = ?, current_period_end = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND current_period_start <> ?
                    """, periodStart, periodEnd, subscription.getId(), periodStart);
        }

        jdbc.update("""
                INSERT INTO monthly_usage (
                    id, application_id, period_start, request_count, quota_limit
                )
                VALUES (?, ?, ?, 0, ?)
                ON CONFLICT (application_id, period_start) DO NOTHING
                """, UUID.randomUUID(), applicationId, periodStart, plan.getMonthlyRequestLimit());

        List<Counter> updated = jdbc.query("""
                UPDATE monthly_usage
                SET request_count = request_count + 1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE application_id = ?
                  AND period_start = ?
                  AND request_count < quota_limit
                RETURNING request_count, quota_limit
                """, (rs, row) -> new Counter(rs.getLong("request_count"),
                rs.getLong("quota_limit")), applicationId, periodStart);

        if (updated.isEmpty()) {
            Counter current = jdbc.queryForObject("""
                    SELECT request_count, quota_limit
                    FROM monthly_usage
                    WHERE application_id = ? AND period_start = ?
                    """, (rs, row) -> new Counter(rs.getLong("request_count"),
                    rs.getLong("quota_limit")), applicationId, periodStart);
            return new QuotaReservation(false, current.limit(), 0, periodEnd, null);
        }

        Counter counter = updated.getFirst();
        UsageEvent event = events.save(new UsageEvent(applicationId, apiKeyId, routeId,
                periodStart, method, routeKey));
        return new QuotaReservation(true, counter.limit(),
                Math.max(0, counter.limit() - counter.consumed()), periodEnd, event.getId());
    }

    @Transactional
    public void finish(UUID eventId, int responseStatus, long durationMs, boolean interrupted) {
        UsageEventState terminalState = interrupted
                ? UsageEventState.INTERRUPTED
                : UsageEventState.COMPLETED;

        // Compete atomically with the reconciler: only one transition may move
        // an event out of PENDING. A late gateway completion must not overwrite UNKNOWN.
        int updated = jdbc.update("""
                UPDATE usage_events
                SET state = ?,
                    response_status = ?,
                    duration_ms = ?,
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
                  AND state = 'PENDING'
                """, terminalState.name(), responseStatus, Math.max(0, durationMs), eventId);

        if (updated == 0 && !events.existsById(eventId)) {
            throw new IllegalStateException("Usage event disappeared before completion");
        }
    }

    @Transactional(readOnly = true)
    public UsageSummary summary(UUID applicationId) {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate periodStart = today.withDayOfMonth(1);
        LocalDate periodEnd = periodStart.plusMonths(1);

        List<Counter> counters = jdbc.query("""
                SELECT request_count, quota_limit
                FROM monthly_usage
                WHERE application_id = ? AND period_start = ?
                """, (rs, row) -> new Counter(rs.getLong("request_count"),
                rs.getLong("quota_limit")), applicationId, periodStart);

        long consumed;
        long limit;
        if (counters.isEmpty()) {
            Subscription subscription = subscriptions.findByApplicationIdAndStatus(
                            applicationId, SubscriptionStatus.ACTIVE)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND, "Application subscription not found"));
            Plan plan = plans.findById(subscription.getPlanId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.SERVICE_UNAVAILABLE, "Application plan is unavailable"));
            consumed = 0;
            limit = plan.getMonthlyRequestLimit();
        } else {
            consumed = counters.getFirst().consumed();
            limit = counters.getFirst().limit();
        }

        return new UsageSummary(consumed, limit, Math.max(0, limit - consumed),
                periodStart, periodEnd);
    }

    private record Counter(long consumed, long limit) { }
}
