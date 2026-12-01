# Phase 7 — Security, Reliability, and Performance Hardening

## Objective

Harden the existing APIForge implementation without adding unrelated product features. Work is performed on `development`; each change must include focused regression tests and pass `mvn --batch-mode verify`.

This document records a source-level audit and the implementation status of the hardening work. Completed items below have focused regression coverage, but this is not a claim that the service is production-ready.

## Existing controls confirmed in source

- JWT access tokens use HS256, issuer validation, expiry validation, and a configurable 15-minute default TTL. The configured secret must contain at least 32 UTF-8 bytes.
- Passwords use BCrypt with work factor 12; password input is capped at BCrypt's 72-byte limit.
- API keys are generated from 32 cryptographically random bytes. Only a SHA-256 hash and display prefix are persisted; revoked and expired keys are rejected.
- Redis fixed-window increments and TTL initialization run in one Lua script. Redis failures fail closed at the gateway.
- PostgreSQL monthly quota reservation uses a conditional atomic update. The quota increment and initial usage-event insert share one transaction.
- Gateway requests and upstream responses are bounded to 1 MiB and 5 MiB respectively. The HTTP client disables redirects, cookies, and automatic retries, and configures connection, pool-acquisition, and response timeouts.
- Upstream destinations require HTTPS and an exact configured hostname allowlist. The HTTP client's socket DNS resolver rejects resolved address sets containing non-public addresses.

These are meaningful controls, but they do not by themselves establish production readiness.

## Prioritized findings

### P1 — Production JWT secret can silently use a committed fallback

**Status: Resolved on `development`.**

**Evidence:** `src/main/resources/application.yml` now uses `secret: ${JWT_SECRET:}` with no committed fallback. `SecurityConfig.jwtSecretKey` rejects values shorter than 32 UTF-8 bytes. `SecurityConfigTest` covers both blank and short values.

**Risk addressed:** The application can no longer silently start with the repository's former known signing secret. A valid secret must be supplied through the runtime environment in every profile.

**Implementation:** Commit `e3352e29` removed the fallback; commit `8e89d3b2` added the blank-secret regression test. Never commit the generated runtime secret.

### P1 — Authentication endpoints have no explicit abuse throttling

**Status: Implemented on `development`; limitations remain.**

**Evidence:** `AuthRateLimiter` uses one atomic Redis Lua script (`INCR` plus first-write `PEXPIRE`) for both `/api/v1/auth/login` and `/api/v1/auth/register`. `AuthRateLimitFilter` runs before authentication processing. The default is 10 combined attempts per client IP per minute, configurable through `AUTH_RATE_LIMIT_REQUESTS` and `AUTH_RATE_LIMIT_WINDOW`.

**Risk addressed:** Repeated requests from one client address are rejected before BCrypt or registration database work. Exhausted clients receive `429` with `Retry-After`; Redis failures fail closed with `503`. Redis keys contain a SHA-256 hash of the address rather than the raw address. No account lockout is introduced.

