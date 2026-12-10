# APIForge gateway load test

This is an opt-in k6 smoke/load profile. It exercises a real configured gateway route and therefore consumes the test application's rate-limit and monthly quota. **Never point it at production or a shared application.** Create a disposable application, upstream, route, and API key first.

## Requirements

- k6 installed locally: https://grafana.com/docs/k6/latest/set-up/install-k6/
- APIForge running with a reachable, allowlisted HTTPS upstream.
- A disposable API key and route whose upstream can tolerate repeated GET requests.
- Enough monthly quota and gateway rate-limit capacity for the test.

## Run (PowerShell)

```powershell
$env:BASE_URL = "http://localhost:8080"
$env:API_KEY = "af_live_your_disposable_key"
$env:ROUTE_KEY = "loadtest"
k6 run --summary-export=load-test-summary.json .\load-tests\gateway.js
```

The profile ramps to 20 virtual users over 30 seconds, holds for 60 seconds, then ramps down over 30 seconds. Thresholds are initial guardrails, not universal service-level objectives:

- HTTP request failure rate below 1%.
- p95 request duration below 1 second.
- Successful checks above 99%.

The response check treats non-5xx responses as transport success so expected 429 quota/rate-limit responses remain visible in the summary; inspect status-code counts and ensure the test did not exhaust the disposable application's quota. For a capacity test, first raise the disposable app's limits and rate-limit settings intentionally.

## Evidence to retain

Record the commit SHA, machine/runner, k6 version, configured VUs/stages, request count, throughput, p50/p95/p99 latency, HTTP status counts, failure rate, and concurrent Hikari/Redis saturation metrics. Repeat at least three times. Do not publish a capacity claim from one run or from a laptop run without environment details.
