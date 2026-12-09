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
