package com.apiforge.gateway;

import com.apiforge.apikey.ApiKeyService;
import com.apiforge.route.ApiRoute;
import com.apiforge.route.ApiRouteRepository;
import com.apiforge.route.RouteStatus;
import com.apiforge.upstream.Upstream;
import com.apiforge.upstream.UpstreamRepository;
import com.apiforge.usage.QuotaReservation;
import com.apiforge.usage.UsageService;
import jakarta.servlet.http.HttpServletRequest;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import okhttp3.tls.HandshakeCertificates;
import okhttp3.tls.HeldCertificate;
import org.apache.hc.client5.http.DnsResolver;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.client5.http.ssl.SSLConnectionSocketFactoryBuilder;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.http.ResponseEntity;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class GatewayServiceHttpsIntegrationTest {

    @Test
    void forwardsOverRealHttpsAndFiltersPlatformCredentials() throws Exception {
        HeldCertificate heldCertificate = new HeldCertificate.Builder()
                .addSubjectAlternativeName("api.example.com")
                .build();
        HandshakeCertificates serverCertificates = new HandshakeCertificates.Builder()
                .heldCertificate(heldCertificate)
                .build();
        HandshakeCertificates clientCertificates = new HandshakeCertificates.Builder()
                .addTrustedCertificate(heldCertificate.certificate())
                .build();

        SSLContext clientSslContext = SSLContext.getInstance("TLS");
        clientSslContext.init(null,
                new TrustManager[]{clientCertificates.trustManager()}, null);

        try (MockWebServer upstreamServer = new MockWebServer()) {
            upstreamServer.useHttps(serverCertificates.sslSocketFactory(), false);
            upstreamServer.start(InetAddress.getByName("127.0.0.1"), 0);
            upstreamServer.enqueue(new MockResponse()
                    .setResponseCode(201)
                    .addHeader("Content-Type", "application/json")
                    .addHeader("X-Upstream-Result", "created")
                    .addHeader("Set-Cookie", "upstream-session=must-not-leak")
                    .setBody("{\"created\":true}"));

            DnsResolver testDnsResolver = new DnsResolver() {
                @Override
                public InetAddress[] resolve(String host) throws UnknownHostException {
                    if ("api.example.com".equalsIgnoreCase(host)) {
                        return new InetAddress[]{InetAddress.getByName("127.0.0.1")};
                    }
                    return InetAddress.getAllByName(host);
                }

                @Override
                public String resolveCanonicalHostname(String host) {
                    return host;
                }
            };

            var connectionManager = PoolingHttpClientConnectionManagerBuilder.create()
                    .setDnsResolver(testDnsResolver)
                    .setSSLSocketFactory(SSLConnectionSocketFactoryBuilder.create()
                            .setSslContext(clientSslContext)
                            .build())
                    .build();

            try (CloseableHttpClient realHttpClient = HttpClients.custom()
                    .setConnectionManager(connectionManager)
                    .disableRedirectHandling()
                    .disableCookieManagement()
                    .disableAutomaticRetries()
                    .build()) {

                UUID applicationId = UUID.randomUUID();
                UUID upstreamId = UUID.randomUUID();
                ApiKeyService apiKeys = mock(ApiKeyService.class);
                ApiRouteRepository routes = mock(ApiRouteRepository.class);
                UpstreamRepository upstreams = mock(UpstreamRepository.class);
                RedisRateLimiter rateLimiter = mock(RedisRateLimiter.class);
                UsageService usage = mock(UsageService.class);

                when(apiKeys.authenticate("af_live_test")).thenReturn(Optional.of(
                        new ApiKeyService.AuthenticatedApiKey(UUID.randomUUID(), applicationId)));
                ApiRoute apiRoute = new ApiRoute(
                        applicationId, upstreamId, "orders", "POST", "/orders");
                when(routes.findByApplicationIdAndRouteKeyAndHttpMethodAndStatus(
                        applicationId, "orders", "POST", RouteStatus.ACTIVE))
                        .thenReturn(Optional.of(apiRoute));
                when(rateLimiter.check(any(UUID.class), any(UUID.class)))
                        .thenReturn(new RateLimitDecision(true, 60, 59, 60));
                when(usage.reserve(any(UUID.class), any(UUID.class), any(UUID.class),
                        anyString(), anyString())).thenReturn(new QuotaReservation(true, 10000, 9999,
                        java.time.LocalDate.now(java.time.ZoneOffset.UTC).withDayOfMonth(1).plusMonths(1),
                        UUID.randomUUID()));
                when(upstreams.findByIdAndApplicationId(upstreamId, applicationId))
                        .thenReturn(Optional.of(new Upstream(applicationId, "Orders API",
                                "https://api.example.com:" + upstreamServer.getPort() + "/v1")));

                GatewayService gateway = new GatewayService(
                        apiKeys, routes, upstreams, realHttpClient, rateLimiter, usage);

                MockHttpServletRequest incoming = new MockHttpServletRequest();
                incoming.setMethod("POST");
                incoming.setRequestURI("/gateway/orders/items");
                incoming.setQueryString("source=integration-test");
                incoming.setContentType("application/json");
                incoming.setContent("{\"sku\":\"A-17\"}".getBytes(StandardCharsets.UTF_8));
                incoming.addHeader("X-API-Key", "af_live_test");
                incoming.addHeader("Authorization", "Bearer platform-secret");
                incoming.addHeader("Accept", "application/json");

                ResponseEntity<byte[]> response = gateway.forward("orders", incoming);

                assertEquals(HttpStatus.CREATED, response.getStatusCode());
                assertEquals("{\"created\":true}",
                        new String(response.getBody(), StandardCharsets.UTF_8));
                assertEquals("created", response.getHeaders().getFirst("X-Upstream-Result"));
                assertNull(response.getHeaders().getFirst("Set-Cookie"));

                RecordedRequest forwarded = upstreamServer.takeRequest(2, TimeUnit.SECONDS);
                assertNotNull(forwarded, "The HTTPS upstream should receive the forwarded request");
                assertEquals("POST", forwarded.getMethod());
                assertEquals("/v1/orders/items?source=integration-test", forwarded.getPath());
                assertEquals("{\"sku\":\"A-17\"}", forwarded.getBody().readUtf8());
                assertEquals("application/json", forwarded.getHeader("Content-Type"));
                assertEquals("application/json", forwarded.getHeader("Accept"));
                assertNull(forwarded.getHeader("X-API-Key"));
                assertNull(forwarded.getHeader("Authorization"));
            }
        }
    }
}
