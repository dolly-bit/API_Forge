package com.apiforge.gateway;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.utility.DockerImageName;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class RedisRateLimiterIntegrationTest {

    private static final GenericContainer<?> REDIS =
            new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
                    .withExposedPorts(6379);

    private static LettuceConnectionFactory connectionFactory;
    private static StringRedisTemplate redis;

    @BeforeAll
    static void startRedis() {
        REDIS.start();
        connectionFactory = new LettuceConnectionFactory(
                REDIS.getHost(), REDIS.getMappedPort(6379));
        connectionFactory.afterPropertiesSet();
        connectionFactory.start();
        redis = new StringRedisTemplate(connectionFactory);
        redis.afterPropertiesSet();
    }

    @AfterAll
    static void stopRedis() {
        if (connectionFactory != null) connectionFactory.destroy();
        REDIS.stop();
    }

    @Test
    void enforcesOneSharedLimitAcrossIndependentLimiterInstances() {
        RedisRateLimiter firstInstance = new RedisRateLimiter(redis, 3, Duration.ofSeconds(10));
        RedisRateLimiter secondInstance = new RedisRateLimiter(redis, 3, Duration.ofSeconds(10));
        UUID apiKeyId = UUID.randomUUID();
        UUID routeId = UUID.randomUUID();

        assertTrue(firstInstance.check(apiKeyId, routeId).allowed());
        assertTrue(secondInstance.check(apiKeyId, routeId).allowed());
        assertTrue(firstInstance.check(apiKeyId, routeId).allowed());

        RateLimitDecision denied = secondInstance.check(apiKeyId, routeId);
        assertFalse(denied.allowed());
        assertEquals(3, denied.limit());
        assertEquals(0, denied.remaining());
        assertTrue(denied.resetAfterSeconds() > 0);
    }

    @Test
    void isolatesCountersByApiKeyAndRoute() {
        RedisRateLimiter limiter = new RedisRateLimiter(redis, 1, Duration.ofSeconds(10));
        UUID keyA = UUID.randomUUID();
        UUID keyB = UUID.randomUUID();
        UUID routeA = UUID.randomUUID();
        UUID routeB = UUID.randomUUID();

        assertTrue(limiter.check(keyA, routeA).allowed());
        assertFalse(limiter.check(keyA, routeA).allowed());
        assertTrue(limiter.check(keyB, routeA).allowed());
        assertTrue(limiter.check(keyA, routeB).allowed());
    }

    @Test
    void resetsCounterAfterWindowExpires() throws InterruptedException {
        RedisRateLimiter limiter = new RedisRateLimiter(redis, 1, Duration.ofMillis(350));
        UUID apiKeyId = UUID.randomUUID();
        UUID routeId = UUID.randomUUID();

        assertTrue(limiter.check(apiKeyId, routeId).allowed());
        assertFalse(limiter.check(apiKeyId, routeId).allowed());

        Thread.sleep(500);

        assertTrue(limiter.check(apiKeyId, routeId).allowed());
    }

    @Test
    void concurrentRequestsCannotExceedConfiguredCapacity() throws Exception {
        int limit = 20;
        int requestCount = 120;
        RedisRateLimiter firstInstance = new RedisRateLimiter(redis, limit, Duration.ofSeconds(10));
        RedisRateLimiter secondInstance = new RedisRateLimiter(redis, limit, Duration.ofSeconds(10));
        UUID apiKeyId = UUID.randomUUID();
        UUID routeId = UUID.randomUUID();
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger allowed = new AtomicInteger();

        try (var executor = Executors.newFixedThreadPool(12)) {
            List<java.util.concurrent.Future<?>> futures = new ArrayList<>();
            for (int i = 0; i < requestCount; i++) {
                final RedisRateLimiter instance = i % 2 == 0 ? firstInstance : secondInstance;
                futures.add(executor.submit(() -> {
                    if (!start.await(5, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Timed out waiting for concurrent test start");
                    }
                    if (instance.check(apiKeyId, routeId).allowed()) allowed.incrementAndGet();
                    return null;
                }));
            }
            start.countDown();
            for (var future : futures) future.get(10, TimeUnit.SECONDS);
        }

        assertEquals(limit, allowed.get(),
                "Atomic Redis accounting must allow exactly the configured capacity");
    }
}
