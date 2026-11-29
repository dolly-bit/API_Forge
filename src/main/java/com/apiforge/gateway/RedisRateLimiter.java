package com.apiforge.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Fixed-window limiter backed by one atomic Redis Lua script.
 * The window starts with the first request that creates the key.
 */
@Service
public class RedisRateLimiter {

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

    public RedisRateLimiter(
            StringRedisTemplate redis,
            @Value("${apiforge.gateway.rate-limit.requests:60}") long limit,
            @Value("${apiforge.gateway.rate-limit.window:PT1M}") java.time.Duration window) {
        if (limit < 1) throw new IllegalArgumentException("Rate-limit requests must be positive");
        if (window.isZero() || window.isNegative()) {
            throw new IllegalArgumentException("Rate-limit window must be positive");
        }
        this.redis = redis;
        this.limit = limit;
        this.windowMillis = window.toMillis();
        if (this.windowMillis < 1) {
            throw new IllegalArgumentException("Rate-limit window must be at least one millisecond");
        }
    }

    public RateLimitDecision check(UUID apiKeyId, UUID routeId) {
        String key = "apiforge:rate-limit:" + apiKeyId + ":" + routeId;
        List<?> result = redis.execute(
                INCREMENT_AND_READ,
                List.of(key),
                Long.toString(windowMillis));

        if (result == null || result.size() != 2
                || !(result.get(0) instanceof Number countValue)
                || !(result.get(1) instanceof Number ttlValue)) {
            throw new IllegalStateException("Redis returned an invalid rate-limit result");
        }

        long count = countValue.longValue();
        long ttlMillis = Math.max(0, ttlValue.longValue());
        long resetSeconds = Math.max(1, (ttlMillis + 999) / 1000);
        long remaining = Math.max(0, limit - count);
        return new RateLimitDecision(count <= limit, limit, remaining, resetSeconds);
    }
}
