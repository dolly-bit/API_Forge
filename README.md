# APIForge

APIForge is a developer-facing API access platform built with Java and Spring Boot. It provides account authentication, application-scoped API keys, controlled upstream routing, and distributed rate limiting, with application subscriptions, monthly quota enforcement, and durable usage events.

## Current milestone

**Phase 7 — security hardening: in progress on `development`.** JWT fallback removal and Redis-backed authentication throttling are implemented. GitHub Actions passed `mvn verify` with 49 tests (0 failures, 0 errors, 0 skipped) on the current implementation.

The platform supports account registration and login, stateless JWT access tokens, role-based authorization, application ownership, API-key creation/listing/revocation, owner-managed upstreams and routes, and an API-key-authenticated reverse-proxy gateway. The gateway enforces an atomic Redis-backed fixed-window limit per API key and route, plus a PostgreSQL-backed monthly request quota shared by all API keys in an application.

## Stack

- Java 21 and Spring Boot 3.5
- Maven
- Spring Security and OAuth2 Resource Server JWT support
- PostgreSQL and Flyway
- Redis
- Apache HttpClient 5
- Docker Compose
- JUnit 5, Mockito, MockWebServer, and Testcontainers

## Local development

Prerequisites: JDK 21, Docker Engine/Desktop, and Maven 3.9+.

Copy the example environment file, then start infrastructure. Docker Compose reads the resulting `.env` file automatically:

```powershell
Copy-Item .env.example .env
docker compose up -d
```

Review the port values first if those ports are already used on your machine.

Set the environment variables from `.env.example` in your shell or IDE run configuration, then start the API:

```bash
mvn spring-boot:run
```

Run tests and verification:

```bash
mvn --batch-mode verify
```

Spring Boot does not automatically load a plain `.env` file. Docker Compose reads it automatically; for a locally launched JVM, export the variables in your shell or configure them in the IDE. For the local dashboard, also set `$env:CORS_ALLOWED_ORIGINS = "http://localhost:5173"` in the same PowerShell terminal before starting the API.

## Authentication API

Management endpoints require a JWT access token:

```http
Authorization: Bearer <access-token>
```

### Register

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "email": "developer@example.com",
  "displayName": "API Developer",
  "password": "use-a-long-unique-password"
}
```

### Login

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "developer@example.com",
  "password": "use-a-long-unique-password"
}
```

Registration and login return a short-lived JWT. Passwords are hashed with BCrypt (work factor 12). Access tokens use HS256, an issuer, user UUID subject, role claim, issued-at time, and expiry. The default lifetime is 15 minutes.

### Applications

- `POST /api/v1/applications` — create an application owned by the authenticated user.
- `GET /api/v1/applications` — list only the authenticated user's applications.

### API keys

- `POST /api/v1/applications/{applicationId}/keys` — create an API key.
- `GET /api/v1/applications/{applicationId}/keys` — list key metadata.
- `DELETE /api/v1/applications/{applicationId}/keys/{keyId}` — revoke a key.

An API key is returned in plaintext only when created. APIForge stores only its SHA-256 hash and a short display prefix. The key cannot be retrieved later. Expired and revoked keys fail validation. API keys are scoped to an application owned by the authenticated user.

### Upstreams, routes, and gateway

- `POST/GET /api/v1/applications/{applicationId}/upstreams` — create and list upstream services.
- `PATCH /api/v1/applications/{applicationId}/upstreams/{upstreamId}/status` — enable or disable an upstream.
- `POST/GET /api/v1/applications/{applicationId}/upstreams/{upstreamId}/routes` — create and list method-aware routes.
- `PATCH /api/v1/applications/{applicationId}/upstreams/{upstreamId}/routes/{routeId}/status` — enable or disable a route.

Set `GATEWAY_ALLOWED_HOSTS` to a comma-separated list of exact hostnames (for example, `api.example.com,files.example.com`). Upstream URLs must use HTTPS, and an empty allowlist rejects every destination. The gateway validates DNS results through the resolver used for the actual outbound socket connection and rejects known non-public address ranges. This is defense in depth, not a complete SSRF guarantee; production deployments still need outbound network restrictions.

Clients call `/gateway/{routeKey}/...` with `X-API-Key: af_live_...`. The route is selected by application scope and HTTP method; the caller cannot provide an upstream hostname. The gateway limits request bodies to 1 MiB and upstream response bodies to 5 MiB, strips platform credentials and hop-by-hop headers, and disables upstream redirects.

### Distributed rate limiting (Phase 4)

The gateway checks an atomic Redis-backed fixed window for each API key + route before reading the request body or contacting the upstream. The default is 60 requests per 60-second window; configure it with `GATEWAY_RATE_LIMIT_REQUESTS` and `GATEWAY_RATE_LIMIT_WINDOW` (ISO-8601 duration, for example `PT1M`).

Allowed responses include `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset`. Rejected requests return HTTP 429 with `Retry-After` and the rate-limit headers. Redis failures fail closed with HTTP 503. Redis keys use API-key and route UUIDs, not raw API key values.

The fixed-window counter is atomic through a Redis Lua script and shared by independent APIForge limiter instances using the same Redis. Its known trade-off is boundary bursting: a client may consume one full window immediately before expiry and another immediately after it. This is not a token bucket.

### Authentication rate limiting (Phase 7)

