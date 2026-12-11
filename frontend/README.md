# APIForge Console

The primary frontend is the Lovable-built React 19 + TypeScript + TanStack Start dashboard in `lovable-dashboard/`. The `frontend/package.json` scripts forward to that app, so the repository's existing frontend entry point now launches the new dashboard. Install Bun (the Lovable app's committed lockfile is `bun.lock`); the root scripts call Bun for install, dev, build, lint, and tests.

## Run locally

Start PostgreSQL and Redis, then start the Spring Boot API in one PowerShell terminal. Set CORS before launching the API:

```powershell
$env:CORS_ALLOWED_ORIGINS = "http://localhost:5173"
mvn spring-boot:run
```

If you have not already set `JWT_SECRET` in that terminal, generate one before starting Spring Boot. The API's default local address is `http://localhost:8080`.

In a second terminal:

```powershell
cd frontend
npm run install:dashboard
npm run dev
```

Open http://localhost:5173. The dashboard defaults to Demo mode. Choose **My API server** on the login/signup screen or in Settings, and keep the API URL as `http://localhost:8080` for local development. Register or sign in against the live server.

Spring Boot does not automatically load a plain `.env` file. The `CORS_ALLOWED_ORIGINS` value must be present in the environment of the running JVM. For a deployed frontend, set `VITE_API_BASE_URL` at build time to the backend origin and set `CORS_ALLOWED_ORIGINS` on the backend to the exact HTTPS frontend origin; do not use wildcard CORS.

## Connected features

In Live mode, the dashboard uses the Spring API for:

- Registration, login, and current-user details
- Application creation and listing
- API-key creation, listing, and revocation
- Upstream and route creation, listing, and enable/disable controls
- Active plans, subscription details, quota usage, and paginated usage events
- A per-application gateway playground that sends real requests to `/gateway/{routeKey}/...` using an API key entered for that request

The gateway playground does not save the API key. The landing page's animated request demo is intentionally a simulation and does not generate backend traffic.

## Important backend constraints

- New registrations receive the `USER` role. Plan assignment is an administrator-only endpoint; the UI exposes assignment controls only to an `ADMIN`.
- The Settings screen currently reads account details and lets you configure the API connection. Profile/password editing is not implemented by the backend.
- Usage charts are derived from the latest 100 usage events currently fetched by the dashboard, not from a full historical analytics aggregation.
- Upstream URLs must use HTTPS and their hostnames must be included in the backend's `GATEWAY_ALLOWED_HOSTS` allowlist.

## Build and checks

From `frontend/`:

```powershell
npm run build
npm test
```

The exported Lovable source currently has repository-wide Prettier formatting violations, so lint is not a CI gate yet. Build and test are the enforced frontend checks. The dashboard stores the JWT access token in browser local storage for this portfolio implementation. Evaluate an HttpOnly, Secure, SameSite cookie/BFF design before using this as a high-risk production authentication architecture.
