# Atlas Platform V3 — Trade Intelligence, Executive Reporting & Reconciliation Workbench

A fast, zero-knowledge, browser-native trade intelligence, portfolio cross-sell, competitor benchmarking, and 1-click executive reporting workbench built for **Sarv Biolabs Private Limited**.

## What's New in V3
- **Impeccable & Emil Kowalski Visual Audit & Polish** (natively installed via `npx impeccable install` & `npx skills add emilkowalski/skills` in `.agents/skills/` + `DESIGN.md`):
  - **Fixed P0 CSS Token Collision**: Separated dedicated `--color-brand` / `--color-brand-soft` / `--color-brand-text` OKLCH tokens from shadcn's neutral `--accent` hover surface, giving **>7:1 WCAG AAA contrast** on active nav tabs, Library badges, breadcrumbs, and `Drill ->` links in both Light and Dark mode.
  - **Fixed P0 Responsive Header & Mobile Nav**: Zero overlap across `375px`–`1920px+` (`xl:` single-row header, `md:`–`lg:` 2-tier header + sub-nav strip, `<md` full-bleed `grid-cols-7` bottom bar with zero clipped labels).
  - **Fixed P1 KPI Truncation**: Compact Indian formatting (`39.16 Cr kg`, `₹13,552.56 Cr`, `$1.51B`) with exact full figures in tooltips and balanced responsive KPI grids.
- **1-Click Client-Side Executive Report Studio** (zero server needed):
  - **Word Executive Memo (`.docx` via `docx`)**: Matches `Micafungin_Sodium_Import_Market_Summary_2024.docx` layout with Sarv Biolabs navy header, KPI summary, Top Countries, Top Indian Parties, Top Products & Outlier-Protected Commercial Rate Analysis, and Audit Provenance notes.
  - **Vector PDF Brief (`.pdf` via `jspdf` + `jspdf-autotable`)**: Print-ready A4 multi-page PDF with KPI boxes, vector tables, and page-numbered audit footers.
  - **Styled Multi-Sheet Excel (`.xlsx` via `exceljs`)**: 4 formatted tabs (`Executive Summary`, `Country Summary`, `Product Breakdown`, `Filtered Shipments`) with frozen headers, auto-filters, Indian currency formats, and formula-injection neutralization.
- **Click-Through Audit Trail**: Every generated report, CSV export, upload, and reconciliation is logged with a real **SHA-256 query fingerprint**, active sheet list, row count, and 1-click **"Inspect Backing Rows"** restore into Explorer (persisted encrypted in OPFS/IndexedDB).
- **Billing vs. Customs Reconciliation**: Upload an internal Sarv Biolabs billing/dispatch `.xlsx`/`.csv` inside **Quality → Reconciliation** to match against customs export records by Invoice No. / Date / Qty (`kg`) / Value (INR) and flag variances or unmatched bills.
- **Hostinger KVM 4 Ubuntu 22.04 LTS VPS Playbook** (`deploy/vps-ubuntu-22.04/`): Complete zero-Docker production deployment & hardening guide (`DEPLOYMENT.md`, `Caddyfile`, `harden-vps.sh`, `atlas.service`).
- **Feb 2026 Export-Only Starter Snapshot**: Pre-seeded `public/snapshot.bin` (6.13 MB encrypted, 48,392 rows, `Sheet1` only).

## Quick Start (Windows 11 — Native, Zero Docker)
1. Double-click **`start-atlas.bat`** (or right-click **`start-atlas.ps1`** → *Run with PowerShell*).
2. Open `http://127.0.0.1:4173`.
3. Paste the access code from **`Atlas-V3-access-code.txt`** to unlock.

## CLI Commands
```bash
npm install        # Install dependencies (Node 20+ recommended)
npm run dev        # Start dev server
npm run test       # Run Vitest security, schema, portfolio, reports & reconciliation tests
npm run build      # Typecheck + production build + SHA-384 SRI injection
npm run preview    # Preview production dist/ locally
```
