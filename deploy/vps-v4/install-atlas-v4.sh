#!/usr/bin/env bash
# ==============================================================================
# Atlas Platform V4 (Full-Stack VPS Edition) — Zero-Docker Ubuntu 22.04 Installer
# Installs OpenJDK 21, PostgreSQL 16 (127.0.0.1:5432), Node 22, Maven,
# builds backend JAR + React 19 SPA, configures systemd, detects Nginx vs Caddy
# (adding ONLY atlas.sarvbiolabs.com without touching welcome.sarvbiolabs.com),
# hardens UFW, and installs nightly backups.
# ==============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[ERROR] Run this installer as root (e.g. sudo bash deploy/vps-v4/install-atlas-v4.sh)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
INSTALL_DIR="/opt/atlas"
DATA_DIR="/var/lib/atlas"
ENV_FILE="/etc/atlas/bootstrap.env"

echo "=================================================================="
echo "  Atlas Platform V4 — Zero-Docker Ubuntu 22.04 Native Installer"
echo "  Source: ${REPO_ROOT}"
echo "=================================================================="

# ------------------------------------------------------------------------------
# 1. Base packages, OpenJDK 21, Maven, PostgreSQL 16, Node 22
# ------------------------------------------------------------------------------
echo "[1/8] Installing system prerequisites, OpenJDK 21, Maven, PostgreSQL 16 & Node 22..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl gnupg2 ca-certificates lsb-release apt-transport-https ufw cron openssl

# OpenJDK 21 + Maven
apt-get install -y -qq openjdk-21-jdk-headless maven

# PostgreSQL 16 official PGDG repository (idempotent)
if ! dpkg -s postgresql-16 >/dev/null 2>&1; then
  install -d -m 0755 /usr/share/postgresql-common/pgdg
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    | gpg --dearmor --yes -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list
  apt-get update -qq
  apt-get install -y -qq postgresql-16 postgresql-client-16
fi

