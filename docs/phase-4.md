# Phase 4 — Atomic distributed rate limiting with Redis

## Goal

Protect configured gateway routes from excessive traffic with a quota shared across APIForge instances. The check-and-increment operation must be atomic in Redis; a process-local counter would allow each server instance to grant a separate quota.

## Implemented behavior

- Redis Lua script atomically increments a namespaced counter, sets its TTL on first creation, and returns the count and remaining TTL.
- Counter scope is API-key UUID + route UUID. Raw API key values are not included in Redis keys.
- The gateway performs the check after API-key authentication and application-scoped route/upstream resolution, but before reading the request body or opening an upstream connection.
- Default policy is 60 requests per API key + route per 60-second window.
- Configuration:
  - `GATEWAY_RATE_LIMIT_REQUESTS` — positive request capacity (default `60`).
  - `GATEWAY_RATE_LIMIT_WINDOW` — positive ISO-8601 duration (default `PT1M`).
- Allowed responses include `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset`.
- Denied requests return HTTP `429 Too Many Requests`, the same rate-limit headers, and `Retry-After`.
- Redis data-access failures or invalid limiter responses fail closed with HTTP `503 Service Unavailable`; rate limiting is not silently bypassed.

## Algorithm and trade-offs

The first release uses a fixed-window counter anchored to the first request that creates the Redis key. Redis executes the increment and TTL operations in one Lua script, so simultaneous requests cannot race between checking and recording usage. Redis owns the expiry clock; application-instance clocks are not used to coordinate the window.

A fixed window permits boundary bursts: a client may consume nearly one full window immediately before expiry and another full window immediately after it. This is not a token bucket or a sliding-window limiter. A later algorithm change should be driven by observed traffic and product requirements, not described as already implemented.

## Tests and verification

`RedisRateLimiterIntegrationTest` uses Testcontainers with Redis 7 and verifies:

- Independent limiter instances share one counter in the same Redis.
- API keys and routes receive isolated counters.
- Expired counters reset.
- Concurrent requests across two limiter instances cannot exceed configured capacity.

`GatewayServiceTest` verifies that an over-limit request returns 429 with the expected headers and does not contact the upstream, and that a limiter failure returns 503 without contacting the upstream. The HTTPS gateway integration test verifies forwarding still works with the limiter in the request path.

Local verification on commit `c73437ea78bbccce4b72510b1e6fe932b4b29e8e` completed with `mvn --batch-mode verify`: 34 tests, zero failures, zero errors, zero skipped; the Spring Boot JAR was packaged successfully. GitHub Actions passed on that same commit. Subsequent documentation and environment-example corrections require a fresh CI run and local verification before merge.

## Scope boundaries

- Subscription tiers, monthly quotas, billing, and usage events belong to Phase 5.
- Analytics and long-term usage aggregation belong to Phase 6.
- Multi-region coordination and global quotas are not implemented.
- This phase does not claim hard real-time guarantees during Redis/network partitions.
- The integration tests demonstrate shared state across independent limiter instances, not a full multi-process APIForge deployment test.

## Operational notes and remaining hardening

- Redis connection settings remain externalized through Spring Boot configuration.
- Redis unavailability currently blocks gateway requests with HTTP 503. This protects the usage-control boundary but makes Redis availability part of gateway availability.
- Review Redis timeouts, connection-pool sizing, and operational alerting before production use.
- Consider a maximum configured window and limit to prevent accidental extreme configuration values.
- Evaluate whether rate-limit headers should be added to all gateway error responses, not only allowed upstream responses and 429 decisions.
- Revisit fixed-window behavior if product requirements demand smoother traffic shaping.
