package com.apiforge.gateway;

import com.apiforge.apikey.ApiKeyService;
import com.apiforge.route.ApiRoute;
import com.apiforge.route.ApiRouteRepository;
import com.apiforge.route.RouteStatus;
import com.apiforge.usage.QuotaReservation;
import com.apiforge.usage.UsageService;
import com.apiforge.upstream.UpstreamRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.io.HttpClientResponseHandler;
import org.apache.hc.core5.http.io.entity.StringEntity;
import org.apache.hc.core5.http.message.BasicClassicHttpResponse;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.apache.hc.client5.http.classic.methods.HttpUriRequestBase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.any;

@ExtendWith(MockitoExtension.class)
class GatewayServiceTest {

    @Mock ApiKeyService apiKeys;
    @Mock ApiRouteRepository routes;
    @Mock UpstreamRepository upstreams;
    @Mock CloseableHttpClient httpClient;
    @Mock RedisRateLimiter rateLimiter;
    @Mock UsageService usage;
    @Mock HttpServletRequest request;

    @InjectMocks GatewayService gateway;

    @BeforeEach
    void allowRequestsByDefault() {
        lenient().when(rateLimiter.check(any(UUID.class), any(UUID.class)))
                .thenReturn(new RateLimitDecision(true, 60, 59, 60));
        lenient().when(usage.reserve(any(UUID.class), any(UUID.class), any(UUID.class),
                        anyString(), anyString()))
                .thenAnswer(invocation -> new QuotaReservation(true, 10000, 9999,
                        LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1).plusMonths(1),
                        UUID.randomUUID()));
    }

    @Test
    void rejectsMissingOrInvalidApiKeyBeforeRouteLookup() {
        when(request.getHeader("X-API-Key")).thenReturn("invalid");
        when(apiKeys.authenticate("invalid")).thenReturn(Optional.empty());

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", request));

        assertEquals(HttpStatus.UNAUTHORIZED, error.getStatusCode());
        verifyNoInteractions(routes, upstreams, httpClient);
    }

    @Test
    void requiresAnActiveRouteWithinTheAuthenticatedApplicationsScope() {
        UUID applicationId = UUID.randomUUID();
        when(request.getHeader("X-API-Key")).thenReturn("af_live_test");
        when(request.getMethod()).thenReturn("GET");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.empty());

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", request));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
        verifyNoInteractions(upstreams, httpClient);
    }

    @Test
    void refusesToForwardWhenTheConfiguredUpstreamIsDisabledOrMissing() {
        UUID applicationId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(request.getHeader("X-API-Key")).thenReturn("af_live_test");
        when(request.getMethod()).thenReturn("GET");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId)).thenReturn(Optional.empty());

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", request));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
        verifyNoInteractions(httpClient);
    }
    @Test
    void forwardsOnlyToTheResolvedUpstreamAndStripsPlatformCredentials() throws Exception {
        UUID applicationId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.setQueryString("page=2");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.addHeader("Authorization", "Bearer must-not-leak");
        incoming.addHeader("Connection", "X-Client-Internal");
        incoming.addHeader("X-Client-Internal", "must-not-forward");
        incoming.addHeader("Accept", "application/json");
        incoming.setContent(new byte[0]);

        when(httpClient.execute(any(HttpUriRequestBase.class),
                any(HttpClientResponseHandler.class))).thenAnswer(invocation -> {
            HttpClientResponseHandler<ResponseEntity<byte[]>> handler = invocation.getArgument(1);
            BasicClassicHttpResponse upstreamResponse = new BasicClassicHttpResponse(200);
            upstreamResponse.setEntity(new StringEntity("upstream-ok", ContentType.TEXT_PLAIN));
            upstreamResponse.addHeader("Connection", "X-Upstream-Internal");
            upstreamResponse.addHeader("X-Upstream-Internal", "must-not-leak");
            upstreamResponse.addHeader("X-Public", "visible");
            return handler.handleResponse(upstreamResponse);
        });

        ResponseEntity<byte[]> response = gateway.forward("orders", incoming);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("upstream-ok", new String(response.getBody(), java.nio.charset.StandardCharsets.UTF_8));
        assertEquals("visible", response.getHeaders().getFirst("X-Public"));
        assertEquals("60", response.getHeaders().getFirst("RateLimit-Limit"));
        assertEquals("59", response.getHeaders().getFirst("RateLimit-Remaining"));
        org.junit.jupiter.api.Assertions.assertNull(response.getHeaders().getFirst("X-Upstream-Internal"));

        org.mockito.ArgumentCaptor<HttpUriRequestBase> requestCaptor =
                org.mockito.ArgumentCaptor.forClass(HttpUriRequestBase.class);
        verify(httpClient).execute(requestCaptor.capture(), any(HttpClientResponseHandler.class));
        HttpUriRequestBase forwarded = requestCaptor.getValue();
        assertEquals("https://api.example.com/v1/orders/items?page=2", forwarded.getUri().toString());
        assertEquals("application/json", forwarded.getFirstHeader("Accept").getValue());
        org.junit.jupiter.api.Assertions.assertNull(forwarded.getFirstHeader("X-API-Key"));
        org.junit.jupiter.api.Assertions.assertNull(forwarded.getFirstHeader("Authorization"));
        org.junit.jupiter.api.Assertions.assertNull(forwarded.getFirstHeader("X-Client-Internal"));
        verify(usage).finish(any(UUID.class), eq(200), anyLong(), eq(false));
    }

    @Test
    void rejectsEncodedTraversalBeforeOpeningAnUpstreamConnection() {
        UUID applicationId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/%2e%2e/admin");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", incoming));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verifyNoInteractions(httpClient, usage);
    }

    @Test
    void rejectsOverLimitRequestsBeforeOpeningAnUpstreamConnection() {
        UUID applicationId = UUID.randomUUID();
        UUID keyId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(keyId, applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));
        when(rateLimiter.check(keyId, route.getId()))
                .thenReturn(new RateLimitDecision(false, 60, 0, 17));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        ResponseEntity<byte[]> response = gateway.forward("orders", incoming);

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, response.getStatusCode());
        assertEquals("60", response.getHeaders().getFirst("RateLimit-Limit"));
        assertEquals("0", response.getHeaders().getFirst("RateLimit-Remaining"));
        assertEquals("17", response.getHeaders().getFirst("RateLimit-Reset"));
        assertEquals("17", response.getHeaders().getFirst("Retry-After"));
        verifyNoInteractions(httpClient, usage);
    }

    @Test
    void rejectsRequestsWhenMonthlyApplicationQuotaIsExhausted() {
        UUID applicationId = UUID.randomUUID();
        UUID keyId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(keyId, applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));
        when(usage.reserve(applicationId, keyId, route.getId(), "GET", "orders"))
                .thenReturn(new QuotaReservation(false, 10000, 0,
                        LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1).plusMonths(1), null));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        ResponseEntity<byte[]> response = gateway.forward("orders", incoming);

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, response.getStatusCode());
        assertEquals("{\"error\":\"monthly_quota_exceeded\"}",
                new String(response.getBody(), java.nio.charset.StandardCharsets.UTF_8));
        assertEquals("10000", response.getHeaders().getFirst("X-Quota-Limit"));
        assertEquals("0", response.getHeaders().getFirst("X-Quota-Remaining"));
        verifyNoInteractions(httpClient);
    }

    @Test
    void failsClosedWhenMonthlyUsageStoreIsUnavailable() {
        UUID applicationId = UUID.randomUUID();
        UUID keyId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(keyId, applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));
        when(usage.reserve(applicationId, keyId, route.getId(), "GET", "orders"))
                .thenThrow(new org.springframework.dao.DataAccessResourceFailureException(
                        "PostgreSQL unavailable"));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", incoming));

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        verifyNoInteractions(httpClient);
    }

    @Test
    void failsClosedWhenRedisRateLimiterIsUnavailable() {
        UUID applicationId = UUID.randomUUID();
        UUID keyId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(keyId, applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));
        when(rateLimiter.check(keyId, route.getId()))
                .thenThrow(new org.springframework.dao.DataAccessResourceFailureException("Redis unavailable"));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", incoming));

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        verifyNoInteractions(httpClient);
    }

    @Test
    void mapsSocketTimeoutToGatewayTimeout() throws Exception {
        UUID applicationId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        when(httpClient.execute(any(HttpUriRequestBase.class),
                any(HttpClientResponseHandler.class)))
                .thenThrow(new java.net.SocketTimeoutException("simulated timeout"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", incoming));

        assertEquals(HttpStatus.GATEWAY_TIMEOUT, error.getStatusCode());
        verify(usage).finish(any(UUID.class), eq(504), anyLong(), eq(true));
    }

    @Test
    void mapsConnectionPoolAcquisitionTimeoutToGatewayTimeout() throws Exception {
        UUID applicationId = UUID.randomUUID();
        UUID upstreamId = UUID.randomUUID();
        ApiRoute route = new ApiRoute(applicationId, upstreamId, "orders", "GET", "/orders");
        when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
        when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                applicationId, "orders", "GET", RouteStatus.ACTIVE)).thenReturn(Optional.of(route));
        when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                .thenReturn(Optional.of(new com.apiforge.upstream.Upstream(
                        applicationId, "Orders API", "https://api.example.com/v1")));

        MockHttpServletRequest incoming = new MockHttpServletRequest();
        incoming.setMethod("GET");
        incoming.setRequestURI("/gateway/orders/items");
        incoming.addHeader("X-API-Key", "af_live_test");
        incoming.setContent(new byte[0]);

        when(httpClient.execute(any(HttpUriRequestBase.class),
                any(HttpClientResponseHandler.class)))
                .thenThrow(new java.io.InterruptedIOException("simulated pool timeout"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> gateway.forward("orders", incoming));

        assertEquals(HttpStatus.GATEWAY_TIMEOUT, error.getStatusCode());
    }

}
