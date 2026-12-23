# Velora 2.0 — Ubuntu 24.04 LTS Isolated Deployment Guide

This guide deploys **Velora 2.0** alongside existing production applications and the existing `velora` database without interrupting or modifying unrelated services.

## 1. Read-Only Pre-Deployment Inspection

```bash
# Check used TCP ports (confirm 3042 or your chosen VELORA2_HOST_PORT is unused)
ss -tulnp

# Inspect existing PostgreSQL databases (READ-ONLY)
sudo -u postgres psql -l

# Check existing Docker containers and networks (READ-ONLY)
docker ps -a
docker network ls

# Check existing Nginx configs (READ-ONLY)
ls -la /etc/nginx/sites-enabled/
```

Stop and pick an unused port or name if any conflict exists.

## 2. Create Independent PostgreSQL Database `velora2`

Never run commands against the existing `velora` database.

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE velora2_app WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
CREATE DATABASE velora2 OWNER velora2_app;
\c velora2
REVOKE ALL ON DATABASE velora2 FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE velora2 TO velora2_app;
SQL

# Apply the Velora 2.0 schema exclusively to velora2
PGPASSWORD='REPLACE_WITH_STRONG_PASSWORD' psql \
  -h 127.0.0.1 -U velora2_app -d velora2 \
  -f /opt/velora2/database/velora2_schema.sql
```

## 3. Clone & Configure in Isolated Directory `/opt/velora2`

```bash
sudo mkdir -p /opt/velora2 /opt/velora2/backups /opt/velora2/logs
sudo chown "$USER":"$USER" /opt/velora2
git clone <YOUR_GITHUB_REPO_URL> /opt/velora2
cp /opt/velora2/.env.example /opt/velora2/.env
chmod 600 /opt/velora2/.env
```

Edit `/opt/velora2/.env`:
- Set `NODE_ENV=production`
- Set `APP_URL=https://velora2.your-domain.com`
- Set `CORS_ALLOWED_ORIGINS=https://velora2.your-domain.com`
- Set `VELORA_ADMIN_USERNAME` and a strong `VELORA_ADMIN_PASSWORD` (or leave blank to claim via the one-time setup form)
- Set `PGDATABASE=velora2`, `PGUSER=velora2_app`, and `PGPASSWORD`

## 4. Build & Start Isolated Container

```bash
cd /opt/velora2
docker compose up -d --build
curl -fsS http://127.0.0.1:3042/api/health
```

## 5. Dedicated Nginx Configuration & TLS

```bash
sudo cp /opt/velora2/nginx/velora2.conf /etc/nginx/sites-available/velora2
sudo ln -s /etc/nginx/sites-available/velora2 /etc/nginx/sites-enabled/velora2
sudo nginx -t
sudo systemctl reload nginx
```

Then enable HTTPS (for example via `certbot --nginx -d velora2.your-domain.com`) so cookies transmit securely over TLS.

## 6. Automated Daily Backups

```bash
# Dedicated backup for velora2 only (never touches other databases)
pg_dump -h 127.0.0.1 -U velora2_app -Fc velora2 \
  > "/opt/velora2/backups/velora2_$(date +%F).dump"
```

## 7. Safe Rollback Procedure

```bash
cd /opt/velora2
docker compose down
git checkout <PREVIOUS_TAG_OR_COMMIT>
docker compose up -d --build
```
