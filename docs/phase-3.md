# Phase 3 — API gateway and upstream routing

## Goal

Turn APIForge from an API-key management service into a working gateway. A client presents an application API key to a stable APIForge endpoint; APIForge authenticates that key, resolves an active route, forwards the request to its configured upstream, and returns a controlled upstream response.

This phase is deliberately a bounded reverse-proxy implementation, not a general-purpose open proxy.

## Request model

- Gateway entry point: `/gateway/{routeKey}/**`.
- Clients authenticate with `X-API-Key: af_live_...`. JWTs remain reserved for management endpoints.
- Each route belongs to an application and maps a unique route key and HTTP method to an upstream base URL and upstream path prefix.
- Route lookup and API-key validation are separate checks. A valid key may access only routes belonging to the key's application.
- Only active applications, active API keys, and active routes are eligible.
- The gateway forwards the remaining path and query string, plus a deliberately selected set of end-to-end request headers and the request body.
- Hop-by-hop headers, the incoming API key, and platform credentials must never be forwarded upstream.

## Planned implementation slices

### 3A — Upstream and route management
- Flyway V3 tables for upstream definitions and route definitions.
- Owner-scoped management endpoints protected by JWT.
- Route uniqueness and referential integrity enforced by PostgreSQL.
- Validate route keys, HTTP methods, URLs, and upstream configuration.
- Restrict upstream destinations with a configurable host allowlist. Do not create an unrestricted proxy or permit arbitrary internal/private destinations by default.
- Unit and PostgreSQL integration tests for ownership, validation, uniqueness, and lifecycle.

### 3A implementation notes

Management endpoints are JWT-protected:

- `POST/GET /api/v1/applications/{applicationId}/upstreams`
- `PATCH /api/v1/applications/{applicationId}/upstreams/{upstreamId}/status`
- `POST/GET /api/v1/applications/{applicationId}/upstreams/{upstreamId}/routes`
- `PATCH /api/v1/applications/{applicationId}/upstreams/{upstreamId}/routes/{routeId}/status`

Upstream destinations require HTTPS and an exact hostname in `GATEWAY_ALLOWED_HOSTS` (comma-separated). An empty allowlist denies all upstream creation. IP literals, localhost, and common local-only host suffixes are rejected. Route uniqueness is enforced per application, route key, and HTTP method; PostgreSQL also enforces that a route's upstream belongs to the same application.

### 3B/3C — Gateway authentication, proxying, and security hardening

Implemented on `feature/phase-3-api-gateway`:

- API-key authentication returns the key and application scope; inactive applications and expired/revoked keys are rejected.
- Route resolution is application-scoped and method-aware; only active routes and active upstreams are eligible.
- The caller cannot choose or override the upstream host. The gateway forwards the configured path prefix, validated path suffix, and query string.
- Apache HttpClient 5 uses a bounded connection pool (100 total / 20 per route), 3-second connect timeout, 10-second socket/response timeout, and a 2-second connection-pool acquisition timeout. Redirects, cookies, and automatic retries are disabled.
- Request bodies are limited to 1 MiB and upstream response bodies to 5 MiB.
- Sensitive credentials, hop-by-hop headers, connection-nominated headers, and `X-Forwarded-*` request headers are filtered. Response `Set-Cookie` and hop-by-hop headers are filtered.
- The gateway rejects encoded traversal/separator patterns before opening an upstream connection.
- Apache uses the custom DNS resolver for the actual socket connection, preventing a separate validate-then-resolve-again step. Resolutions containing any rejected address are denied. TLS verification continues to use the configured hostname.
- Known private, loopback, link-local, shared, multicast, documentation, benchmarking, transition, and selected reserved address ranges are rejected. This is a conservative application-level deny-list, **not a complete dynamic implementation of every IANA registry entry**.
- Socket and other transport interruption timeouts map to 504; other upstream failures map to 502. Internal exception details are not returned to clients.
- A real local HTTPS mock-upstream integration test verifies TLS, request forwarding, and response filtering.

### Security review notes and remaining limitations

The address policy is checked against the [IANA IPv4 Special-Purpose Address Registry](https://www.iana.org/assignments/iana-ipv4-special-registry) and [IANA IPv6 Special-Purpose Address Registry](https://www.iana.org/assignments/iana-ipv6-special-registry). These registries can change; the resolver is intentionally a maintained deny-list rather than an automatically synchronized registry parser. Re-review it when the IANA registries change.

Application-level DNS checks do not replace network-layer egress restrictions. A deployed gateway should run with outbound firewall/network policies that deny private, link-local, metadata-service, and control-plane networks. Do not describe this implementation as a complete SSRF guarantee.

Not yet implemented in Phase 3:

- Distributed rate limiting and per-customer quotas (Phase 4).
- Gateway-specific operational metrics, structured redacted logs, and tracing.
- An absolute end-to-end request deadline; the configured socket/response timeout is not a strict total wall-clock deadline.
- A comprehensive property-based/fuzz test suite for URI normalization and the full IANA address registries.

Latest local verification before the final review edits: `mvn --batch-mode verify` passed 26 tests with zero failures, errors, or skips. Re-run it after pulling the latest review commits; the expected test count will increase.

## Security and reliability constraints

- No arbitrary destination URL supplied by the gateway caller.
- No forwarding of `Authorization`, `Cookie`, `X-API-Key`, or hop-by-hop headers by default.
- Do not log raw API keys, request bodies, or upstream secrets.
- Do not expose internal exception messages to clients.
- Enforce application ownership on every management query.
- Use forward-only Flyway migrations; never edit V1 or V2 after application.
- Keep JWT management authentication separate from API-key gateway authentication.

## Acceptance criteria

- A developer can create an upstream and route through authenticated management APIs.
- A request with a valid API key reaches only a route belonging to that key's application.
- Invalid, revoked, expired, or suspended credentials/resources are rejected before upstream forwarding.
- Route matching is deterministic and method-aware.
- Query strings and supported request bodies are forwarded correctly.
- Sensitive and hop-by-hop headers are not forwarded.
- Timeouts and upstream failures produce stable, documented responses.
- `mvn verify` passes locally and in GitHub Actions, including PostgreSQL-backed tests and mock-upstream gateway tests.
