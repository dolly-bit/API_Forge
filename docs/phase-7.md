# Phase 7 — Security, Reliability, and Performance Hardening

## Objective

Harden the existing APIForge implementation without adding unrelated product features. Work is performed on `development`; each change must include focused regression tests and pass `mvn --batch-mode verify`.

This document records a source-level audit of the current implementation. It is a prioritized work plan, not a claim that the listed gaps have already been fixed or that the service is production-ready.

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

**Evidence:** `src/main/resources/application.yml` supplies a fixed default value for `security.jwt.secret`. `SecurityConfig` checks only that the resolved value is at least 32 bytes. There is no separate production configuration file in the current resources directory.

**Risk:** A deployment that forgets to inject `JWT_SECRET` can start with a publicly known, source-controlled signing secret. The length check does not detect this configuration mistake.

**Required change:** Fail application startup outside an explicitly local profile when the secret is absent, too short, or equal to the development fallback. Add context-startup tests for local and non-local profiles. Do not commit any real secret.

### P1 — Authentication endpoints have no explicit abuse throttling

**Evidence:** `AuthService.login` delegates credential checks to Spring Security, while `/api/v1/auth/**` is public. The Redis gateway limiter applies to API-key gateway traffic and does not protect registration or login.

**Risk:** Credential stuffing and high-volume password guessing can consume BCrypt CPU and database capacity.

**Required change:** Add a dedicated, atomic Redis limiter for authentication attempts with a carefully chosen key strategy, generic failure responses, bounded memory/TTL, and fail-closed or explicitly documented degraded behavior. Avoid permanent account lockouts that enable denial of service. Test concurrent attempts and Redis failure behavior.

### P1 — DNS filtering is custom defense-in-depth, not a complete egress boundary

**Evidence:** `PublicAddressDnsResolver` rejects several private, loopback, link-local, special-purpose, and transition ranges and is wired into the actual Apache HttpClient socket resolver. The destination also requires an exact hostname allowlist.

**Risk:** A hand-maintained address-range denylist can miss special-purpose or newly allocated ranges. Application-level checks alone are not a complete SSRF boundary.

**Required change:** Expand and test IPv4/IPv6 special-purpose address coverage using maintained authoritative range data or a carefully reviewed allowlist policy. Preserve the resolver used for the actual socket connection. Document and enforce outbound network restrictions at deployment time where possible. Test mixed public/private DNS answers and rebinding scenarios.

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
- Authentication throttling: concurrent attempts cannot exceed the configured window; expiry and Redis failure behavior are deterministic; successful login behavior remains correct.
- API-key validation: invalid, expired, revoked, and inactive-application keys remain rejected; last-used writes are throttled without changing authentication results.
- SSRF/DNS: reject loopback, private, link-local, multicast, reserved/documentation, IPv4-mapped IPv6, mixed public/private DNS answers, and rebinding attempts; preserve HTTPS hostname verification.
- Usage lifecycle: reservation remains atomic; finalization is idempotent; stale pending events are observable and reconciliation is bounded.
- Load/performance: record throughput, p50/p95/p99 latency, error rate, PostgreSQL pool utilization, Redis latency, and pending-event count under a documented workload.
- Regression: `mvn --batch-mode verify` passes with PostgreSQL Testcontainers and the existing gateway/security suite.

## Exit criteria

Phase 7 is complete only when the P1 findings have been fixed and tested, P2 work has documented implementation or explicit scope decisions, the full Maven verification passes, and repeatable load-test results are committed. A passing unit/integration suite alone is not a production-readiness claim.

## Audit boundary

This is a source review of the security, gateway, Redis limiter, API-key, usage, analytics, and configuration files inspected on `development`. It is not a penetration test, external dependency audit, infrastructure review, or production load test.
