# Atlas Platform V3 — Hostinger KVM 4 (Ubuntu 22.04 LTS) Zero-Docker Deployment Playbook

This playbook deploys **Atlas Platform V3** directly onto a **Hostinger KVM 4 VPS** (4 vCPU, 16 GB RAM, Ubuntu 22.04 LTS) with **zero Docker overhead**, automatic HTTPS via **Caddy**, a hardened non-root `atlas` system user, **UFW** firewall, **fail2ban**, and an optional **FastAPI + DuckDB** scale-up path if datasets ever grow past browser Web Worker limits (~1M+ rows).

---

## 1. Architecture Overview

- **Static Encrypted Client Bundle (`/opt/atlas/dist`)**: Built once with Node 22 LTS (`npm run build`), including Subresource Integrity (SRI) hashes and the AES-256-GCM encrypted `/snapshot.bin` payload.
- **Reverse Proxy & Auto-TLS (`Caddy`)**: Serves `/opt/atlas/dist` directly over HTTP/2 + HTTP/3 with zstd/gzip compression, automatic Let's Encrypt TLS certificates, strict CSP Level 3, HSTS, COOP/COEP headers, and `Cache-Control: no-store` on `/snapshot.bin`.
- **Optional Preview / API Process (`atlas.service`)**: Hardened `systemd` service running as the unprivileged `atlas` user (bound strictly to `127.0.0.1:4173` if serving via Node preview or FastAPI/DuckDB).

---

## 2. Initial VPS Provisioning & Hardening

SSH into your fresh Hostinger KVM 4 instance as `root` and run the idempotent hardening script:

```bash
chmod +x deploy/vps-ubuntu-22.04/harden-vps.sh
sudo ./deploy/vps-ubuntu-22.04/harden-vps.sh
```

What `harden-vps.sh` configures:
1. Installs `ufw`, `fail2ban`, `unattended-upgrades`, `curl`, `gnupg`, `debian-keyring`, `debian-archive-keyring`, and `apt-transport-https`.
2. Locks down **UFW** to default-deny incoming and allows **only TCP 22 (SSH), 80 (HTTP ACME), and 443 (HTTPS)** (plus UDP 443 for HTTP/3).
3. Enables **fail2ban** with a strict `sshd` jail (`maxretry = 5`, `bantime = 1h`).
4. Creates the non-root system user `atlas` (`/opt/atlas`, `/sbin/nologin`) with locked ownership.
5. Enables automatic security patches via `unattended-upgrades`.

---

## 3. Install Node.js 22 LTS & Caddy (Zero Docker)

### Node.js 22 LTS (via NodeSource)
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # v22.x.x
npm -v
```

### Caddy (Official Apt Repo)
```bash
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update
sudo apt-get install -y caddy
```

---

## 4. Deploy & Build Atlas Platform V3

Copy the repository into `/opt/atlas`, install dependencies, pack the encrypted snapshot, and build the production bundle:

```bash
sudo mkdir -p /opt/atlas
sudo rsync -av --exclude node_modules --exclude dist ./ /opt/atlas/
sudo chown -R atlas:atlas /opt/atlas

# Build as the unprivileged atlas user
sudo -u atlas bash -c '
  cd /opt/atlas
  npm ci
  # Pack encrypted snapshot (if updating raw workbooks):
  # ATLAS_ACCESS_CODE="<your-32-byte-base64url-key>" npm run pack:snapshot
  npm run build
'
```

Verify `/opt/atlas/dist/index.html` and `/opt/atlas/dist/snapshot.bin` exist and are readable by `caddy` (add `caddy` to the `atlas` group if using `0750` permissions):

```bash
sudo usermod -aG atlas caddy
sudo chmod -R o-rwx,g+rX /opt/atlas/dist
```

---

## 5. Configure Caddy (Auto-TLS & Strict Security Headers)

1. Point your DNS A record (`atlas.sarvbiolabs.com`) to the Hostinger KVM 4 public IPv4 address.
2. Copy `Caddyfile` to `/etc/caddy/Caddyfile` and replace `atlas.sarvbiolabs.com` with your production domain:

```bash
sudo cp deploy/vps-ubuntu-22.04/Caddyfile /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

---

## 6. Optional `systemd` Service (`atlas.service`)

By default, Caddy serves `/opt/atlas/dist` directly from disk with zero Node.js runtime memory usage. If you prefer running the local preview server (or an internal Node/API backend behind Caddy):

```bash
sudo cp deploy/vps-ubuntu-22.04/atlas.service /etc/systemd/system/atlas.service
sudo systemctl daemon-reload
sudo systemctl enable --now atlas.service
sudo systemctl status atlas.service
```

---

## 7. Verification & Smoke Checks

```bash
# Confirm TLS, HSTS, CSP, and COOP/COEP headers
curl -sI https://atlas.sarvbiolabs.com/ | grep -iE 'strict-transport|content-security|cross-origin|cache-control'

# Confirm snapshot.bin is never cached by proxies or browsers
curl -sI https://atlas.sarvbiolabs.com/snapshot.bin | grep -iE 'cache-control|content-type'

# Confirm UFW firewall rules
sudo ufw status verbose

# Confirm fail2ban sshd jail
sudo fail2ban-client status sshd
```

---

## 8. Optional Scale-Up Path: FastAPI + DuckDB (1M+ Trade Rows)

A Hostinger KVM 4 (4 vCPU, 16 GB RAM) can comfortably host a **FastAPI + DuckDB** analytics API alongside the Atlas V3 frontend if multi-year customs datasets exceed browser memory (~1M+ rows):

1. Install Python 3.11+ venv under `/opt/atlas-api`:
   ```bash
   sudo apt-get install -y python3-venv python3-pip
   sudo -u atlas python3 -m venv /opt/atlas-api/.venv
   sudo -u atlas /opt/atlas-api/.venv/bin/pip install fastapi uvicorn duckdb pyarrow
   ```
2. Store partitioned Parquet files under `/opt/atlas-api/data/*.parquet` and expose authenticated read-only endpoints on `127.0.0.1:8000` (with 8 GB DuckDB memory limit).
3. Uncomment the `handle /api/* { reverse_proxy 127.0.0.1:8000 }` block in `/etc/caddy/Caddyfile` and reload Caddy.
4. Keep `atlas-api.service` isolated with the same `systemd` sandboxing directives (`NoNewPrivileges=true`, `ProtectSystem=strict`, `PrivateTmp=true`).
