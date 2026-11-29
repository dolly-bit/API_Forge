package com.apiforge.gateway;

import com.apiforge.apikey.ApiKeyService;
import com.apiforge.route.ApiRoute;
import com.apiforge.route.ApiRouteRepository;
import com.apiforge.route.RouteStatus;
import com.apiforge.upstream.Upstream;
import com.apiforge.upstream.UpstreamRepository;
import com.apiforge.upstream.UpstreamStatus;
import com.apiforge.usage.QuotaReservation;
import com.apiforge.usage.UsageService;
import jakarta.servlet.http.HttpServletRequest;
import org.apache.hc.client5.http.classic.methods.HttpUriRequestBase;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.io.entity.ByteArrayEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InterruptedIOException;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Set;

@Service
public class GatewayService {

    private static final Logger log = LoggerFactory.getLogger(GatewayService.class);
    private static final int MAX_REQUEST_BYTES = 1_048_576;
    private static final int MAX_RESPONSE_BYTES = 5_242_880;
    private static final Set<String> BLOCKED_REQUEST_HEADERS = Set.of(
            "host", "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
            "te", "trailer", "transfer-encoding", "upgrade", "content-length", "proxy-connection",
            "authorization", "cookie", "x-api-key", "forwarded");
    private static final Set<String> BLOCKED_RESPONSE_HEADERS = Set.of(
            "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
            "te", "trailer", "transfer-encoding", "upgrade", "content-length",
            "set-cookie");

    private final ApiKeyService apiKeys;
    private final ApiRouteRepository routes;
    private final UpstreamRepository upstreams;
    private final CloseableHttpClient httpClient;
    private final RedisRateLimiter rateLimiter;
    private final UsageService usage;

    public GatewayService(ApiKeyService apiKeys, ApiRouteRepository routes,
                          UpstreamRepository upstreams, CloseableHttpClient httpClient,
                          RedisRateLimiter rateLimiter, UsageService usage) {
        this.apiKeys = apiKeys;
        this.routes = routes;
        this.upstreams = upstreams;
        this.httpClient = httpClient;
        this.rateLimiter = rateLimiter;
        this.usage = usage;
    }

