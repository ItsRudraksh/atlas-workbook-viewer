# Atlas Platform V1 — Trade Intelligence Workbench

A fast, zero-knowledge, browser-native trade data analysis and visualization workbench built for **Sarv Biolabs Private Limited**.

## What's New in V1
- **Modern Stack**: Vite 6 + React 19 + TypeScript (strict) + Tailwind CSS v4 (OKLCH Light & Dark Mode) + Radix/shadcn primitives + `@tanstack/react-table` v8 + `@tanstack/react-virtual` + Zustand v5 + ECharts 6.
- **Unified Export + Import Schema**: Pre-seeded encrypted snapshot (`public/snapshot.bin`) containing **Jan 2026 Ch. 29 Export (48,836 rows)** + **Feb 2026 Ch. 29 Export (48,392 rows)** + **2024 Echinocandin Import (127 rows: Micafungin, Caspofungin, Anidulafungin)** — **97,356 total rows** with `kg` normalization (`KGS`/`GMS`/`MT`) and `API` / `Intermediate` / `Impurity & Ref Std` classification.
- **Dynamic Workbook Upload**: Drag-and-drop any `.xlsx` or `.csv` workbook in-browser. Auto-classifies raw trade sheets vs. manual working tabs (auto-skips `Thio`, `Colchicine`, `Hyoscine`, `Sheet2`), guards against duplicates, and persists uploads encrypted in OPFS/IndexedDB.
- **Demo Bug Fixes**:
  - Product descriptions (`topProducts`) are always visible in Trade Directory, Company Network, and State views.
  - Entity alias resolution unifies spelling variants (`SARV BIO LABS PRIVATE LIMITED` → `SARV BIOLABS PRIVATE LIMITED`, `INDIA GLYCOLS LIMITED (ENATURE)`, `SUMAR BIOTECH LLP`).
  - `TO THE ORDER` / `TO THE ORDER OF` shipments are surfaced cleanly as withheld-buyer rows instead of hidden.
  - Missing currency (`N/A`) rows and outlier unit rates (e.g., `$100/kg` customs sample vs `$50k–$92k/kg` commercial API) are flagged and excluded from commercial rate averages.
- **Security Hardening**: HKDF-SHA-256 key separation (`snapshotKey` decrypt-only vs `viewsKey`/`uploadsKey`), AES-256-GCM with AAD, 150 MB streaming gzip cap, `re2js` linear-time regex & state extraction, `Object.create(null)` aggregation maps, CSV/Excel formula injection neutralization (ASCII + full-width Unicode), `BroadcastChannel` multi-tab lock + idle auto-lock, CSP Level 3 + SHA-384 SRI.

## Quick Start (Windows 11 — Native, Zero Docker)
1. Double-click **`start-atlas.bat`** (or right-click **`start-atlas.ps1`** → *Run with PowerShell*).
2. Your browser will open `http://127.0.0.1:4173`.
3. Paste the access code from **`Atlas-V1-access-code.txt`** to unlock the pre-seeded 3-workbook snapshot.

## CLI Commands
```bash
npm install        # Install dependencies
npm run dev        # Start dev server
npm run test       # Run Vitest security, schema & snapshot integration tests
npm run build      # Typecheck + production build + SHA-384 SRI injection
npm run preview    # Preview production dist/ locally
```

## Repacking Your Own Encrypted Snapshot
```bash
node tools/pack.mjs public/snapshot.bin ./new-access-code.txt path/to/Export_Jan.xlsx path/to/Import_2024.xlsx
```

## Deploying to Netlify
Drop the `dist/` folder directly into Netlify Drop, or connect the repo to Netlify (`netlify.toml` and `public/_headers` are pre-configured with strict CSP, HSTS, and `no-store` cache headers for `snapshot.bin`).