**Tests:** Four Redis Testcontainers tests cover shared capacity, address isolation, expiry, and concurrent requests. Four filter tests cover allowed requests, `429`, Redis-failure `503`, and non-authentication routes. The full CI suite passed with 49 tests (0 failures/errors): [GitHub Actions run](https://github.com/dolly-bit/API_Forge/actions/runs/46612403841).

**Limitations:** This is an IP-only first layer, not a complete credential-stuffing defense; distributed attacks can use many addresses, while NAT/shared networks can cause legitimate users to share a bucket. The filter deliberately uses `getRemoteAddr()` and does not trust `X-Forwarded-For`; deployments behind a reverse proxy need an explicit trusted-proxy configuration before real client IPs can be used safely. Revisit per-identity limits and proxy handling before public deployment.

### P1 — DNS filtering is custom defense-in-depth, not a complete egress boundary

**Status: Partially hardened on `development`; deployment controls and authoritative range maintenance remain outstanding.**

**Evidence:** `PublicAddressDnsResolver` is installed directly on the Apache HttpClient connection manager, so the DNS answers validated are the answers used for the socket connection. It rejects a conservative set of IPv4 special-purpose/private ranges and accepts IPv6 only from global-unicast space (`2000::/3`) after excluding selected protocol-assignment, documentation, transition, and NAT64 prefixes. Every returned A/AAAA address must pass; a mixed public/private answer set is rejected. The exact hostname allowlist and HTTPS requirement remain in place.

**Risk:** The address policy is still hand-maintained and is not a generated, automatically updated copy of the IANA special-purpose registries. Application-level checks alone are not a complete SSRF boundary. DNS rebinding protection also depends on all outbound connections continuing to use this configured connection manager; alternate HTTP clients or future code paths could bypass it.

**Tests:** Seven resolver tests cover private/shared/link-local IPv4, documentation and special-purpose IPv4 ranges, non-global and special-purpose IPv6, IPv4-mapped IPv6, mixed A/AAAA answers, empty answers, and accepted public addresses. The full CI suite passed with 51 tests (0 failures/errors): [GitHub Actions run](https://github.com/dolly-bit/API_Forge/actions/runs/46613833409).

**Remaining work:** Generate or regularly verify the denylist against maintained IANA IPv4/IPv6 special-purpose registries; add regression coverage for registry updates and any newly identified ranges. Keep this resolver mandatory for every outbound HTTP client. Add deployment-level egress rules that deny private, link-local, loopback, metadata-service, and other internal destinations. Do not describe this as complete SSRF protection until those controls and a deployment review are in place.

### P2 — API-key last-used tracking writes on every gateway request

**Evidence:** `ApiKeyService.authenticate` calls `markUsed(now)` for every accepted request inside a transaction.

**Risk:** A hot API key causes a database update for every request, adding write amplification and row contention to the gateway's critical path.

**Required change:** Make last-used updates bounded (for example, only when the stored timestamp is older than a configurable interval) without weakening key revocation or expiry checks. Measure query/write reduction and test concurrent requests.

### P2 — Pending usage events have no reconciliation path

**Evidence:** Gateway reservation creates a `PENDING` event. Finalization failures are logged, and the Phase 5/6 implementation has no worker to inspect and reconcile stale events.

**Risk:** Crashes or database errors after an upstream response can leave analytics permanently incomplete even though quota remains consumed.

**Required change:** Define explicit stale-event semantics and add a bounded, idempotent reconciliation mechanism with retry limits, observability, and tests. Do not invent upstream response status when it cannot be recovered; distinguish unrecoverable/unknown outcomes.

### P2 — Gateway accounting adds synchronous database work to request latency

**Evidence:** A successful admitted request performs a PostgreSQL quota reservation/event insert before forwarding and a separate transaction to finalize the event afterward.

**Risk:** Database pool saturation or elevated database latency can become gateway latency and reduce throughput. The current tests prove selected correctness properties, not sustainable throughput.

**Required change:** Load-test realistic concurrency and latency distributions. Capture connection-pool saturation and query timings. Keep quota admission fail-closed. Consider architectural changes only when measurements justify them; do not weaken durable accounting to improve a synthetic benchmark.

### P2 — Operational visibility is incomplete

**Evidence:** Actuator exposes health and info, while analytics are query-based over durable usage events. There is no demonstrated alerting, tracing, or production load-test evidence in the repository.

**Risk:** Operators may not detect Redis failures, database saturation, pending-event growth, upstream timeout spikes, or pool exhaustion promptly.

**Required change:** Add low-cardinality operational metrics and structured logs for authentication throttling, Redis decisions/errors, quota reservations, upstream outcomes/timeouts, pending events, and pool health. Never use raw API keys, JWTs, or other secrets as metric labels or log fields.

## Test and acceptance plan

- JWT configuration: local startup remains supported; non-local startup fails for missing, short, and development-default secrets.
- Authentication throttling: implemented per-IP shared login/registration fixed-window limit; concurrent attempts cannot exceed capacity; expiry and Redis failure behavior are covered. Add trusted-proxy handling and a per-identity defense before public deployment.
- API-key validation: invalid, expired, revoked, and inactive-application keys remain rejected; last-used writes are throttled without changing authentication results.
- SSRF/DNS: reject loopback, private, link-local, multicast, reserved/documentation, IPv4-mapped IPv6, mixed public/private DNS answers, and rebinding attempts; preserve HTTPS hostname verification.
- Usage lifecycle: reservation remains atomic; finalization is idempotent; stale pending events are observable and reconciliation is bounded.
- Load/performance: record throughput, p50/p95/p99 latency, error rate, PostgreSQL pool utilization, Redis latency, and pending-event count under a documented workload.
- Regression: `mvn --batch-mode verify` passes with PostgreSQL Testcontainers and the existing gateway/security suite.

## Exit criteria

Phase 7 is complete only when the P1 findings have been fixed and tested, P2 work has documented implementation or explicit scope decisions, the full Maven verification passes, and repeatable load-test results are committed. A passing unit/integration suite alone is not a production-readiness claim.

## Audit boundary

This is a source review of the security, gateway, Redis limiter, API-key, usage, analytics, and configuration files inspected on `development`. It is not a penetration test, external dependency audit, infrastructure review, or production load test.
