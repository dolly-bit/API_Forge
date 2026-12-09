package com.apiforge.gateway;

import org.apache.hc.client5.http.DnsResolver;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;

/**
 * Resolves upstream hosts only to globally routable unicast addresses.
 * This resolver is used for the actual Apache HttpClient socket connection,
 * closing the separate validate-then-resolve-again DNS rebinding gap.
 */
@Component
public class PublicAddressDnsResolver implements DnsResolver {

    private final HostResolver hostResolver;

    public PublicAddressDnsResolver() {
        this(InetAddress::getAllByName);
    }

    PublicAddressDnsResolver(HostResolver hostResolver) {
        this.hostResolver = hostResolver;
    }

    @Override
    public InetAddress[] resolve(String host) throws UnknownHostException {
        InetAddress[] addresses = hostResolver.resolve(host);
        if (addresses == null || addresses.length == 0
                || Arrays.stream(addresses).anyMatch(a -> a == null || !isPublicUnicast(a))) {
            throw new UnknownHostException("Upstream host resolved to a non-public address");
        }
        return addresses.clone();
    }

    @Override
    public String resolveCanonicalHostname(String host) {
        return host;
    }

    static boolean isPublicUnicast(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress()
                || address.isLinkLocalAddress() || address.isSiteLocalAddress()
                || address.isMulticastAddress()) return false;

        byte[] b = address.getAddress();
        if (b.length == 4) return isPublicIpv4(b);
        return b.length == 16 && isPublicIpv6(b);
    }

    private static boolean isPublicIpv4(byte[] b) {
        int a = b[0] & 0xff, second = b[1] & 0xff, third = b[2] & 0xff;
        if (a == 0 || a == 10 || a == 127 || a >= 224) return false;
        if (a == 100 && second >= 64 && second <= 127) return false; // 100.64.0.0/10
        if (a == 169 && second == 254) return false;
        if (a == 172 && second >= 16 && second <= 31) return false;
        if (a == 192 && second == 0 && third == 0) return false; // 192.0.0.0/24 protocol assignments
        if (a == 192 && second == 0 && third == 2) return false; // TEST-NET-1
        if (a == 192 && second == 88 && third == 99) return false; // deprecated 6to4 relay
        if (a == 192 && second == 168) return false;
        if (a == 198 && (second == 18 || second == 19)) return false; // benchmarking
        if (a == 198 && second == 51 && third == 100) return false; // TEST-NET-2
        if (a == 203 && second == 0 && third == 113) return false; // TEST-NET-3
        return true;
    }

    private static boolean isPublicIpv6(byte[] b) {
        int first = b[0] & 0xff, second = b[1] & 0xff;
        if ((first & 0xe0) != 0x20) return false; // Only 2000::/3 global-unicast space.

        // IETF protocol assignments and special-purpose 2001::/23.
        if (first == 0x20 && second == 0x01 && (b[2] & 0xfe) == 0x00) return false;
        if (first == 0x20 && second == 0x01
                && (b[2] & 0xff) == 0x00 && (b[3] & 0xff) == 0x02) {
            return false; // 2001:2::/48 benchmarking
        }
        if (first == 0x20 && second == 0x01
                && (b[2] & 0xff) == 0x0d && (b[3] & 0xff) == 0xb8) return false; // 2001:db8::/32
        if (first == 0x20 && second == 0x02) return false; // 6to4
        if (first == 0x3f && second == 0xff && (b[2] & 0xf0) == 0x00) return false; // 3fff::/20

        // 64:ff9b::/96 (well-known NAT64) and 64:ff9b:1::/48 (local-use NAT64).
        if (first == 0x00 && second == 0x64
                && (b[2] & 0xff) == 0xff && (b[3] & 0xff) == 0x9b) {
            boolean localUse = (b[4] & 0xff) == 0x00 && (b[5] & 0xff) == 0x01;
            boolean wellKnown = true;
            for (int i = 4; i < 12; i++) wellKnown &= b[i] == 0;
            if (localUse || wellKnown) return false;
        }
        return true;
    }

    @FunctionalInterface
    interface HostResolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }
}
