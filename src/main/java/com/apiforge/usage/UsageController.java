package com.apiforge.usage;

import com.apiforge.application.PlatformApplicationRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/applications/{applicationId}/usage")
public class UsageController {

    private final PlatformApplicationRepository applications;
    private final UsageService usage;
    private final UsageEventRepository events;

    public UsageController(PlatformApplicationRepository applications,
                           UsageService usage, UsageEventRepository events) {
        this.applications = applications;
        this.usage = usage;
        this.events = events;
    }

    @GetMapping
    public UsageSummary getSummary(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt) {
        requireOwner(applicationId, jwt);
        return usage.summary(applicationId);
    }

    @GetMapping("/events")
    public UsageEventsResponse getEvents(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        requireOwner(applicationId, jwt);
        if (page < 0 || size < 1 || size > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Page must be non-negative and size must be between 1 and 100");
        }

        Page<UsageEvent> result = events.findAllByApplicationIdOrderByRequestedAtDescIdDesc(
                applicationId, PageRequest.of(page, size));
        List<UsageEventResponse> content = result.getContent().stream()
                .map(UsageEventResponse::from).toList();
        return new UsageEventsResponse(content, result.getNumber(),
                result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    private void requireOwner(UUID applicationId, Jwt jwt) {
        UUID ownerId = UUID.fromString(jwt.getSubject());
        applications.findByIdAndOwnerUserId(applicationId, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Application not found"));
    }

    public record UsageEventResponse(
            UUID id, UUID apiKeyId, UUID routeId, String method, String routeKey,
            Instant requestedAt, String state, Integer responseStatus,
            Long durationMs, Instant completedAt) {
        static UsageEventResponse from(UsageEvent event) {
            return new UsageEventResponse(event.getId(), event.getApiKeyId(),
                    event.getRouteId(), event.getRequestMethod(), event.getRouteKey(),
                    event.getRequestedAt(), event.getState().name(),
                    event.getResponseStatus(), event.getDurationMs(), event.getCompletedAt());
        }
    }

    public record UsageEventsResponse(
            List<UsageEventResponse> content, int page, int size,
            long totalElements, int totalPages) { }
}
