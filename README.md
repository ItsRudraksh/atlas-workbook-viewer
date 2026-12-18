# Atlas Platform V2 — Trade & Competitive Intelligence Workbench

A fast, zero-knowledge, browser-native trade data analysis, portfolio cross-sell, and competitor benchmarking workbench built for **Sarv Biolabs Private Limited**.

## What's New in V2
- **100% Native `shadcn/ui` + Magic UI Setup**: Initialized with the official `shadcn` CLI (`components.json`, `base-nova` Base UI + Tailwind CSS v4 + `cva` + `tw-animate-css`) and official Magic UI registry (`border-beam.tsx`), with zero unused Radix dependencies.
- **Feb 2026 Export-Only Starter Snapshot**: Pre-seeded `public/snapshot.bin` (6.19 MB encrypted) contains **only** `Month_ch_29_Exp_Feb_26.xlsx` → `Sheet1` (**48,392 rows**). Upload additional workbooks (Jan 2026 Export, 2024 Import, Ch. 30, etc.) dynamically in-app via Upload (stored encrypted in OPFS/IndexedDB).
- **Sarv Biolabs 33-Product Portfolio Hub**: Pre-mapped catalog of all 32 commercial Sarv Biolabs products + Rezafungin pipeline across 5 categories (*Oncology APIs*, *Antifungal & Immunomodulatory APIs*, *Hyoscine & Derivatives*, *Phyto & Specialty APIs*, *Intermediate Portfolio*) with live market qty (`kg`), Sarv Biolabs share %, outlier-protected avg rates, and encrypted editable search aliases.
- **1-Click Portfolio Cross-Sell Matrix**: Identifies foreign buyers and Indian importers already purchasing one portfolio molecule who are not yet buying related Sarv Biolabs molecules in the same therapeutic category.
- **Head-to-Head Competitor Benchmarking**: Benchmarks **Sarv Biolabs Private Limited** against **India Glycols Limited (Enature)**, **Sumar Biotech LLP**, **Hetero Group**, **MSN Group**, and **Omnigen** with quantity-first (`kg`) tables, outlier-protected rate ranges, an **ECharts 6 Sankey Trade Flow** chart, and a **Country White-Space / Gap Analysis** table.
- **Multi-Grain & Indian FY Analytics**: Switch Overview and Pivot timelines across `Day`, `Week`, `Month`, `Quarter`, `Year`, and `Indian FY (Apr–Mar)` with period-over-period % deltas and a Log/Broken-Axis toggle for extreme outliers.
- **Optional Netlify Edge Function Auth**: Includes `netlify/edge-functions/atlas-gate.ts` for gating `/snapshot.bin` behind an `HttpOnly; Secure; SameSite=Strict` signed session cookie on Netlify.

## Quick Start (Windows 11 — Native, Zero Docker)
1. Double-click **`start-atlas.bat`** (or right-click **`start-atlas.ps1`** → *Run with PowerShell*).
2. Open `http://127.0.0.1:4173`.
3. Paste the access code from **`Atlas-V2-access-code.txt`** to unlock the pre-seeded Feb 2026 Export snapshot.

## CLI Commands
```bash
npm install        # Install dependencies (Node 20+ recommended)
npm run dev        # Start dev server
npm run test       # Run Vitest security, schema, portfolio & snapshot tests
npm run build      # Typecheck + production build + SHA-384 SRI injection
npm run preview    # Preview production dist/ locally
```

## Repacking Your Own Encrypted Snapshot
```bash
node tools/pack.mjs public/snapshot.bin ./new-access-code.txt path/to/Month_ch_29_Exp_Feb_26.xlsx
```

## Deploying to Netlify
Drop the `dist/` folder into Netlify Drop, or connect the repository to Netlify (`netlify.toml` and `public/_headers` are pre-configured with CSP Level 3, HSTS, and `no-store` cache headers for `snapshot.bin`).
