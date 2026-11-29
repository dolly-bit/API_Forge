package com.apiforge.application;

import com.apiforge.plan.Plan;
import com.apiforge.plan.PlanRepository;
import com.apiforge.subscription.Subscription;
import com.apiforge.subscription.SubscriptionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class ApplicationService {

    private final PlatformApplicationRepository applications;
    private final PlanRepository plans;
    private final SubscriptionRepository subscriptions;

    public ApplicationService(PlatformApplicationRepository applications,
                              PlanRepository plans,
                              SubscriptionRepository subscriptions) {
        this.applications = applications;
        this.plans = plans;
        this.subscriptions = subscriptions;
    }

    @Transactional
    public PlatformApplication create(UUID ownerId, String name, String description) {
        Plan freePlan = plans.findByCodeAndActiveTrue("FREE")
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE, "Default Free plan is unavailable"));

        PlatformApplication application = applications.save(
                new PlatformApplication(ownerId, name.trim(), description));

        LocalDate periodStart = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
        subscriptions.save(new Subscription(application.getId(), freePlan.getId(),
                periodStart, periodStart.plusMonths(1)));
        return application;
    }

    @Transactional(readOnly = true)
    public List<PlatformApplication> list(UUID ownerId) {
        return applications.findAllByOwnerUserIdOrderByCreatedAtDesc(ownerId);
    }
}