# Node.js 22 LTS (idempotent)
NODE_MAJOR="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/' || echo 0)"
if [[ "${NODE_MAJOR}" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi

# ------------------------------------------------------------------------------
# 2. System user & directory structure
# ------------------------------------------------------------------------------
echo "[2/8] Creating atlas system user and /var/lib/atlas storage directories..."
if ! id -u atlas >/dev/null 2>&1; then
  useradd --system --home-dir "${INSTALL_DIR}" --shell /usr/sbin/nologin atlas
fi

install -d -o atlas -g atlas -m 0750 "${INSTALL_DIR}"
install -d -o atlas -g atlas -m 0750 "${DATA_DIR}" "${DATA_DIR}/parquet" "${DATA_DIR}/uploads" "${DATA_DIR}/backups" "${DATA_DIR}/tmp"
install -d -o root -g atlas -m 0750 /etc/atlas

# ------------------------------------------------------------------------------
# 3. Generate / prompt /etc/atlas/bootstrap.env (NO hardcoded passwords in git)
# ------------------------------------------------------------------------------
echo "[3/8] Configuring ${ENV_FILE} (chmod 600)..."
if [[ ! -f "${ENV_FILE}" ]]; then
  ATLAS_DB_PASSWORD="$(openssl rand -hex 24)"
  ATLAS_SESSION_SECRET="$(openssl rand -hex 32)"

  prompt_secret() {
    local var_name="$1"
    local label="$2"
    local current_val="${!var_name:-}"
    if [[ -n "${current_val}" ]]; then
      return 0
    fi
    if [[ -t 0 ]]; then
      read -r -s -p "Enter initial password for ${label} (min 10 chars, leave empty to auto-generate): " input_val
      echo ""
      if [[ -z "${input_val}" ]]; then
        input_val="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9!@#%^*' | head -c 16)"
        echo "  -> Auto-generated strong password for ${label} (stored in ${ENV_FILE})"
      fi
      printf -v "${var_name}" '%s' "${input_val}"
    else
      printf -v "${var_name}" '%s' "$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9!@#%^*' | head -c 16)"
    fi
  }

  prompt_secret ATLAS_BOOTSTRAP_SUPERADMIN_PASSWORD "Rudraksh Kapoor (SUPER_ADMIN)"
  prompt_secret ATLAS_BOOTSTRAP_ADMIN_PASSWORD "Gautam (ADMIN)"
  prompt_secret ATLAS_BOOTSTRAP_SUBADMIN_PASSWORD "Abhishek (SUB_ADMIN)"

  cat > "${ENV_FILE}" <<EOF
# Atlas Platform V4 — Production Environment & Bootstrap Credentials
# Permissions: 0600 (atlas:atlas). Never commit this file to version control.
ATLAS_DB_HOST=127.0.0.1
ATLAS_DB_PORT=5432
ATLAS_DB_NAME=atlas
ATLAS_DB_USER=atlas
ATLAS_DB_PASSWORD=${ATLAS_DB_PASSWORD}
SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:5432/atlas
SPRING_DATASOURCE_USERNAME=atlas
SPRING_DATASOURCE_PASSWORD=${ATLAS_DB_PASSWORD}

ATLAS_DATA_DIR=/var/lib/atlas
ATLAS_PARQUET_DIR=/var/lib/atlas/parquet
ATLAS_UPLOAD_DIR=/var/lib/atlas/uploads
ATLAS_SESSION_SECRET=${ATLAS_SESSION_SECRET}
ATLAS_ALLOWED_ORIGIN=https://atlas.sarvbiolabs.com

# First-run bootstrap passwords (used only if user does not already exist in PostgreSQL)
ATLAS_BOOTSTRAP_SUPERADMIN_PASSWORD=${ATLAS_BOOTSTRAP_SUPERADMIN_PASSWORD}
ATLAS_BOOTSTRAP_ADMIN_PASSWORD=${ATLAS_BOOTSTRAP_ADMIN_PASSWORD}
ATLAS_BOOTSTRAP_SUBADMIN_PASSWORD=${ATLAS_BOOTSTRAP_SUBADMIN_PASSWORD}
EOF

  chown atlas:atlas "${ENV_FILE}"
  chmod 0600 "${ENV_FILE}"
else
  echo "  -> Preserving existing ${ENV_FILE}"
fi

# shellcheck disable=SC1090
source "${ENV_FILE}"

# ------------------------------------------------------------------------------
# 4. PostgreSQL 16 loopback binding & database provisioning
# ------------------------------------------------------------------------------
echo "[4/8] Binding PostgreSQL 16 strictly to 127.0.0.1:5432 and provisioning atlas DB..."
PG_CONF="/etc/postgresql/16/main/postgresql.conf"
if [[ -f "${PG_CONF}" ]]; then
  sed -i -E "s|^#?listen_addresses\s*=.*|listen_addresses = '127.0.0.1'|" "${PG_CONF}"
fi
systemctl enable --now postgresql
systemctl reload postgresql || systemctl restart postgresql

su - postgres -c "psql -v ON_ERROR_STOP=1" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'atlas') THEN
    CREATE ROLE atlas LOGIN PASSWORD '${ATLAS_DB_PASSWORD}';
  ELSE
    ALTER ROLE atlas WITH PASSWORD '${ATLAS_DB_PASSWORD}';
  END IF;
END
\$\$;
SQL

if ! su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='atlas'\"" | grep -q 1; then
  su - postgres -c "createdb -O atlas atlas"
fi

# ------------------------------------------------------------------------------
# 5. Build Spring Boot backend JAR & React 19 production bundle
# ------------------------------------------------------------------------------
echo "[5/8] Building backend/target/atlas-backend.jar and frontend dist/..."
(
  cd "${REPO_ROOT}/backend"
  mvn -B -DskipTests clean package
)

JAR_PATH="$(find "${REPO_ROOT}/backend/target" -maxdepth 1 -type f -name '*.jar' ! -name '*.original' | head -n 1)"
if [[ -z "${JAR_PATH}" ]]; then
  echo "[ERROR] Backend JAR not found in ${REPO_ROOT}/backend/target." >&2
  exit 1
fi
install -o atlas -g atlas -m 0750 "${JAR_PATH}" "${INSTALL_DIR}/atlas-backend.jar"

(
  cd "${REPO_ROOT}"
  npm ci
  npm run build
)

rm -rf "${INSTALL_DIR}/dist"
cp -a "${REPO_ROOT}/dist" "${INSTALL_DIR}/dist"
chown -R atlas:atlas "${INSTALL_DIR}/dist"

# ------------------------------------------------------------------------------
# 6. Install systemd service
# ------------------------------------------------------------------------------
echo "[6/8] Installing and starting atlas-api.service..."
install -m 0644 "${SCRIPT_DIR}/atlas-api.service" /etc/systemd/system/atlas-api.service
systemctl daemon-reload
systemctl enable --now atlas-api.service
systemctl restart atlas-api.service

# ------------------------------------------------------------------------------
# 7. Detect Nginx vs Caddy serving welcome.sarvbiolabs.com & add ONLY atlas vhost
# ------------------------------------------------------------------------------
echo "[7/8] Detecting active reverse proxy on ports 80/443..."
if systemctl is-active --quiet nginx || [[ -d /etc/nginx/sites-available ]]; then
  echo "  -> Detected Nginx. Installing ONLY /etc/nginx/sites-available/atlas.sarvbiolabs.com..."
  install -m 0644 "${SCRIPT_DIR}/nginx-atlas.sarvbiolabs.com.conf" /etc/nginx/sites-available/atlas.sarvbiolabs.com
  ln -sfn /etc/nginx/sites-available/atlas.sarvbiolabs.com /etc/nginx/sites-enabled/atlas.sarvbiolabs.com
  nginx -t
  systemctl reload nginx
  echo "  -> Nginx reloaded. Run: sudo certbot --nginx -d atlas.sarvbiolabs.com"
elif systemctl is-active --quiet caddy || [[ -d /etc/caddy ]]; then
  echo "  -> Detected Caddy. Installing ONLY /etc/caddy/conf.d/atlas.sarvbiolabs.com.caddy..."
  install -d -m 0755 /etc/caddy/conf.d
  install -m 0644 "${SCRIPT_DIR}/Caddyfile.atlas.sarvbiolabs.com" /etc/caddy/conf.d/atlas.sarvbiolabs.com.caddy
  if [[ -f /etc/caddy/Caddyfile ]] && ! grep -q 'import /etc/caddy/conf.d/\*.caddy' /etc/caddy/Caddyfile; then
    printf '\nimport /etc/caddy/conf.d/*.caddy\n' >> /etc/caddy/Caddyfile
  fi
  caddy validate --config /etc/caddy/Caddyfile
  systemctl reload caddy
  echo "  -> Caddy reloaded with automatic HTTPS for atlas.sarvbiolabs.com."
else
  echo "  -> Neither Nginx nor Caddy detected. Installing Nginx for atlas.sarvbiolabs.com..."
  apt-get install -y -qq nginx certbot python3-certbot-nginx
  install -m 0644 "${SCRIPT_DIR}/nginx-atlas.sarvbiolabs.com.conf" /etc/nginx/sites-available/atlas.sarvbiolabs.com
  ln -sfn /etc/nginx/sites-available/atlas.sarvbiolabs.com /etc/nginx/sites-enabled/atlas.sarvbiolabs.com
  nginx -t
  systemctl enable --now nginx
  echo "  -> Nginx installed. Run: sudo certbot --nginx -d atlas.sarvbiolabs.com"
fi

# ------------------------------------------------------------------------------
# 8. UFW firewall & nightly backup cron
# ------------------------------------------------------------------------------
echo "[8/8] Hardening UFW and scheduling nightly backup cron..."
ufw allow 22/tcp comment 'SSH' >/dev/null 2>&1 || true
ufw allow 80/tcp comment 'HTTP' >/dev/null 2>&1 || true
ufw allow 443/tcp comment 'HTTPS' >/dev/null 2>&1 || true
ufw deny 8080/tcp comment 'Block direct Atlas API access' >/dev/null 2>&1 || true
ufw deny 5432/tcp comment 'Block direct PostgreSQL access' >/dev/null 2>&1 || true
if ! ufw status | grep -q "Status: active"; then
  ufw --force enable
fi

install -o atlas -g atlas -m 0750 "${SCRIPT_DIR}/backup-atlas.sh" "${INSTALL_DIR}/backup-atlas.sh"
cat > /etc/cron.d/atlas-backup <<'CRON'
# Nightly Atlas V4 PostgreSQL + Parquet backup at 21:00 UTC (02:30 AM IST)
0 21 * * * atlas /opt/atlas/backup-atlas.sh >> /var/lib/atlas/backups/backup.log 2>&1
CRON
chmod 0644 /etc/cron.d/atlas-backup

echo "=================================================================="
echo "  Atlas Platform V4 installation complete!"
echo "  - API status:  systemctl status atlas-api.service"
echo "  - API logs:    journalctl -u atlas-api.service -f"
echo "  - Health:      curl -fsS http://127.0.0.1:8080/api/v1/auth/me"
echo "  - Credentials: ${ENV_FILE} (root/atlas 0600)"
echo "=================================================================="