Login and registration share an atomic Redis fixed-window limit. The default is 10 combined attempts per client IP per minute; configure it with `AUTH_RATE_LIMIT_REQUESTS` and `AUTH_RATE_LIMIT_WINDOW` (ISO-8601 duration, for example `PT1M`). Rejected requests return HTTP 429 with `Retry-After`; Redis failures fail closed with HTTP 503. Redis keys contain a SHA-256 hash of the client address, not the raw address. The filter uses the servlet connection address and deliberately does not trust `X-Forwarded-For`; configure a trusted-proxy boundary before deploying behind a reverse proxy. IP-only throttling is a first layer, not a complete credential-stuffing defense, and shared NATs can share a limit.

### Subscriptions and monthly usage (Phase 5)

- `GET /api/v1/plans` — list active plans and their monthly request limits.
- `GET /api/v1/applications/{applicationId}/subscription` — view the application's active subscription.
- `GET /api/v1/applications/{applicationId}/usage` — view current UTC-month consumption, remaining quota, and reset date.
- `GET /api/v1/applications/{applicationId}/usage/events?page=0&size=20` — view paginated request events.
- `PUT /api/v1/admin/applications/{applicationId}/subscription/plan` — administrator-only plan assignment using `{"planCode":"PRO"}`.

New applications receive the seeded Free plan in the same database transaction as application creation. Existing applications receive a Free subscription through the V4 migration. The initial demo quotas are Free (10,000), Pro (100,000), and Enterprise (1,000,000) requests per UTC calendar month; these are seeded demo defaults, not payment or commercial billing tiers.

Monthly quota is scoped to the application, so its API keys share one counter. PostgreSQL performs a conditional atomic increment; concurrent requests cannot increment beyond the stored quota. The monthly counter and usage-event insert are committed in one transaction. Usage is reserved after API-key authentication, route resolution, Redis rate limiting, request-body validation, and target URL validation, but before contacting the upstream. An admitted request counts even if its upstream later returns an error or times out. Requests rejected before reservation do not consume monthly quota.

Allowed gateway responses include `X-Quota-Limit`, `X-Quota-Remaining`, `X-Quota-Reset` (seconds until reset), and `X-Quota-Reset-Date`. Monthly-quota rejections return HTTP 429 with `{"error":"monthly_quota_exceeded"}` and `Retry-After`. This is separate from the Redis short-window `RateLimit-*` headers and `rate_limit_exceeded` response. PostgreSQL accounting failures fail closed with HTTP 503.

A usage event starts as `PENDING` and is finalized with the upstream status and duration. If the process stops before finalization, the reservation remains counted and the event remains pending for later reconciliation. No payment processor, automated billing, refunds, or self-service plan upgrades are implemented.

## Security configuration

Set `JWT_SECRET` to a unique cryptographically random value of at least 32 bytes in every environment. The application has no committed fallback and fails startup if the value is missing or too short. Keep health details disabled in externally accessible environments.

New users receive the `USER` role. Administrative role assignment is an operational task and is not exposed as public self-service registration.

## Engineering principles

- Keep configuration externalized; no production secrets in source control.
- Use forward-only Flyway migrations; never edit an applied migration.
- Keep controllers thin and enforce resource ownership in the service/repository layer.
- Keep JWT authentication separate from API-key authentication.
- Never store raw API keys or return them after their initial creation response.
- Test behavior at unit, integration, and concurrency levels as features are added.

## Roadmap

1. Foundation and architecture — complete
2. Authentication, authorization, and API keys — complete
3. Safe upstream routing and gateway behavior — merged
4. Atomic distributed rate limiting with Redis — complete and merged
5. Plans, monthly quotas, and durable usage events — complete
6. Usage analytics and operational visibility — backend endpoints and dashboard integration implemented; analytics use a rolling 30-day UTC window, with route and latency breakdowns. See [Phase 6](docs/phase-6.md).
7. Security, reliability, and performance hardening — JWT fallback removal, authentication throttling, DNS filtering, redirect protection, and abandoned-event reconciliation implemented. External egress controls, deployment verification, and measured load testing remain release gates. See [Phase 7](docs/phase-7.md).
8. Frontend console and portfolio delivery — Lovable dashboard, live gateway playground, application feature navigation, usage analytics, and CI build/test coverage implemented. Browser end-to-end validation and production hosting remain release tasks.

See `docs/` for architecture and milestone notes.


## Web console

The primary React 19 + TypeScript + TanStack Start console is available in [frontend/](frontend/), built from the Lovable dashboard under `frontend/lovable-dashboard/`. It connects to the existing Spring endpoints for authentication, applications, API keys, upstreams, routes, plans, subscriptions, usage, and activity. Each application also has a live gateway playground that sends requests using an API key entered for that request. The landing page's animated gateway preview is explicitly a simulation, not real traffic.

See [frontend/README.md](frontend/README.md) for local setup and live API configuration. For cross-origin hosting, set `VITE_API_BASE_URL` at frontend build time to the backend origin and `CORS_ALLOWED_ORIGINS` on the backend to the exact frontend origin; the backend does not enable wildcard CORS. Plan assignment remains administrator-only, and profile editing is not implemented.

## Production deployment template

A hardened single-host Compose template is provided in [compose.production.yaml](compose.production.yaml), with setup instructions and external infrastructure requirements in [docs/deployment-production.md](docs/deployment-production.md).

The production template requires explicit database credentials, a Redis password, and a JWT signing secret. PostgreSQL and Redis have no published host ports; the API binds to host loopback for a TLS-terminating reverse proxy. The API container uses a read-only root filesystem, drops Linux capabilities, and runs as the non-root Dockerfile user.

**Important:** this Compose configuration does not enforce outbound network restrictions. Production still requires host/cloud egress controls to block private, loopback, link-local, metadata, and internal destinations. Do not describe the gateway as completely SSRF-proof.
