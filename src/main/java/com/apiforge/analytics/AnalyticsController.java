package com.apiforge.analytics;

import com.apiforge.application.PlatformApplicationRepository;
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
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/applications/{applicationId}/analytics")
public class AnalyticsController {

    private final PlatformApplicationRepository applications;
    private final AnalyticsService analytics;

    public AnalyticsController(PlatformApplicationRepository applications,
                                AnalyticsService analytics) {
        this.applications = applications;
        this.analytics = analytics;
    }

    @GetMapping("/summary")
    public AnalyticsSummary summary(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam Instant from,
            @RequestParam Instant to) {
        requireOwner(applicationId, jwt);
        return analytics.summary(applicationId, from, to);
    }

    @GetMapping("/latency")
    public AnalyticsLatency latency(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam Instant from,
            @RequestParam Instant to) {
        requireOwner(applicationId, jwt);
        return analytics.latency(applicationId, from, to);
    }

    @GetMapping("/routes")
    public List<AnalyticsRoute> routes(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam Instant from,
            @RequestParam Instant to) {
        requireOwner(applicationId, jwt);
        return analytics.routes(applicationId, from, to);
    }

    @GetMapping("/timeseries")
    public List<AnalyticsTimeBucket> timeseries(
            @PathVariable UUID applicationId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam Instant from,
            @RequestParam Instant to,
            @RequestParam(defaultValue = "day") String granularity) {
        requireOwner(applicationId, jwt);
        return analytics.timeseries(applicationId, from, to, granularity);
    }

    private void requireOwner(UUID applicationId, Jwt jwt) {
        UUID ownerId = UUID.fromString(jwt.getSubject());
        applications.findByIdAndOwnerUserId(applicationId, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Application not found"));
    }
}
