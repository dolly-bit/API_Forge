package com.apiforge.gateway;

import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetAddress;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GatewayHttpClientConfigurationTest {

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
