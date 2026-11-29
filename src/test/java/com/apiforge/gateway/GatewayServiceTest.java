package com.apiforge.gateway;

import com.apiforge.apikey.ApiKeyService;
import com.apiforge.route.ApiRoute;
import com.apiforge.route.ApiRouteRepository;
import com.apiforge.route.RouteStatus;
import com.apiforge.upstream.UpstreamRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GatewayServiceTest {

    @Mock ApiKeyService apiKeys;
    @Mock ApiRouteRepository routes;
    @Mock UpstreamRepository upstreams;
    @Mock CloseableHttpClient httpClient;
    @Mock HttpServletRequest request;

    @InjectMocks GatewayService gateway;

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
}
