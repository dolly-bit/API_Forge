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

        Plan plan = plans.findByCodeAndActiveTrue(planCode.trim().toUpperCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Active plan not found"));

        Subscription subscription = subscriptions.findActiveForUpdate(
                        applicationId, SubscriptionStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Active subscription not found"));

        LocalDate periodStart = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
        LocalDate periodEnd = periodStart.plusMonths(1);

        Integer currentUsage = jdbc.query("""
                SELECT request_count
                FROM monthly_usage
                WHERE application_id = ? AND period_start = ?
                """, rs -> rs.next() ? rs.getInt(1) : null, applicationId, periodStart);

        if (currentUsage != null && currentUsage > plan.getMonthlyRequestLimit()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The new plan quota is below the application's requests already consumed this month");
        }

        jdbc.update("""
                UPDATE monthly_usage
                SET quota_limit = ?, updated_at = CURRENT_TIMESTAMP
                WHERE application_id = ? AND period_start = ?
                """, plan.getMonthlyRequestLimit(), applicationId, periodStart);

        subscription.changePlan(plan.getId());
        subscription.rollPeriod(periodStart, periodEnd);
        return subscription;
    }
}