    public ResponseEntity<byte[]> forward(String routeKey, HttpServletRequest incoming) {
        String rawKey = incoming.getHeader("X-API-Key");
        var authenticated = apiKeys.authenticate(rawKey)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A valid X-API-Key is required"));

        String method = incoming.getMethod().toUpperCase(Locale.ROOT);
        ApiRoute route = routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                        authenticated.applicationId(), routeKey.toLowerCase(Locale.ROOT), method, RouteStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Active route not found"));

        Upstream upstream = upstreams.findByIdAndApplicationId(
                        route.getUpstreamId(), authenticated.applicationId())
                .filter(value -> value.getStatus() == UpstreamStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Active upstream not found"));

        final RateLimitDecision rateLimit;
        try {
            rateLimit = rateLimiter.check(authenticated.keyId(), route.getId());
        } catch (DataAccessException | IllegalStateException exception) {
            // Fail closed: a Redis outage must not silently disable gateway protection.
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Rate limiting is temporarily unavailable");
        }

        if (!rateLimit.allowed()) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .headers(rateLimitHeaders(rateLimit))
                    .body("{\"error\":\"rate_limit_exceeded\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }

        byte[] body = readRequestBody(incoming);
        URI target = buildTarget(upstream.getBaseUrl(), route.getUpstreamPathPrefix(), routeKey, incoming);
        HttpUriRequestBase outgoing = new HttpUriRequestBase(method, target);
        copyRequestHeaders(incoming, outgoing);

        if (body.length > 0 && allowsBody(method)) {
            String contentType = incoming.getContentType();
            outgoing.setEntity(new ByteArrayEntity(body,
                    contentType == null ? ContentType.APPLICATION_OCTET_STREAM : ContentType.parse(contentType)));
        }

        final QuotaReservation quota;
        try {
            quota = usage.reserve(authenticated.applicationId(), authenticated.keyId(),
                    route.getId(), method, route.getRouteKey());
        } catch (DataAccessException | IllegalStateException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Monthly usage accounting is temporarily unavailable");
        }

        if (!quota.allowed()) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .headers(quotaHeaders(quota))
                    .body("{\"error\":\"monthly_quota_exceeded\"}".getBytes(
                            java.nio.charset.StandardCharsets.UTF_8));
        }

        long startedAt = System.nanoTime();
        try {
            return httpClient.execute(outgoing, response -> {
                byte[] responseBody;
                if (response.getEntity() == null) {
                    responseBody = new byte[0];
                } else {
                    try (var stream = response.getEntity().getContent()) {
                        responseBody = stream.readNBytes(MAX_RESPONSE_BYTES + 1);
                    }
                    if (responseBody.length > MAX_RESPONSE_BYTES) {
                        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                                "Upstream response exceeded the configured limit");
                    }
                }

                HttpHeaders headers = new HttpHeaders();
                Set<String> responseBlocked = new java.util.HashSet<>(BLOCKED_RESPONSE_HEADERS);
                for (var connectionHeader : response.getHeaders("Connection")) {
                    for (String token : connectionHeader.getValue().split(",")) {
                        if (!token.isBlank()) responseBlocked.add(token.trim().toLowerCase(Locale.ROOT));
                    }
                }
                for (var header : response.getHeaders()) {
                    String name = header.getName();
                    if (!responseBlocked.contains(name.toLowerCase(Locale.ROOT))) {
                        headers.add(name, header.getValue());
                    }
                }
                headers.putAll(rateLimitHeaders(rateLimit));
                headers.putAll(quotaHeaders(quota));
                finishUsage(quota.eventId(), response.getCode(), elapsedMillis(startedAt), false);
                return ResponseEntity.status(response.getCode()).headers(headers).body(responseBody);
            });
        } catch (ResponseStatusException exception) {
            finishUsage(quota.eventId(), exception.getStatusCode().value(),
                    elapsedMillis(startedAt), false);
            throw exception;
        } catch (InterruptedIOException exception) {
            // Includes socket, connection-establishment, and connection-pool acquisition timeouts.
            finishUsage(quota.eventId(), HttpStatus.GATEWAY_TIMEOUT.value(),
                    elapsedMillis(startedAt), true);
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "Upstream request timed out");
        } catch (IOException | RuntimeException exception) {
            finishUsage(quota.eventId(), HttpStatus.BAD_GATEWAY.value(),
                    elapsedMillis(startedAt), true);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Upstream request failed");
        }
    }

    private HttpHeaders quotaHeaders(QuotaReservation decision) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Quota-Limit", Long.toString(decision.limit()));
        headers.set("X-Quota-Remaining", Long.toString(decision.remaining()));
        headers.set("X-Quota-Reset", Long.toString(
                Math.max(0, Duration.between(Instant.now(),
                        decision.resetsOn().atStartOfDay().toInstant(ZoneOffset.UTC)).getSeconds())));
        headers.set("X-Quota-Reset-Date", decision.resetsOn().toString());
        if (!decision.allowed()) {
            headers.set("Retry-After", headers.getFirst("X-Quota-Reset"));
            headers.setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
        }
        return headers;
    }

    private long elapsedMillis(long startedAt) {
        return Math.max(0, Duration.ofNanos(System.nanoTime() - startedAt).toMillis());
    }

    private void finishUsage(UUID eventId, int status, long durationMs, boolean interrupted) {
        try {
            usage.finish(eventId, status, durationMs, interrupted);
        } catch (RuntimeException exception) {
            // The reservation remains durable and the pending event can be reconciled later.
            log.error("Unable to finalize usage event {}", eventId, exception);
        }
    }

    private HttpHeaders rateLimitHeaders(RateLimitDecision decision) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("RateLimit-Limit", Long.toString(decision.limit()));
        headers.set("RateLimit-Remaining", Long.toString(decision.remaining()));
        headers.set("RateLimit-Reset", Long.toString(decision.resetAfterSeconds()));
        if (!decision.allowed()) {
            headers.set("Retry-After", Long.toString(decision.resetAfterSeconds()));
            headers.setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
        }
        return headers;
    }

    private byte[] readRequestBody(HttpServletRequest request) {
        try {
            if (request.getContentLengthLong() > MAX_REQUEST_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Request body exceeds 1 MiB");
            }
            byte[] body = request.getInputStream().readNBytes(MAX_REQUEST_BYTES + 1);
            if (body.length > MAX_REQUEST_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Request body exceeds 1 MiB");
            }
            return body;
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to read request body");
        }
    }

    private URI buildTarget(String baseUrl, String prefix, String routeKey, HttpServletRequest request) {
        String uri = request.getRequestURI();
        String context = request.getContextPath();
        String gatewayPrefix = context + "/gateway/" + routeKey;
        if (!uri.startsWith(gatewayPrefix)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid gateway path");
        }
        String suffix = uri.substring(gatewayPrefix.length());
        String lowerSuffix = suffix.toLowerCase(Locale.ROOT);
        boolean dotSegment = java.util.Arrays.stream(suffix.split("/", -1))
                .anyMatch(segment -> segment.equals(".") || segment.equals(".."));
        if (suffix.contains("\\") || lowerSuffix.contains("%2e")
                || lowerSuffix.contains("%2f") || lowerSuffix.contains("%5c")
                || lowerSuffix.contains("%25") || suffix.contains("//") || dotSegment) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsafe path encoding");
        }
        String target = baseUrl + prefix + suffix;
        if (request.getQueryString() != null && !request.getQueryString().isBlank()) {
            target += "?" + request.getQueryString();
        }
        try {
            URI parsed = URI.create(target);
            if (!parsed.isAbsolute() || !"https".equalsIgnoreCase(parsed.getScheme())
                    || parsed.getRawUserInfo() != null || parsed.getFragment() != null) {
                throw new IllegalArgumentException("Invalid target");
            }
            return parsed;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid gateway target");
        }
    }

    private void copyRequestHeaders(HttpServletRequest incoming, HttpUriRequestBase outgoing) {
        Set<String> blocked = new java.util.HashSet<>(BLOCKED_REQUEST_HEADERS);
        Enumeration<String> connectionHeaders = incoming.getHeaders("Connection");
        while (connectionHeaders != null && connectionHeaders.hasMoreElements()) {
            for (String token : connectionHeaders.nextElement().split(",")) {
                if (!token.isBlank()) blocked.add(token.trim().toLowerCase(Locale.ROOT));
            }
        }
        Enumeration<String> names = incoming.getHeaderNames();
        while (names != null && names.hasMoreElements()) {
            String name = names.nextElement();
            String lower = name.toLowerCase(Locale.ROOT);
            if (blocked.contains(lower) || lower.startsWith("x-forwarded-")) continue;
            Enumeration<String> values = incoming.getHeaders(name);
            while (values.hasMoreElements()) outgoing.addHeader(name, values.nextElement());
        }
    }

    private boolean allowsBody(String method) {
        return Set.of("POST", "PUT", "PATCH", "DELETE").contains(method);
    }
}
