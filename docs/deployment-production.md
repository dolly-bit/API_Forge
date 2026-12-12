# Production deployment

This is a Docker Compose deployment template for a single-host production-like environment. It is not a substitute for a managed database, managed Redis, a cloud firewall, or a production secrets manager.

## What this configuration changes

- PostgreSQL and Redis have no published host ports. They are reachable only on the private Compose bridge network.
- Redis requires a password, and Spring Boot receives it through `spring.data.redis.password`.
- Database name, username, and password are required Compose inputs; there are no production Compose defaults for them.
- A JWT secret is required and must be at least 32 random bytes.
- The API binds to host loopback by default (`127.0.0.1:8080`) so a host reverse proxy can terminate TLS. It is not directly exposed to the public internet.
- The API container runs as the non-root user from the Dockerfile, drops Linux capabilities, uses a read-only root filesystem, and has a bounded writable `/tmp`.
- PostgreSQL and Redis data are persisted in named Docker volumes.
- Compose waits for PostgreSQL and Redis health checks before starting the API.

## Prepare secrets

Do not commit a production environment file. Store these values in your deployment platform's secret manager and inject them into the Compose process environment:

- `DB_NAME`
- `DB_USERNAME`
- `DB_PASSWORD`
- `REDIS_PASSWORD`
- `JWT_SECRET`
- `GATEWAY_ALLOWED_HOSTS` (exact comma-separated hostnames; set only destinations the gateway needs)

Generate independent high-entropy values for the database password, Redis password, and JWT signing secret. For example, on a trusted machine with OpenSSL:

```bash
openssl rand -base64 48
```

Use a separate generated value for each secret. Do not paste secrets into source control, issue comments, logs, or chat. The Compose file intentionally refuses to start when required values are missing.

Environment variables are visible to users with sufficient Docker daemon or host-level privileges (for example, through container inspection). Restrict Docker daemon access to trusted operators. For higher-assurance deployments, use a secrets manager or a supported mounted-secret integration and ensure the application is configured to read secrets from that mechanism; do not assume ordinary Compose environment variables are hidden from host administrators.

## Validate before starting

With the required variables injected into the shell, validate the fully rendered configuration:

```bash
docker compose -f compose.production.yaml config --quiet
```

Inspect the rendered configuration locally and ensure it contains no placeholder values or unintended published database/Redis ports. Be aware that rendered Compose output can contain secrets; do not upload or share it.

Build and start:

```bash
docker compose -f compose.production.yaml up -d --build
docker compose -f compose.production.yaml ps
docker compose -f compose.production.yaml logs --tail=100 api
```

The API is reachable on the host at `http://127.0.0.1:8080` by default. Configure the host reverse proxy to forward to that loopback address and terminate HTTPS there. Set `APP_PORT` if another local port is required.

## Required infrastructure controls outside this repository

The Compose bridge network is not an egress firewall. The gateway makes outbound HTTPS requests, so the host firewall, cloud security group, or container networking policy must independently deny outbound connections to:

- loopback and link-local destinations;
- RFC1918/private and carrier-grade NAT ranges;
- IPv6 unique-local, link-local, and other special-purpose ranges;
- cloud instance metadata endpoints;
- internal control planes, orchestration APIs, databases, Redis, and other non-public services.

Allow only the outbound DNS and HTTPS traffic required by the service. Verify the actual policy from inside the running API container or an equivalent isolated test environment. Do not assume that the application's DNS checks replace network-level egress controls.

The application uses the servlet connection address for authentication throttling and deliberately does not trust arbitrary `X-Forwarded-For`. Keep the reverse proxy as the only public ingress path, configure it to overwrite forwarded headers, and only add trusted-proxy support after exact proxy address ranges are configured and tested. Host-local processes and administrators may still be able to connect to the loopback-bound API.

## Operations checklist

Before exposing the service:

- Configure HTTPS and secure headers at the reverse proxy.
- Restrict SSH and Docker daemon access to trusted operators.
- Configure database and Redis backups, retention, encryption, and a tested restore procedure.
- Restrict access to the Docker network and host.
- Configure log retention and redaction; never log JWTs, API keys, passwords, or authorization headers.
- Monitor API health, database/Redis availability, disk usage, connection pools, rate-limit failures, and stale usage-event reconciliation.
- Set resource limits based on measured load rather than arbitrary guesses.
- Pin container images to reviewed versions or digests and establish a patch/update process.
- Run `mvn --batch-mode verify` and a deployment smoke test for every release.
- Test that PostgreSQL and Redis cannot be reached from outside the host/network.
- Test the host/cloud egress policy against loopback, private, link-local, metadata, and internal destinations.

