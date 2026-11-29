package com.apiforge.subscription;

import com.apiforge.application.PlatformApplicationRepository;
import com.apiforge.plan.Plan;
import com.apiforge.plan.PlanRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/applications/{applicationId}/subscription")
public class SubscriptionController {

    private final PlatformApplicationRepository applications;
    private final SubscriptionRepository subscriptions;
    private final PlanRepository plans;

    public SubscriptionController(PlatformApplicationRepository applications,
                                  SubscriptionRepository subscriptions,
                                  PlanRepository plans) {
        this.applications = applications;
        this.subscriptions = subscriptions;
        this.plans = plans;
    }

    @GetMapping
    public SubscriptionResponse get(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = UUID.fromString(jwt.getSubject());
        applications.findByIdAndOwnerUserId(applicationId, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Application not found"));

        Subscription subscription = subscriptions.findByApplicationIdAndStatus(
                        applicationId, SubscriptionStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Active subscription not found"));
        Plan plan = plans.findById(subscription.getPlanId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE, "Subscription plan is unavailable"));

        LocalDate periodStart = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
        return new SubscriptionResponse(subscription.getId(), applicationId,
                plan.getCode(), plan.getName(), plan.getMonthlyRequestLimit(),
                subscription.getStatus().name(), periodStart, periodStart.plusMonths(1));
    }

    public record SubscriptionResponse(
            UUID id, UUID applicationId, String planCode, String planName,
            long monthlyRequestLimit, String status,
            LocalDate periodStart, LocalDate periodEnd) { }
}
