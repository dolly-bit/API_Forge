package com.apiforge.subscription;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/applications")
public class AdminSubscriptionController {

    private final SubscriptionService subscriptions;

    public AdminSubscriptionController(SubscriptionService subscriptions) {
        this.subscriptions = subscriptions;
    }

    @PutMapping("/{applicationId}/subscription/plan")
    @ResponseStatus(HttpStatus.OK)
    public PlanAssignmentResponse assignPlan(
            @PathVariable UUID applicationId,
            @Valid @RequestBody PlanAssignmentRequest request) {
        Subscription subscription = subscriptions.assignPlan(applicationId, request.planCode());
        return new PlanAssignmentResponse(subscription.getApplicationId(),
                subscription.getPlanId(), subscription.getStatus().name(),
                subscription.getCurrentPeriodStart(), subscription.getCurrentPeriodEnd());
    }

    public record PlanAssignmentRequest(
            @NotBlank @Size(max = 24) String planCode) { }

    public record PlanAssignmentResponse(
            UUID applicationId, UUID planId, String status,
            java.time.LocalDate periodStart, java.time.LocalDate periodEnd) { }
}
