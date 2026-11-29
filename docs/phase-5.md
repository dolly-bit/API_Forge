# Phase 5 — subscriptions, monthly quotas, and usage events

## Scope

Phase 5 adds application-scoped subscription plans and durable monthly request metering. It does not implement payment processing, invoices, automatic renewals, or customer self-service upgrades.

## Plans and subscriptions

The V4 Flyway migration creates and seeds three active demo plans:

| Code | Display name | Monthly request limit |
|---|---|---:|
| FREE | Free | 10,000 |
| PRO | Pro | 100,000 |
| ENTERPRISE | Enterprise | 1,000,000 |

These are initial product defaults for the demo, not researched market prices or contractual service tiers.

A subscription belongs to an application rather than an API key. All keys belonging to an application share its monthly quota. The migration backfills existing applications with a Free subscription; new application creation inserts the application and Free subscription in one Spring transaction.

Plan assignment is restricted to the existing `ADMIN` role:

`PUT /api/v1/admin/applications/{applicationId}/subscription/plan`

Request body:

```json
{"planCode":"PRO"}
```

The assignment takes effect immediately for the current UTC calendar month. If the application's already-consumed request count exceeds the target plan's limit, the change is rejected with HTTP 409. When a monthly usage row already exists, its quota snapshot is updated in the same transaction.

## Monthly quota reservation

The request lifecycle is:

1. Authenticate the API key and resolve its application.
2. Resolve an active route and upstream within that application.
3. Apply the Redis fixed-window limit (API key + route).
4. Read and validate the request body and construct the validated HTTPS target.
5. Reserve one application-level monthly request in PostgreSQL.
6. Insert a durable `PENDING` usage event in the same database transaction.
7. Call the upstream and finalize the event with response status and duration.

The monthly period is a UTC calendar month. A row in `monthly_usage` stores the period's quota snapshot so a later plan change does not silently rewrite historical usage periods.

Reservation uses an insert-on-conflict to initialize the period row and a conditional SQL `UPDATE ... RETURNING` to increment only when `request_count < quota_limit`. PostgreSQL serializes conflicting row updates, so concurrent requests cannot overshoot the limit. The usage-event insert shares the same transaction; if it fails, the increment rolls back.

The Redis short-window rate limiter and PostgreSQL monthly quota are separate controls with different scopes and response headers.

## Usage event semantics

Only requests that pass authentication, route/upstream checks, Redis rate limiting, request-body checks, and target validation reach monthly reservation. Invalid or rate-limited requests do not consume monthly quota.

A reserved request counts even if the upstream responds with 4xx/5xx, times out, or fails after the reservation. The gateway attempts to finalize the event with the response status and elapsed time. If the process exits before finalization, the request remains counted and the event stays `PENDING`; a reconciliation worker is not part of this phase yet.

If PostgreSQL is unavailable during reservation, the gateway fails closed with HTTP 503 rather than forwarding without metering. If finalization fails after the upstream response, the gateway logs the failure and preserves the already-reserved request count; the event may remain pending.

## API surface

| Endpoint | Purpose | Access |
|---|---|---|
| `GET /api/v1/plans` | List active plans | Authenticated |
| `GET /api/v1/applications/{id}/subscription` | Read active subscription | Application owner |
| `GET /api/v1/applications/{id}/usage` | Read current-month usage | Application owner |
| `GET /api/v1/applications/{id}/usage/events?page=0&size=20` | Paginated usage events (size 1–100) | Application owner |
| `PUT /api/v1/admin/applications/{id}/subscription/plan` | Assign a plan | ADMIN role |

Gateway monthly quota headers:

- `X-Quota-Limit`
- `X-Quota-Remaining`
- `X-Quota-Reset` — seconds until the next UTC month
- `X-Quota-Reset-Date` — first day of the next UTC month

Monthly quota exhaustion returns HTTP 429, `Retry-After`, and `{"error":"monthly_quota_exceeded"}`.

## Tests

- Gateway unit tests cover monthly quota rejection and ensure no upstream call is made when quota is exhausted.
- Routing integration tests cover automatic Free subscription assignment, plan listing, owner-scoped subscription and usage reads, and ADMIN-only plan changes.
- Subscription service integration tests verify plan upgrades and reject downgrades below already-consumed usage.
- `UsageServiceIntegrationTest` uses PostgreSQL Testcontainers and 40 concurrent reservations against a 10-request quota; exactly 10 must be admitted, 30 rejected, and exactly 10 counter increments and usage events persisted.
- Existing authentication, routing, Redis limiter, and real-HTTPS gateway tests remain in the suite.

## Known limitations and follow-up

- No billing provider, invoices, payments, prorations, refunds, or automatic plan renewals.
- No self-service plan changes; only an ADMIN can assign plans.
- No retention policy, archival pipeline, aggregation tables, or reconciliation worker for stale pending events.
- The request path now performs PostgreSQL work for both reservation and event finalization. Load testing and database-pool sizing are required before production deployment.
- The current quota is a count of admitted gateway requests; it does not meter bytes, compute time, endpoint weights, or billing units.

## Verification

GitHub Actions run `46255729742` on commit `53ff04e7f1176b89462591031cbf953d8ba75ac6` completed successfully with `mvn --batch-mode --no-transfer-progress verify`: **38 tests, 0 failures, 0 errors, 0 skipped**. This run includes the V4 migration, PostgreSQL Testcontainers concurrency test, plan assignment tests, gateway tests, and the existing regression suite.
