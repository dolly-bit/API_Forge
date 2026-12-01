package com.apiforge.auth;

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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AuthRateLimiterIntegrationTest {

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
    void enforcesOneSharedLimitForLoginAndRegistrationAttemptsFromSameAddress() {
        AuthRateLimiter limiter = new AuthRateLimiter(redis, 3, Duration.ofSeconds(10));

        assertTrue(limiter.check("192.0.2.10").allowed());
        assertTrue(limiter.check("192.0.2.10").allowed());
        assertTrue(limiter.check("192.0.2.10").allowed());

        var denied = limiter.check("192.0.2.10");
        assertFalse(denied.allowed());
        assertEquals(3, denied.limit());
        assertEquals(0, denied.remaining());
        assertTrue(denied.resetAfterSeconds() > 0);
    }

    @Test
    void isolatesCountersByClientAddress() {
        AuthRateLimiter limiter = new AuthRateLimiter(redis, 1, Duration.ofSeconds(10));

        assertTrue(limiter.check("192.0.2.20").allowed());
        assertFalse(limiter.check("192.0.2.20").allowed());
        assertTrue(limiter.check("192.0.2.21").allowed());
    }

    @Test
    void resetsCounterAfterWindowExpires() throws InterruptedException {
        AuthRateLimiter limiter = new AuthRateLimiter(redis, 1, Duration.ofMillis(350));

        assertTrue(limiter.check("192.0.2.30").allowed());
        assertFalse(limiter.check("192.0.2.30").allowed());
        Thread.sleep(500);
        assertTrue(limiter.check("192.0.2.30").allowed());
    }

    @Test
    void concurrentRequestsCannotExceedConfiguredCapacity() throws Exception {
        int limit = 15;
        int requestCount = 90;
        AuthRateLimiter limiter = new AuthRateLimiter(redis, limit, Duration.ofSeconds(10));
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger allowed = new AtomicInteger();

        try (var executor = Executors.newFixedThreadPool(12)) {
            List<java.util.concurrent.Future<?>> futures = new ArrayList<>();
            for (int i = 0; i < requestCount; i++) {
                futures.add(executor.submit(() -> {
                    if (!start.await(5, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Timed out waiting for concurrent test start");
                    }
                    if (limiter.check("192.0.2.40").allowed()) {
                        allowed.incrementAndGet();
                    }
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
