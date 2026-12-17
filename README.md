# Atlas shared workbook viewer

[Open Atlas on Netlify](https://atlas-review-ab3uei.netlify.app)

This is the read-only version of Atlas. Recipients can explore both worksheets, filter and sort the full dataset, use fuzzy and regular expression searches, inspect data quality, build pivots, view time series, save encrypted views in the current browser and export results. The source workbook stays unchanged. The browser runs a web worker and needs enough memory for the expanded data. Use a recent desktop browser for large files.

The Windows app handles uploads and any optional Elasticsearch connection. This site does not connect to the Windows app. Publishing a new workbook requires a new snapshot.

For the February export workbook, the headline, Explorer, charts, rankings and first pivot measure use the recorded `FOB in INR` field. INR values use Indian digit grouping. The supplied USD field remains available for comparison in pivots, charts and exports. Exports retain the source column names and recorded values.

## Trade directory preview

The trade directory opens on compatible sheets. Choose a destination, then a buyer group, then a supplier to inspect their relationship. Query and date filters apply throughout. The directory groups by normalized names with case and whitespace ignored. Similar-name suggestions leave group identities separate. Buyer groups are scoped to a destination.

`To Order` and similar buyer labels are grouped under Buyer withheld. Blank, placeholder and numeric-only party names are treated as unidentified. These rows remain in the totals. FOB uses the recorded INR field. Quantity totals stay separate by unit. Export summary downloads all groups matching the current directory search. View source rows opens the exact shipment rows in Explorer.

The directory changes are available locally for review. The February snapshot was reused. January was used as a design reference.

### Manager views

- **Destinations** shows each recorded quantity unit separately at the country, buyer and supplier levels. Select All suppliers in this destination for suppliers across every buyer group, including withheld buyers.
- Select one quantity unit and one HS code to compare recorded INR unit rates. Minimum, maximum and weighted average use rows with a recorded rate and positive quantity. Price figures can vary within an HS code. Export summaries include separate quantities, the chosen rate basis, and eligible and excluded line counts. Weekly, monthly and yearly rows include only recorded shipments.
- **Companies** searches across destinations, by buyer or supplier role. Name and address suggestions can be reviewed and explicitly viewed together for an analysis. Source identities are preserved and the platform does not infer a legal-entity match. **India by state** uses conservative address evidence and puts missing or conflicting evidence in State unknown.
- **Ask Atlas** supports common lookup patterns and previews the requested filters before running them. The question and search data are processed in the browser. Unknown or ambiguous questions show guidance.

**Smart search** checks literal words first within the selected rows and filters. On zero hits it tries plausible spelling variants for ordinary words and marks those results. Numeric-only references, HS codes and quoted phrases are kept literal. The identical bundled engine runs on localhost and on a static HTTPS deployment. The alternate standalone Windows app also offers its own local fuzzy search and an opt-in Elasticsearch adapter, which needs a configured server.

## Access

Send the HTTPS link and the contents of the access code file through separate channels. The 43-character code is a random 256-bit key. Treat it as confidential. The encrypted file can be downloaded publicly. Anyone with the code can recover every field in the published worksheets, including contact details. There are no individual user accounts. Exported CSV files contain readable data. Locking the page after 30 minutes of inactivity does not erase downloads.

The packer gzips the selected import and encrypts it using AES-256-GCM. The browser decrypts it locally. Keep access codes and data out of Git, logs, URLs and Netlify environment variables. Restrict deployment permissions to trusted maintainers because the deployed JavaScript handles the key. Repack to change the key for future releases. Retire earlier deployments separately. Previously saved files cannot be revoked.

## Test and publish

Use Node 24, npm, the Netlify CLI, and a local Python environment with DuckDB 2.0.1. Run from the repository root. The tests use synthetic fixtures and need no private data.

```powershell
npm ci
npm test
```

Select the manifest for one specific import under the Windows Atlas data directory. Choose a fresh destination for the access code outside this repository. Replace the sample paths.

```powershell
node tools/pack.mjs python "C:\Atlas\data\IMPORT_ID\manifest.json" "C:\Private\new-code.txt"
npm run build
```

The packer checks all sheet counts and verifies the encrypted bytes before writing the files. Stop if any step fails. A build requires the encrypted file in `private/snapshot.bin`. Code-only changes can reuse the existing encrypted file. Review the contents of `dist` before publishing. Serve that directory on localhost for testing. Check the totals, lock screen and exports with the intended code.

```powershell
netlify deploy --prod --dir=dist --no-build --site=55c9a195-9898-495a-a6c1-c8270a4d0254
```

Only the static build, its local assets and the encrypted snapshot are published. Git pushes do not trigger deployment. Never use the repository root or the desktop data directory as the publish directory. The repository excludes the Netlify local configuration, data, access codes, build output and dependencies.
