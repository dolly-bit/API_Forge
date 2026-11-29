package com.apiforge.gateway;

import org.apache.hc.client5.http.DnsResolver;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;

/**
 * Resolves upstream hosts only to globally routable unicast addresses.
 * Apache HttpClient uses this resolver for the actual socket connection,
 * avoiding a validate-then-resolve-again DNS rebinding gap.
 */
@Component
public class PublicAddressDnsResolver implements DnsResolver {

    @Override
    public InetAddress[] resolve(String host) throws UnknownHostException {
        InetAddress[] addresses = InetAddress.getAllByName(host);
        if (addresses.length == 0 || Arrays.stream(addresses).anyMatch(a -> !isPublicUnicast(a))) {
            throw new UnknownHostException("Upstream host resolved to a non-public address");
        }
        return addresses;
    }

    @Override
    public String resolveCanonicalHostname(String host) throws UnknownHostException {
        // Preserve the configured TLS hostname; socket resolution is handled by resolve().
        return host;
    }

    private boolean isPublicUnicast(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress()
                || address.isLinkLocalAddress() || address.isSiteLocalAddress()
                || address.isMulticastAddress()) return false;

        byte[] b = address.getAddress();
        if (b.length == 4) {
            int a = b[0] & 255, second = b[1] & 255, third = b[2] & 255;
            if (a == 0 || a == 10 || a == 127 || a >= 224) return false;
            if (a == 100 && second >= 64 && second <= 127) return false; // CGNAT
            if (a == 169 && second == 254) return false;
            if (a == 172 && second >= 16 && second <= 31) return false;
            if (a == 192 && second == 168) return false;
            if (a == 192 && second == 0) return false;
            if (a == 192 && second == 88 && third == 99) return false;
            if (a == 198 && (second == 18 || second == 19 || second == 51)) return false;
            if (a == 203 && second == 0 && third == 113) return false;
            return true;
        }

        // Reject IPv6 unique-local, documentation, transition/tunnel and
        // IPv4-mapped addresses; global unicast is 2000::/3.
        int first = b[0] & 255;
        if ((first & 0xE0) != 0x20) return false;
        if ((b[0] & 255) == 0x20 && (b[1] & 255) == 0x01
                && (b[2] & 0xFE) == 0x00) return false; // IETF special-purpose 2001::/23
        if ((b[0] & 255) == 0x20 && (b[1] & 255) == 0x01
                && (b[2] & 255) == 0x0D && (b[3] & 255) == 0xB8) return false; // documentation prefix
        if ((b[0] & 255) == 0x20 && (b[1] & 255) == 0x02) return false; // 6to4
        if ((b[0] & 255) == 0x3F && ((b[1] & 255) & 0xF0) == 0xF0) {
            return false; // 3fff::/20 documentation prefix
        }
        if ((b[0] & 255) == 0x5F && (b[1] & 255) == 0x00) {
            return false; // 5f00::/16 SRv6 segment-routing SIDs
        }
        if ((b[0] & 255) == 0x00 && (b[1] & 255) == 0x64
                && (b[2] & 255) == 0xFF && (b[3] & 255) == 0x9B) return false; // NAT64
        return true;
    }
}
