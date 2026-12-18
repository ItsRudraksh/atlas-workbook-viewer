#!/usr/bin/env bash
# Atlas Platform V3 — Idempotent Ubuntu 22.04 LTS VPS Hardening Script
# Target: Hostinger KVM 4 (4 vCPU, 16 GB RAM, Ubuntu 22.04 LTS, Zero Docker)

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Please run this script as root (sudo ./harden-vps.sh)." >&2
  exit 1
fi

echo "[1/5] Updating apt cache and installing security packages..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  ufw \
  fail2ban \
  unattended-upgrades \
  apt-listchanges \
  curl \
  ca-certificates \
  gnupg \
  debian-keyring \
  debian-archive-keyring \
  apt-transport-https

echo "[2/5] Creating non-root 'atlas' system user and /opt/atlas directory..."
if ! id -u atlas >/dev/null 2>&1; then
  useradd --system --home-dir /opt/atlas --create-home --shell /usr/sbin/nologin atlas
fi
mkdir -p /opt/atlas /var/log/caddy
chown -R atlas:atlas /opt/atlas
chmod 0750 /opt/atlas

echo "[3/5] Configuring UFW firewall (allow only 22/tcp, 80/tcp, 443/tcp, 443/udp)..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP ACME Challenge'
ufw allow 443/tcp comment 'HTTPS'
ufw allow 443/udp comment 'HTTP/3 QUIC'
ufw --force enable

echo "[4/5] Configuring fail2ban sshd jail..."
cat > /etc/fail2ban/jail.d/atlas-sshd.local <<'EOF'
[sshd]
enabled = true
port = ssh
filter = sshd
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF

systemctl enable --now fail2ban
systemctl restart fail2ban

echo "[5/5] Enabling automatic security updates (unattended-upgrades)..."
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::AutocleanInterval "7";
APT::Periodic::Unattended-Upgrade "1";
EOF

systemctl enable --now unattended-upgrades

echo "VPS hardening complete. Active UFW rules:"
ufw status verbose
