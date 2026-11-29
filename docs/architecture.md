# Architecture

## Current runtime architecture

```mermaid
flowchart LR
    Client[Developer / Client] --> API[Spring Boot API]
    API --> PG[(PostgreSQL)]
    API --> Redis[(Redis)]
    API --> Actuator[Actuator health and probes]
```

The application is a modular monolith. PostgreSQL is the source of truth for users, applications, API keys, routes, subscriptions, monthly usage counters, and durable usage events. Redis provides shared short-window rate-limit state. The gateway applies both controls: Redis limits each API-key + route pair, while PostgreSQL meters the monthly quota shared by every key in an application.

## Management request lifecycle

1. The embedded servlet container accepts an HTTP request.
2. Spring Security validates the JWT and role requirements.
3. Spring MVC routes the request to a controller.
4. Request DTO validation is performed at the boundary when applicable.
5. Services enforce application ownership and transactional domain rules.
6. `GlobalExceptionHandler` maps known request errors to a stable `ApiError` response.
7. Actuator exposes operational health separately from the versioned product API.

## Gateway request lifecycle

1. Authenticate the API key and resolve its application.
2. Resolve an active method-aware route and upstream within that application.
3. Atomically apply the Redis fixed-window limit scoped to API key + route.
4. Read and validate the request body and construct the validated HTTPS target.
5. Atomically reserve one request from the application's UTC calendar-month quota in PostgreSQL.
6. Insert a `PENDING` usage event in the same transaction as the quota increment.
7. Forward to the upstream and finalize the event with status and elapsed duration.

Redis and PostgreSQL protect different scopes and have different failure behavior. Redis failures and quota-reservation failures both fail closed with HTTP 503. Monthly quota exhaustion returns HTTP 429. A reserved request counts even when the upstream fails; an interrupted process may leave a durable `PENDING` event that requires later reconciliation.

## Design constraints

- Keep controllers thin; domain behavior belongs in services.
- Persist schema changes only through forward-only Flyway migrations.
- Disable Open Session in View.
- Use UTC timestamps in persistence.
- Do not expose exception messages or stack traces to API clients.
- Add readiness dependencies deliberately as the application gains required infrastructure.
