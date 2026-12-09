package com.apiforge.upstream;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class UpstreamUrlPolicyTest {

    private final UpstreamUrlPolicy policy = new UpstreamUrlPolicy("api.example.com,files.example.com");

    @Test
    void acceptsOnlyExactAllowlistedHttpsHosts() {
        assertEquals("https://api.example.com/v1",
                policy.validateAndNormalize("https://api.example.com/v1"));
        assertEquals("https://files.example.com",
                policy.validateAndNormalize("https://files.example.com/"));
    }

    @Test
    void rejectsUntrustedSchemesHostsAndPrivateDestinations() {
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("http://api.example.com"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://evil.example.com"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://127.0.0.1"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://localhost"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://user:secret@api.example.com"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://api.example.com?token=secret"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://api.example.com/v1%2fadmin"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://api.example.com/v1%5cadmin"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://api.example.com/v1%252e%252e/admin"));
        assertThrows(ResponseStatusException.class,
                () -> policy.validateAndNormalize("https://api.example.com/v1//admin"));
    }

    @Test
    void rejectsAlternativeNumericIpv4LiteralFormsEvenWhenAllowlisted() {
        UpstreamUrlPolicy numericHostsPolicy = new UpstreamUrlPolicy(
                "2130706433,0177.0.0.1,127.1,0x7f000001,0x7f.0.0.1");

        for (String host : new String[]{
                "2130706433", "0177.0.0.1", "127.1", "0x7f000001", "0x7f.0.0.1"}) {
            assertThrows(ResponseStatusException.class,
                    () -> numericHostsPolicy.validateAndNormalize("https://" + host),
                    host);
        }
    }

    @Test
    void emptyAllowlistRejectsEveryDestination() {
        UpstreamUrlPolicy emptyPolicy = new UpstreamUrlPolicy("");
        assertThrows(ResponseStatusException.class,
                () -> emptyPolicy.validateAndNormalize("https://api.example.com"));
    }
}
