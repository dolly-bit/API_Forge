package com.apiforge.usage;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "usage_events")
public class UsageEvent {

    @Id
    private UUID id;

    @Column(name = "application_id", nullable = false)
    private UUID applicationId;

    @Column(name = "api_key_id", nullable = false)
    private UUID apiKeyId;

    @Column(name = "route_id", nullable = false)
    private UUID routeId;

    @Column(name = "period_start", nullable = false)
    private LocalDate periodStart;

    @Column(name = "request_method", nullable = false, length = 10)
    private String requestMethod;

    @Column(name = "route_key", nullable = false, length = 63)
    private String routeKey;

    @Column(name = "requested_at", nullable = false, updatable = false)
    private Instant requestedAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UsageEventState state = UsageEventState.PENDING;

    @Column(name = "response_status")
    private Integer responseStatus;

    @Column(name = "duration_ms")
    private Long durationMs;

    @Column(name = "completed_at")
    private Instant completedAt;

    protected UsageEvent() { }

    public UsageEvent(UUID applicationId, UUID apiKeyId, UUID routeId,
                      LocalDate periodStart, String requestMethod, String routeKey) {
        this.id = UUID.randomUUID();
        this.applicationId = applicationId;
        this.apiKeyId = apiKeyId;
        this.routeId = routeId;
        this.periodStart = periodStart;
        this.requestMethod = requestMethod;
        this.routeKey = routeKey;
    }

    public void complete(int responseStatus, long durationMs, boolean interrupted) {
        this.state = interrupted ? UsageEventState.INTERRUPTED : UsageEventState.COMPLETED;
        this.responseStatus = responseStatus;
        this.durationMs = Math.max(0, durationMs);
        this.completedAt = Instant.now();
    }

    @PrePersist
    void onCreate() {
        if (requestedAt == null) requestedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getApplicationId() { return applicationId; }
    public UUID getApiKeyId() { return apiKeyId; }
    public UUID getRouteId() { return routeId; }
    public LocalDate getPeriodStart() { return periodStart; }
    public String getRequestMethod() { return requestMethod; }
    public String getRouteKey() { return routeKey; }
    public Instant getRequestedAt() { return requestedAt; }
    public UsageEventState getState() { return state; }
    public Integer getResponseStatus() { return responseStatus; }
    public Long getDurationMs() { return durationMs; }
    public Instant getCompletedAt() { return completedAt; }
}
