# Phase 7 — Security, Reliability, and Performance Hardening

## Objective

Harden the existing APIForge implementation without adding unrelated product features. Work is performed on `development`; each change must include focused regression tests and pass `mvn --batch-mode verify`.

This document records a source-level audit and implementation status. Completed application controls are not a claim that the service is production-ready.

## Existing controls confirmed in source

- JWT access tokens use HS256, issuer validation, expiry validation, and a configurable 15-minute default TTL. The configured secret must contain at least 32 UTF-8 bytes.
- Passwords use BCrypt with work factor 12; password input is capped at BCrypt's 72-byte limit.
- API keys are generated from 32 cryptographically random bytes. Only a SHA-256 hash and display prefix are persisted; revoked and expired keys are rejected.
- Redis fixed-window increments and TTL initialization run in one Lua script. Redis failures fail closed at the gateway.
- PostgreSQL monthly quota reservation uses a conditional atomic update. The quota increment and initial usage-event insert share one transaction.
- Gateway requests and upstream responses are bounded to 1 MiB and 5 MiB respectively. The HTTP client disables redirects, cookies, and automatic retries, and configures connection, pool-acquisition, and response timeouts.
- Upstream destinations require HTTPS and an exact configured hostname allowlist. The HTTP client's socket DNS resolver rejects resolved address sets containing non-public addresses.

## Completed hardening work

### JWT signing secret

The committed fallback has been removed. `application.yml` uses `${JWT_SECRET:}`; startup validation rejects secrets shorter than 32 UTF-8 bytes. See commits `e3352e29` and `8e89d3b2`. Runtime secrets must never be committed.

### Authentication throttling

Redis Lua enforces a shared login/register budget of 10 attempts per client IP per minute by default. Exhausted clients receive 429 with Retry-After; Redis failure fails closed with 503. IP-only throttling is a first layer, not a full credential-stuffing defense. The application intentionally does not trust X-Forwarded-For until trusted proxy ranges are explicitly configured.

### Upstream DNS filtering

The custom resolver is installed on the actual Apache HttpClient connection manager and rejects a mixed public/private DNS answer set. It blocks common IPv4 private/special-use ranges and only permits selected IPv6 global-unicast space. This remains a hand-maintained deny policy, not an automatically updated IANA registry implementation. All outbound clients must use this connection manager. Deployment egress controls remain required.

### API-key last-used write amplification

Authentication no longer dirties the JPA entity on every request. A conditional bulk update writes `last_used_at` only when it is null or older than `API_KEY_LAST_USED_WRITE_INTERVAL` (default `PT5M`). Authentication, expiry, revocation, and application-status checks remain on every request. Last-used telemetry is therefore approximate by design.

### Abandoned usage-event recovery

A scheduled, bounded reconciler processes at most 100 stale events per run by default. It uses PostgreSQL `FOR UPDATE SKIP LOCKED`, allowing multiple application instances to work without claiming the same row. Events older than five minutes are transitioned from `PENDING` to terminal `UNKNOWN`; no response status or duration is fabricated, and the quota reservation is not refunded because the upstream outcome may be unknowable after a crash. The threshold, interval, and batch size are configurable. A Micrometer counter records reconciled outcomes.

### Operational metrics

Spring Boot Actuator exposes health, info, and metrics endpoints. Metrics are authenticated by the existing security chain; only health and info remain public. The reconciliation worker records `apiforge.usage.events.reconciled{outcome=unknown}`. Never put API keys, JWTs, user IDs, or arbitrary route values into metric labels.

### Repeatable load-test harness

An opt-in k6 profile is committed under `load-tests/`. It ramps to 20 virtual users, records latency/error thresholds, and exports a JSON summary. It must be run against a disposable test application because every successful request consumes gateway capacity and monthly quota. No benchmark result is claimed until a real run and its environment metadata are recorded.

## Remaining external validation and production gates

1. **Authoritative SSRF policy:** replace or continuously validate the hand-maintained address denylist against the IANA IPv4/IPv6 special-purpose registries. Add registry-update regression tests. The registries document address-purpose flags and explicitly warn that registry entries do not guarantee routability in a particular network context. See [IANA IPv4 Special-Purpose Address Registry](https://www.iana.org/assignments/iana-ipv4-special-registry) and [IANA IPv6 Special-Purpose Address Space](https://www.iana.org/assignments/iana-ipv6-special-registry).
2. **Deployment egress:** configure the hosting network/firewall to block loopback, private, link-local, cloud metadata, and internal service destinations. This cannot be completed from repository code alone; it must be applied and verified in the actual hosting environment.
3. **Outbound client inventory:** audit every outbound HTTP/socket client and prove it uses the protected resolver. No bypassing client should be added.
4. **Trusted reverse proxy:** if deployed behind a proxy, configure exact trusted proxy ranges at the edge before using forwarded client IPs. Do not trust arbitrary X-Forwarded-For.
5. **Load test:** run the k6 profile and record throughput, p50/p95/p99 latency, error rate, Hikari pool utilization, Redis latency, and pending/unknown event counts. A unit/integration suite does not prove capacity.
6. **Deployment validation:** verify TLS termination, secrets, database/Redis persistence and access control, backups/restore, health probes, graceful shutdown, and alert delivery in the target environment.

## Test and acceptance plan

- `mvn --batch-mode verify` must pass with PostgreSQL and Redis Testcontainers.
- API-key authentication must reject invalid, expired, revoked, and inactive-application keys; last-used updates must be throttled.
- Reconciliation must be bounded, safe under multiple instances, and idempotent; stale events become UNKNOWN rather than receiving fabricated response data.
- SSRF tests must cover private, loopback, link-local, multicast, reserved/documentation, IPv4-mapped IPv6, mixed DNS answers, and rebinding behavior.
- Load results must include throughput, latency percentiles, errors, and dependency-pool utilization.

## Audit boundary

This is a source review and repository implementation, not a penetration test, external dependency audit, infrastructure review, or production load test. The project should not be described as production-ready until the external gates above are completed and evidence is recorded.