## Backup and shutdown

Do not use `docker compose down -v` on a live deployment; it deletes named data volumes. For a routine stop, use:

```bash
docker compose -f compose.production.yaml down
```

This stops and removes containers and the Compose network while preserving named volumes. Back up PostgreSQL and Redis using application-consistent procedures before upgrades or destructive maintenance.


## Managed deployment: Render + Neon + Render Key Value

The repository includes a Render Blueprint at `render.yaml`. It deploys the Dockerized Spring Boot API on Render's **Free** web-service plan in the Singapore region, listens on Render's port 10000, and uses `/actuator/health` for HTTP health checks. Free Docker web services are supported, but they spin down after 15 minutes of inactivity and can take about a minute to wake. The Blueprint intentionally leaves external database and Redis host details for the operator to enter; it does not create another PostgreSQL database.

1. Keep using the existing Neon project. Set `DB_HOST` to the hostname only (without `jdbc:`, protocol, or port), `DB_PORT=5432`, and provide `DB_NAME`, `DB_USERNAME`, and `DB_PASSWORD` from that project's connection information. Do not paste the full Neon connection string into `DB_HOST`.
2. In Render, create a **Key Value** instance and explicitly select the **Free** plan in the **Singapore** region (same region as the API). Use its **internal connection URL** from the Connect menu. The free instance has 25 MB RAM and is in-memory only: restarts or maintenance can erase Redis data. For this demo, treat Redis as disposable cache/rate-limit state, not durable storage. Set `REDIS_HOST` to the hostname from that URL and `REDIS_PORT=6379`. For the default internal connection, leave `REDIS_PASSWORD` unset and keep `REDIS_SSL_ENABLED=false`. Do not use the external URL when the API and Key Value service are in the same Render region; internal traffic uses Render's private network. If you enable internal authentication, set the corresponding password and configure the Spring Redis username/password appropriately before enabling it.
3. Set `CORS_ALLOWED_ORIGINS` to the exact Vercel production origin (for example, `https://your-dashboard.vercel.app`), with no trailing slash. Add a separate comma-separated origin only if you intentionally want a preview/custom domain to access the API.
4. Set `GATEWAY_ALLOWED_HOSTS` to the exact upstream hostnames that this deployment should permit. Leave it empty if the gateway is not being demoed yet; an empty allowlist intentionally blocks gateway destinations.
5. Keep the generated `JWT_SECRET` private. Do not reuse local-development credentials or commit any production values.

Render Free Key Value is limited to one free instance per workspace, 25 MB RAM, and no persistent storage. Render may restart it and erase its data. The free API service also sleeps after 15 minutes of inactivity. These trade-offs are acceptable for a no-cost portfolio demonstration, but not a production SLA. Use the same region for the API and Key Value to enable private internal connectivity and reduce latency. Keep Neon in a nearby region where possible.

### Deploy the dashboard to Vercel

Import this repository into Vercel and set the project Root Directory to `frontend/lovable-dashboard`. Confirm the framework preset is **TanStack Start**. The frontend already depends on Nitro, which is required for Vercel's TanStack Start deployment. Set `VITE_API_BASE_URL` to the deployed Render API origin (for example, `https://apiforge-api.onrender.com`) in Vercel's Production environment and redeploy after changing it. This value is public and is expected to be present in the browser bundle; never put secrets in a `VITE_` variable.

After the first Vercel deployment, copy its exact HTTPS origin into Render's `CORS_ALLOWED_ORIGINS` and redeploy the API. Then open the deployed dashboard, switch from Demo mode to **My API server**, register a test account, create an application, and exercise the API-key and analytics flows. Verify the API directly at `https://<render-service>.onrender.com/actuator/health` first. A successful image build is not proof of a working database/Redis connection or browser integration.

### Deployment limitations

This setup is suitable for a portfolio demonstration, not a high-availability production API. The Render service is a single instance. The gateway still requires external network egress restrictions to prevent access to private/internal destinations. Configure and test those controls before accepting untrusted users or arbitrary gateway targets.
