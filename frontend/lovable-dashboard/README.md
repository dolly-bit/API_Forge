# APIForge Lovable dashboard

This is the primary APIForge React + TanStack Start frontend. The repository-level frontend scripts in `../package.json` forward to this app.

## Development

Prerequisites: Node.js 22+ and Bun. From the repository root:

```powershell
cd frontend
npm run install:dashboard
npm run dev
```

Open http://localhost:5173. For local Spring Boot development, set `CORS_ALLOWED_ORIGINS=http://localhost:5173` in the backend process and select **My API server** in the connection picker.

For a deployed frontend, set `VITE_API_BASE_URL` at build time to the backend origin. Set `CORS_ALLOWED_ORIGINS` on the backend to the exact frontend origin.

## Features

The live dashboard connects to Spring Boot for authentication, applications, API keys, upstreams, routes, plans, subscriptions, usage, activity, and gateway requests. The landing-page request animation is a simulation; the application-level playground sends real requests with a user-entered API key.

See [../README.md](../README.md) for the backend limitations and complete local setup.
