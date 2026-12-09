package com.apiforge.gateway;

import org.junit.jupiter.api.Test;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;

import static org.junit.jupiter.api.Assertions.*;

class PublicAddressDnsResolverTest {

    private final PublicAddressDnsResolver resolver = new PublicAddressDnsResolver();

    @Test
    void rejectsLoopbackPrivateSharedAndLinkLocalIpv4() {
        assertRejected("localhost");
        assertRejected("127.0.0.1");
        assertRejected("10.0.0.1");
        assertRejected("172.16.0.1");
        assertRejected("192.168.1.10");
        assertRejected("169.254.169.254");
        assertRejected("100.64.0.1");
    }

    @Test
    void rejectsIpv4SpecialPurposeAndDocumentationRanges() {
        assertRejected("0.0.0.1");
        assertRejected("192.0.0.1");
        assertRejected("192.0.2.1");
        assertRejected("192.88.99.1");
        assertRejected("198.18.0.1");
        assertRejected("198.51.100.1");
        assertRejected("203.0.113.1");
        assertRejected("224.0.0.1");
        assertRejected("240.0.0.1");
    }

    @Test
    void rejectsNonGlobalIpv6AndSpecialPurposePrefixes() {
        assertRejected("::");
        assertRejected("::1");
        assertRejected("::ffff:127.0.0.1");
        assertRejected("fc00::1");
        assertRejected("fe80::1");
        assertRejected("ff02::1");
        assertRejected("2001::1");
        assertRejected("2001:2::1");
        assertRejected("2001:db8::1");
        assertRejected("2002::1");
        assertRejected("64:ff9b::a00:1");
        assertRejected("64:ff9b:1::a00:1");
        assertRejected("3fff::1");
    }

    @Test
    void rejectsIpv4MappedIpv6AddressesRegardlessOfEmbeddedIpv4Value() throws Exception {
        byte[] mappedPublicBytes = new byte[16];
        mappedPublicBytes[10] = (byte) 0xff;
        mappedPublicBytes[11] = (byte) 0xff;
        mappedPublicBytes[12] = 8;
        mappedPublicBytes[13] = 8;
        mappedPublicBytes[14] = 8;
        mappedPublicBytes[15] = 8;

        byte[] mappedPrivateBytes = mappedPublicBytes.clone();
        mappedPrivateBytes[12] = 10;
        mappedPrivateBytes[13] = 0;
        mappedPrivateBytes[14] = 0;
        mappedPrivateBytes[15] = 1;

        InetAddress mappedPublic = Inet6Address.getByAddress(null, mappedPublicBytes, -1);
        InetAddress mappedPrivate = Inet6Address.getByAddress(null, mappedPrivateBytes, -1);

        assertFalse(PublicAddressDnsResolver.isPublicUnicast(mappedPublic));
        assertFalse(PublicAddressDnsResolver.isPublicUnicast(mappedPrivate));
    }

    @Test
    void rejectsMixedPublicAndPrivateDnsAnswers() throws Exception {
        InetAddress publicAddress = InetAddress.getByAddress(new byte[]{8, 8, 8, 8});
        InetAddress privateAddress = InetAddress.getByAddress(new byte[]{10, 0, 0, 1});
        PublicAddressDnsResolver mixed = new PublicAddressDnsResolver(
                host -> new InetAddress[]{publicAddress, privateAddress});
        assertThrows(UnknownHostException.class, () -> mixed.resolve("api.example.com"));
    }

    @Test
    void rejectsEmptyDnsAnswers() {
        PublicAddressDnsResolver empty = new PublicAddressDnsResolver(host -> new InetAddress[0]);
        assertThrows(UnknownHostException.class, () -> empty.resolve("api.example.com"));
    }

    @Test
    void rejectsMixedPublicIpv4AndUnsafeIpv6Answers() throws Exception {
        InetAddress publicIpv4 = InetAddress.getByAddress(new byte[]{1, 1, 1, 1});
        InetAddress linkLocalIpv6 = InetAddress.getByName("fe80::1");
        PublicAddressDnsResolver mixed = new PublicAddressDnsResolver(
                host -> new InetAddress[]{publicIpv4, linkLocalIpv6});
        assertThrows(UnknownHostException.class, () -> mixed.resolve("api.example.com"));
    }

    @Test
    void acceptsPublicIpv4AndIpv6AndReturnsDefensiveCopy() throws Exception {
        InetAddress ipv4 = InetAddress.getByAddress(new byte[]{8, 8, 8, 8});
        InetAddress ipv6 = InetAddress.getByName("2001:4860:4860::8888");
        PublicAddressDnsResolver publicResolver = new PublicAddressDnsResolver(
                host -> new InetAddress[]{ipv4, ipv6});

        InetAddress[] result = publicResolver.resolve("api.example.com");
        assertArrayEquals(new InetAddress[]{ipv4, ipv6}, result);
        result[0] = InetAddress.getByName("127.0.0.1");
        assertEquals(ipv4, publicResolver.resolve("api.example.com")[0]);
    }

    private void assertRejected(String host) {
        assertThrows(UnknownHostException.class, () -> resolver.resolve(host), host);
    }
}
