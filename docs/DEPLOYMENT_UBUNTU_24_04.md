# Velora 2.0 — Ubuntu 24.04 LTS Isolated Deployment Guide (Port 3012 + PostgreSQL `velora2`)

This guide deploys **Velora 2.0** on host port **3012** with its own independent PostgreSQL database **`velora2`**, without modifying your existing `velora` database or running services.

## 1. Read-Only Pre-Deployment Inspection

```bash
# Confirm port 3012 is completely FREE before starting
ss -tulnp | grep ':3012' || echo "Port 3012 is free"

# Inspect existing PostgreSQL databases (READ-ONLY)
sudo -u postgres psql -l

# Inspect existing Docker containers and networks (READ-ONLY)
docker ps -a
docker network ls

# Inspect existing Nginx sites (READ-ONLY)
ls -la /etc/nginx/sites-enabled/
```

If port `3012` is already used by another app, stop and choose a different unused port in `.env` (`VELORA2_HOST_PORT`).

## 2. Create Independent PostgreSQL Database `velora2` & Load All Tables

Never run commands against the existing `velora` database.

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE velora2_app WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
CREATE DATABASE velora2 OWNER velora2_app;
\c velora2
REVOKE ALL ON DATABASE velora2 FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE velora2 TO velora2_app;
SQL
```

Apply the complete schema exclusively to **`velora2`**:

```bash
PGPASSWORD='REPLACE_WITH_STRONG_PASSWORD' psql \
  -h 127.0.0.1 -U velora2_app -d velora2 \
  -f /opt/velora2/database/velora2_schema.sql
```

## 3. Verify Database Name, All 27 Tables & Every Field

Run these read-only checks to confirm every table and column exists inside `velora2`:

```bash
# 1. List all tables in velora2
PGPASSWORD='REPLACE_WITH_STRONG_PASSWORD' psql -h 127.0.0.1 -U velora2_app -d velora2 -c "\dt"

# 2. List every table, column name, data type, and nullability
PGPASSWORD='REPLACE_WITH_STRONG_PASSWORD' psql -h 127.0.0.1 -U velora2_app -d velora2 -c \
  "SELECT table_name, column_name, data_type, is_nullable
   FROM information_schema.columns
   WHERE table_schema = 'public'
   ORDER BY table_name, ordinal_position;"

# 3. Inspect a specific table (example: qualities)
PGPASSWORD='REPLACE_WITH_STRONG_PASSWORD' psql -h 127.0.0.1 -U velora2_app -d velora2 -c "\d+ qualities"
```

See [DATABASE_SCHEMA_GUIDE.md](DATABASE_SCHEMA_GUIDE.md) for the complete ERD and table/field data dictionary.

## 4. Clone & Configure in `/opt/velora2`

```bash
sudo mkdir -p /opt/velora2 /opt/velora2/backups /opt/velora2/logs
sudo chown "$USER":"$USER" /opt/velora2
git clone <YOUR_GITHUB_REPO_URL> /opt/velora2
cp /opt/velora2/.env.example /opt/velora2/.env
chmod 600 /opt/velora2/.env
```

Edit `/opt/velora2/.env`:
- `NODE_ENV=production`
- `VELORA2_HOST_PORT=3012`
- `APP_URL=https://velora2.your-domain.com` (or `http://SERVER_IP:3012` for internal LAN testing)
- `CORS_ALLOWED_ORIGINS=https://velora2.your-domain.com`
- `VELORA_ADMIN_USERNAME` and a strong `VELORA_ADMIN_PASSWORD` (or leave blank to claim via the one-time setup screen)
- `PGHOST=127.0.0.1`, `PGPORT=5432`, `PGDATABASE=velora2`, `PGUSER=velora2_app`, `PGPASSWORD=<STRONG_PASSWORD>`

## 5. Build & Start on Port 3012

```bash
cd /opt/velora2
docker compose up -d --build
curl -fsS http://127.0.0.1:3012/api/health
```

Both the server inside the container and the host mapping listen on port `3012` (`127.0.0.1:3012:3012`).

## 6. Dedicated Nginx Reverse Proxy & HTTPS

```bash
sudo cp /opt/velora2/nginx/velora2.conf /etc/nginx/sites-available/velora2
sudo ln -s /etc/nginx/sites-available/velora2 /etc/nginx/sites-enabled/velora2
sudo nginx -t
sudo systemctl reload nginx
```

Enable HTTPS with Certbot (`certbot --nginx -d velora2.your-domain.com`) so HTTP-only cookies work securely over TLS.

## 7. Daily Backup for `velora2` Only

```bash
pg_dump -h 127.0.0.1 -U velora2_app -Fc velora2 \
  > "/opt/velora2/backups/velora2_$(date +%F).dump"
```

## 8. Safe Rollback

```bash
cd /opt/velora2
docker compose down
git checkout <PREVIOUS_TAG_OR_COMMIT>
docker compose up -d --build
```
