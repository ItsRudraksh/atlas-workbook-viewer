# Atlas Platform V4 (Full-Stack VPS Edition) — Deployment Guide

This guide deploys **Atlas Platform V4** natively on **Ubuntu 22.04 LTS** (**Zero Docker**) alongside `welcome.sarvbiolabs.com`, serving `https://atlas.sarvbiolabs.com` with Spring Boot 3, embedded DuckDB, PostgreSQL 16 (loopback only), and React 19.

---

## 1. DNS Setup in cPanel Zone Editor

Before issuing TLS certificates, point the `atlas` subdomain to the VPS IP:

1. Log in to **cPanel** for `sarvbiolabs.com` and open **Zone Editor**.
2. Click **Manage** next to `sarvbiolabs.com`, then click **+ Add Record**.
3. Create an **A Record**:
   - **Name**: `atlas` (resolves to `atlas.sarvbiolabs.com`)
   - **TTL**: `300` (or `14400`)
   - **Type**: `A`
   - **Record**: `187.126.117.16`
4. Save and verify propagation from your terminal:
   ```bash
   dig +short atlas.sarvbiolabs.com A
   # Expected: 187.126.117.16
   ```

---

## 2. Upload Code & Run Native Installer via SSH

1. Connect to your Ubuntu 22.04 VPS:
   ```bash
   ssh root@187.126.117.16
   ```
2. Clone or sync the `atlas-v4` repository onto the server (for example `/root/atlas-v4`):
   ```bash
   cd /root/atlas-v4
   sudo bash deploy/vps-v4/install-atlas-v4.sh
   ```
3. During step `[3/8]`, the installer will interactively prompt for the initial bootstrap passwords for:
   - **Rudraksh Kapoor** (`SUPER_ADMIN`)
   - **Gautam** (`ADMIN`)
   - **Abhishek** (`SUB_ADMIN`)
   
   Leave any prompt empty to auto-generate a cryptographically strong password. All secrets are written to `/etc/atlas/bootstrap.env` with `chmod 600` (`atlas:atlas`) and are never committed to Git.

---

## 3. Review `/etc/atlas/bootstrap.env`

If you need to inspect or update bootstrap credentials or environment variables:

```bash
sudo cat /etc/atlas/bootstrap.env
```

After any manual edit, restart the API service:

```bash
sudo systemctl restart atlas-api.service
```

---

## 4. Enable HTTPS (TLS)

The installer automatically detects whether **Nginx** or **Caddy** is already serving `welcome.sarvbiolabs.com` and installs **only** the `atlas.sarvbiolabs.com` virtual host without touching `welcome.sarvbiolabs.com`.

- **If your VPS uses Nginx**:
  ```bash
  sudo apt-get install -y certbot python3-certbot-nginx
  sudo certbot --nginx -d atlas.sarvbiolabs.com
  ```
- **If your VPS uses Caddy**:
  Caddy automatically provisions and renews Let's Encrypt TLS certificates as soon as DNS propagates. Verify with:
  ```bash
  sudo systemctl status caddy
  ```

---

## 5. Verification Checklist

1. **Confirm backend service & health**:
   ```bash
   sudo systemctl status atlas-api.service
   curl -fsS http://127.0.0.1:8080/api/v1/auth/me
   # Expected: {"authenticated":false,"user":null,"features":{...}}
   ```
2. **Confirm `welcome.sarvbiolabs.com` is untouched**:
   ```bash
   curl -I https://welcome.sarvbiolabs.com
   ```
3. **Verify Login, RBAC & Feature Gates**:
   - Open `https://atlas.sarvbiolabs.com` in your browser.
   - Sign in as **Rudraksh Kapoor** (`SUPER_ADMIN`).
   - Open the account dropdown in the top-right header:
     - Verify **Access Control** shows all users with rank-based `canEdit` enforcement.
     - Verify **Feature Gates** appears only for `SUPER_ADMIN` and saves V0–V4 tier & module toggles globally.
4. **Verify Shared 250 MB Workbook Upload**:
   - Open **Upload** and drop a `.xlsx` or `.csv` workbook.
   - Watch the live SSE progress bar (`Uploading` → `Ingesting` → `Complete`).
   - Open **Library** and verify the workbook appears with uploader name, row count, size, and active toggle.
   - Sign in from another browser/incognito window as **Gautam** or **Abhishek** and confirm the uploaded workbook is immediately visible and queryable.

---

## 6. Nightly Backups & Restore

Backups run automatically every night at **02:30 AM IST** (`21:00 UTC`) via `/etc/cron.d/atlas-backup` into `/var/lib/atlas/backups/<timestamp>/` with **14-day retention**.

To run a manual backup immediately:
```bash
sudo -u atlas /opt/atlas/backup-atlas.sh
```

To restore a PostgreSQL dump:
```bash
source /etc/atlas/bootstrap.env
PGPASSWORD="${ATLAS_DB_PASSWORD}" pg_restore \
  -h 127.0.0.1 -U atlas -d atlas --clean --if-exists \
  /var/lib/atlas/backups/<TIMESTAMP>/atlas-postgres.dump
```
