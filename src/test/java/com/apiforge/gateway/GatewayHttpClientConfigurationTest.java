package com.apiforge.gateway;

import okhttp3.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import org.apache.hc.client5.http.DnsResolver;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.URI;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GatewayHttpClientConfigurationTest {

    @Test
    void actualHttpClientDoesNotFollowUpstreamRedirects() throws Exception {
        try (MockWebServer server = new MockWebServer()) {
            server.start(InetAddress.getByName("127.0.0.1"), 0);
            server.enqueue(new MockResponse()
                    .setResponseCode(302)
                    .addHeader("Location", "/redirect-target"));
            server.enqueue(new MockResponse().setResponseCode(200).setBody("must not be requested"));

            // This deliberately permissive resolver keeps the test local; production uses
            // PublicAddressDnsResolver. The assertion isolates redirect configuration.
            DnsResolver localTestResolver = new DnsResolver() {
                @Override
                public InetAddress[] resolve(String host) throws UnknownHostException {
                    if ("redirect.example".equalsIgnoreCase(host)) {
                        return new InetAddress[]{InetAddress.getByName("127.0.0.1")};
                    }
                    return InetAddress.getAllByName(host);
                }

                @Override
                public String resolveCanonicalHostname(String host) {
                    return host;
                }
            };

            GatewayHttpClientConfiguration configuration = new GatewayHttpClientConfiguration();
            try (CloseableHttpClient client = configuration.gatewayHttpClient(
                    new PublicAddressDnsResolver(host -> localTestResolver.resolve(host)))) {
                URI uri = new URI("http://redirect.example:" + server.getPort() + "/start");
                int status = client.execute(new HttpGet(uri), response -> response.getCode());

                assertTrue(status == 302, "The gateway client should return the redirect response unchanged");
                var firstRequest = server.takeRequest(1, TimeUnit.SECONDS);
                assertTrue(firstRequest != null, "The initial request should reach the local test server");
                assertTrue("/start".equals(firstRequest.getPath()));
                assertTrue(server.takeRequest(250, TimeUnit.MILLISECONDS) == null,
                        "The redirected request must not be sent");
            }
        }
    }

    @Test
    void actualHttpClientRejectsPrivateDnsResolutionBeforeConnecting() throws Exception {
        AtomicBoolean resolverInvoked = new AtomicBoolean();

        PublicAddressDnsResolver resolver = new PublicAddressDnsResolver(host -> {
            resolverInvoked.set(true);
            return new InetAddress[]{InetAddress.getByAddress(new byte[]{127, 0, 0, 1})};
        });

        GatewayHttpClientConfiguration configuration = new GatewayHttpClientConfiguration();

        try (CloseableHttpClient client = configuration.gatewayHttpClient(resolver)) {
            assertThrows(IOException.class, () ->
                    client.execute(new HttpGet("https://blocked.example/"),
                            response -> response.getCode()));
        }

        assertTrue(resolverInvoked.get(),
                "The production HTTP connection manager must use the guarded DNS resolver");
    }

    @Test
    void actualHttpClientRejectsMixedPublicAndPrivateDnsAnswers() throws Exception {
        AtomicBoolean resolverInvoked = new AtomicBoolean();

        PublicAddressDnsResolver resolver = new PublicAddressDnsResolver(host -> {
            resolverInvoked.set(true);
            return new InetAddress[]{
                    InetAddress.getByAddress(new byte[]{8, 8, 8, 8}),
                    InetAddress.getByAddress(new byte[]{10, 0, 0, 1})
            };
        });

        GatewayHttpClientConfiguration configuration = new GatewayHttpClientConfiguration();

        try (CloseableHttpClient client = configuration.gatewayHttpClient(resolver)) {
            assertThrows(IOException.class, () ->
                    client.execute(new HttpGet("https://mixed.example/"),
                            response -> response.getCode()));
        }

        assertTrue(resolverInvoked.get(),
                "The production HTTP connection manager must use the guarded DNS resolver");
    }
}
