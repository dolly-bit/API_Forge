package com.apiforge.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;

/**
 * Distributed fixed-window limiter for public authentication endpoints.
 *
 * Only a one-way hash of the client address is stored in Redis. The address is
 * taken from the servlet connection; forwarded headers are deliberately not
 * trusted because clients can spoof them unless a trusted-proxy policy exists.
 */
@Service
public class AuthRateLimiter {

    private static final DefaultRedisScript<List> INCREMENT_AND_READ = new DefaultRedisScript<>(
            """
            local current = redis.call('INCR', KEYS[1])
            if current == 1 then
                redis.call('PEXPIRE', KEYS[1], ARGV[1])
            end
            local ttl = redis.call('PTTL', KEYS[1])
            return {current, ttl}
            """,
            List.class);

    private final StringRedisTemplate redis;
    private final long limit;
    private final long windowMillis;

    public AuthRateLimiter(
            StringRedisTemplate redis,
            @Value("${apiforge.auth.rate-limit.requests:10}") long limit,
            @Value("${apiforge.auth.rate-limit.window:PT1M}") Duration window) {
        if (limit < 1) {
            throw new IllegalArgumentException("Authentication rate-limit requests must be positive");
        }
        if (window.isZero() || window.isNegative() || window.toMillis() < 1) {
            throw new IllegalArgumentException("Authentication rate-limit window must be at least one millisecond");
        }
        this.redis = redis;
        this.limit = limit;
        this.windowMillis = window.toMillis();
    }

    public AuthRateLimitDecision check(String clientAddress) {
        String address = clientAddress == null || clientAddress.isBlank() ? "unknown" : clientAddress;
        String key = "apiforge:auth-rate-limit:" + sha256(address);
        List<?> result = redis.execute(
                INCREMENT_AND_READ,
                List.of(key),
                Long.toString(windowMillis));

        if (result == null || result.size() != 2
                || !(result.get(0) instanceof Number countValue)
                || !(result.get(1) instanceof Number ttlValue)) {
            throw new IllegalStateException("Redis returned an invalid authentication rate-limit result");
        }

        long count = countValue.longValue();
        long ttlMillis = Math.max(0, ttlValue.longValue());
        long resetSeconds = Math.max(1, (ttlMillis + 999) / 1000);
        return new AuthRateLimitDecision(count <= limit, limit,
                Math.max(0, limit - count), resetSeconds);
    }

    private String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }
}
