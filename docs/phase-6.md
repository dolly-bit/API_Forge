# Phase 6 — Analytics and Operational Visibility

## Scope

Phase 6 adds read-only analytics over the existing `usage_events` table. It does not introduce a second event store or change monthly quota accounting.

All endpoints require the authenticated user to own the application. An unknown application and an application owned by another user both return 404, matching the existing usage API.

## Endpoints

All endpoints require ISO-8601 `from` and `to` query parameters. The interval is half-open: `from` is inclusive and `to` is exclusive. Windows longer than 366 days are rejected.

| Endpoint | Description |
|---|---|
| `GET /api/v1/applications/{id}/analytics/summary?from=...&to=...` | Request totals and outcome counts/rates |
| `GET /api/v1/applications/{id}/analytics/latency?from=...&to=...` | Average, p50, p95 and p99 recorded duration |
| `GET /api/v1/applications/{id}/analytics/routes?from=...&to=...` | Counts and latency grouped by route and method |
| `GET /api/v1/applications/{id}/analytics/timeseries?from=...&to=...&granularity=day` | Hourly or daily request buckets |

Timeseries granularity accepts only `hour` or `day`. Buckets are grouped in UTC. Empty buckets are not synthesized; only intervals containing events are returned.

## Metric definitions

- Total requests: all usage events in the requested interval, including pending events.
- Successful requests: recorded HTTP status 200–399.
- Failed requests: recorded HTTP status 400–599.
- Unclassified requests: recorded HTTP status 100–199.
- Interrupted requests: events whose state is `INTERRUPTED`; this is a separate operational count and may overlap the failed count.
- Pending requests: events whose state is `PENDING`.
- Success and error rates use successful + failed requests as the denominator. Pending and unclassified events are excluded. If there are no classified requests, both rates are zero.
- Latency statistics include only events with a non-null `duration_ms`.

The stored duration measures upstream execution and response-body reading. It is not end-to-end gateway latency and should not be described as such.

## Query implementation

Aggregations execute in PostgreSQL using filtered counts, AVG and `percentile_cont`. The application does not load every event into memory to calculate analytics. Existing Phase 5 indexes are retained; no new index or migration is added without query-plan or benchmark evidence.

## Operational limitations

- Pending events can remain pending if gateway event finalization fails. This phase reports them but does not add a reconciliation worker.
- Timeseries results do not include zero-filled periods.
- Analytics are request-event based; they do not measure bytes transferred, CPU time, or weighted compute units.
- The 366-day maximum limits the cost of a single API query but does not replace load testing or database query-plan review.

## Verification status

- Local verification on 2026-12-01: `mvn --batch-mode verify` completed successfully with **40 tests, 0 failures, 0 errors, and 0 skipped**. The Spring Boot executable JAR was packaged successfully.
- This result was produced on the synchronized `development` branch at the time of the run.
- GitHub Actions verification for the development-branch commit is pending; the CI workflow now includes pushes and pull requests targeting `development`.
- Phase 6 is implemented on `development`. It should not be described as merged to `main` until a merge is completed and verified.


## Dashboard integration

The main-branch developer console now consumes these analytics endpoints in Live mode:

- Summary totals and classified success/error rates.
- Average, p50, p95, and p99 recorded upstream duration.
- Per-route request counts and latency.
- UTC daily request timeseries.

The Usage page displays a rolling 30-day window and keeps monthly quota consumption separate from analytics. The dashboard's Demo mode calculates equivalent metrics locally and is clearly a simulation, not production traffic. CI build and tests are the automated acceptance gate; they do not replace browser-based end-to-end validation.
