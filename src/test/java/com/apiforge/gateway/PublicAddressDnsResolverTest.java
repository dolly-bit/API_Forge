package com.apiforge.gateway;

import org.junit.jupiter.api.Test;

import java.net.UnknownHostException;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PublicAddressDnsResolverTest {

    private final PublicAddressDnsResolver resolver = new PublicAddressDnsResolver();

    @Test
    void rejectsLoopbackHostnamesBeforeSocketConnection() {
        assertThrows(UnknownHostException.class, () -> resolver.resolve("localhost"));
    }

    @Test
    void rejectsPrivateIpv4Literals() {
        assertThrows(UnknownHostException.class, () -> resolver.resolve("127.0.0.1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("10.0.0.1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("192.168.1.10"));
    }
    @Test
    void rejectsSpecialPurposeIpv6AndTransitionAddresses() {
        assertThrows(UnknownHostException.class, () -> resolver.resolve("2001:db8::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("2001:0::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("2002::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("64:ff9b::a00:1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("3fff::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("3f01::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("5f00::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("5f01::1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("2001:2::1"));
    }

    @Test
    void rejectsIpv4DocumentationAndBenchmarkingRanges() {
        assertThrows(UnknownHostException.class, () -> resolver.resolve("192.0.2.1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("198.18.0.1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("198.51.100.1"));
        assertThrows(UnknownHostException.class, () -> resolver.resolve("203.0.113.1"));
    }

    @Test
    void acceptsGloballyRoutableIpv4AndIpv6Addresses() {
        assertDoesNotThrow(() -> resolver.resolve("8.8.8.8"));
        assertDoesNotThrow(() -> resolver.resolve("2001:4860:4860::8888"));
    }

}
