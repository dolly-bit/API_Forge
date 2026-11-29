# Phase 4 — Atomic distributed rate limiting with Redis

## Goal

Protect configured gateway routes from excessive traffic with rate limits that are consistent across multiple APIForge application instances. The decision must be atomic in Redis; a process-local counter is not acceptable because it allows each server instance to grant its own independent quota.

## Scope

### 4A — Rate-limit policy and Redis algorithm

- Add a gateway rate-limit policy with configurable request capacity and refill/window duration.
- Scope counters by authenticated API key and route so one customer cannot consume another customer's allowance.
- Use a Redis Lua script (or an equivalently atomic Redis primitive) so checking capacity and recording a request happen as one operation.
- Use Redis server time inside the atomic operation where practical; do not rely on clocks from different application instances.
- Define key namespacing and TTL behavior so counters expire and old keys do not accumulate indefinitely.
- Return an explicit decision object: allowed/denied, configured limit, remaining allowance, and reset/retry duration.

### 4B — Gateway integration and HTTP contract

- Run rate limiting after API-key authentication and application-scoped route resolution, but before opening an upstream connection.
- For allowed requests, add standard rate-limit response headers:
  - `RateLimit-Limit`
  - `RateLimit-Remaining`
  - `RateLimit-Reset`
- For denied requests, return HTTP `429 Too Many Requests` with `Retry-After` and the rate-limit headers.
- Ensure rejected requests do not contact the upstream.
- Do not expose raw API keys in Redis key names, metrics, or logs. Use a stable one-way identifier derived from the stored key identity (for example, API key UUID).

### 4C — Reliability, tests, and operations

- Decide and document Redis-outage behavior. Initial policy: fail closed for gateway requests with HTTP 503 rather than silently bypassing limits. This is safer for a usage-control platform; make the policy explicit and test it.
- Add unit tests for allowed/denied decisions, reset calculations, and malformed/edge inputs.
- Add Redis integration tests using Testcontainers against the same Redis major version used by local Compose.
- Add concurrency tests proving that simultaneous requests across independent limiter instances cannot exceed the configured capacity.
- Verify multiple APIForge service instances share one Redis quota.
- Verify expiry/reset behavior and that a denied request never reaches the upstream.
- Keep Redis credentials and connection settings externalized for deployment.

## Initial algorithm decision

Use a fixed-window counter implemented as a single Redis Lua script for the first release. The script atomically increments a namespaced counter, sets expiry only on first creation, and returns the count and remaining window time. This algorithm is easy to reason about and test under concurrency. Its known trade-off is boundary bursting: a client may use nearly one full window immediately before a boundary and another full window immediately after it. Document this limitation; do not describe fixed-window limiting as a smooth token bucket.

A later iteration may add token bucket or sliding-window algorithms if measured traffic patterns justify the additional state and complexity.

## Proposed initial policy

- Default limit: 60 requests per API key + route per 60-second window.
- Keep defaults configurable through application configuration/environment variables.
- Do not add subscription-tier policy in this phase; plan-based limits and quota accounting belong to Phase 5.
- A route's HTTP method is already part of route identity. Include route identity in the limiter key so different configured routes do not unintentionally share a counter.

## Non-goals

- Subscription billing, paid plans, monthly quotas, and usage invoices (Phase 5).
- Analytics dashboards and long-term usage aggregation (Phase 6).
- Multi-region Redis replication or globally coordinated quotas.
- Claiming hard real-time guarantees under Redis/network partitions.

## Acceptance criteria

- Requests under the configured limit reach the correct upstream.
- Requests over the limit receive HTTP 429 with useful retry/rate-limit headers.
- The limiter is atomic under concurrency and shared across APIForge instances.
- Separate API keys and separate routes have independent counters.
- Expired windows reset correctly without unbounded Redis key growth.
- Redis failure follows the documented fail-closed behavior and returns a stable 503.
- Tests prove that rejected requests do not reach upstream services.
- `mvn --batch-mode verify` passes locally and in GitHub Actions with Redis integration tests.
- README and API documentation describe the algorithm and its boundary-burst trade-off accurately.

## Implementation sequence

1. Add configuration properties and a small rate-limit decision model.
2. Implement and unit-test the Redis Lua script wrapper.
3. Add Testcontainers Redis integration and concurrency tests.
4. Integrate the limiter into GatewayService before upstream execution.
5. Add 429/503 response contract tests and update documentation.
6. Run local verification, CI, and a multi-instance test before merging.
