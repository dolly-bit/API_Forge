package com.apiforge.subscription;

import com.apiforge.application.PlatformApplicationRepository;
import com.apiforge.plan.Plan;
import com.apiforge.plan.PlanRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.Locale;

@Service
public class SubscriptionService {

    private final PlatformApplicationRepository applications;
    private final SubscriptionRepository subscriptions;
    private final PlanRepository plans;
    private final JdbcTemplate jdbc;

    public SubscriptionService(PlatformApplicationRepository applications,
                               SubscriptionRepository subscriptions,
                               PlanRepository plans,
                               JdbcTemplate jdbc) {
        this.applications = applications;
        this.subscriptions = subscriptions;
        this.plans = plans;
        this.jdbc = jdbc;
    }

    @Transactional
    public Subscription assignPlan(UUID applicationId, String planCode) {
        applications.findById(applicationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Application not found"));

        Plan plan = plans.findByCodeAndActiveTrue(planCode.trim().toUpperCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Active plan not found"));

        Subscription subscription = subscriptions.findActiveForUpdate(
                        applicationId, SubscriptionStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Active subscription not found"));

        LocalDate periodStart = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
        LocalDate periodEnd = periodStart.plusMonths(1);

        // Ensure a usage row exists before changing the plan. This makes the plan
        // update race safely with first-use quota initialization in UsageService.
        jdbc.update("""
                INSERT INTO monthly_usage (
                    id, application_id, period_start, request_count, quota_limit
                )
                VALUES (?, ?, ?, 0, ?)
                ON CONFLICT (application_id, period_start) DO NOTHING
                """, UUID.randomUUID(), applicationId, periodStart, plan.getMonthlyRequestLimit());

        int updated = jdbc.update("""
                UPDATE monthly_usage
                SET quota_limit = ?, updated_at = CURRENT_TIMESTAMP
                WHERE application_id = ?
                  AND period_start = ?
                  AND request_count <= ?
                """, plan.getMonthlyRequestLimit(), applicationId, periodStart,
                plan.getMonthlyRequestLimit());

        if (updated != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The new plan quota is below the application's requests already consumed this month");
        }

        subscription.changePlan(plan.getId());
        subscription.rollPeriod(periodStart, periodEnd);
        return subscription;
    }
}
