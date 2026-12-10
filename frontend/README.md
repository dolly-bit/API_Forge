# APIForge Console

The APIForge web console is a React + TypeScript application for managing the APIForge Spring Boot platform.

## Stack

- React 19, TypeScript, Vite
- Recharts for request activity visualization
- Lucide icons
- Custom responsive design system (DM Sans / Manrope / DM Mono)

## Run locally

Start the APIForge backend and its PostgreSQL + Redis dependencies first. From the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite development server proxies `/api`, `/gateway`, and `/actuator` requests to `http://localhost:8080`.

For a separately hosted API, configure `VITE_API_BASE_URL` to the backend origin at build time. The backend must set `CORS_ALLOWED_ORIGINS` to the exact frontend origin (for example, the deployed Vercel URL). Do not use a wildcard origin.

## Implemented screens

- JWT registration and login
- Application creation and selection
- One-time API key generation and key revocation
- Upstream and route creation, listing, and enable/disable controls
- Monthly quota and recent usage-event visibility
- API playground that sends real requests through `/gateway/{routeKey}/...` and displays rate-limit / quota response headers

## Data and demo limitations

The console does not fabricate analytics. The dashboard charts and request log are derived from the latest 50 usage events returned by the current backend pagination endpoint; they are not a complete historical analytics query. The API playground requires a real active API key, an active route, and an upstream hostname permitted by the backend allowlist.

The access token is stored in browser local storage for this portfolio demo. Do not use this approach as a blanket recommendation for high-risk production browser applications; evaluate an HttpOnly, Secure, SameSite cookie/BFF design for production use. API keys entered into the playground are held in component state and are not persisted by the console.

## Build

```powershell
npm run build
```
