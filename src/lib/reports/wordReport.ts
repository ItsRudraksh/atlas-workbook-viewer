import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import type {
  DatasetSheetMeta,
  DirectoryResult,
  OverviewResult,
  QualityResult,
} from '@/types/atlas'
import {
  formatInr,
  formatInt,
  formatQtyKg,
  formatRateInr,
  formatRateUsd,
  formatUsd,
} from '@/lib/format'

export interface WordReportInput {
  title: string
  subtitle: string
  queryHash: string
  activeSheets: DatasetSheetMeta[]
  directory: DirectoryResult
  overview: OverviewResult
  quality: QualityResult
}

const NAVY = '1B365D'
const SLATE = '475569'
const ZEBRA = 'F4F7FA'
const BORDER_HEX = 'CBD5E1'
const WHITE = 'FFFFFF'
const FONT_FAMILY = 'Calibri'

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
}

const CELL_MARGINS = {
  top: 80,
  bottom: 80,
  left: 120,
  right: 120,
}

function makeSectionHeading(num: string, text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 4 },
    },
    children: [
      new TextRun({
        text: `${num}. ${text}`,
        bold: true,
        size: 26,
        color: NAVY,
        font: FONT_FAMILY,
      }),
    ],
  })
}

function makeHeaderCell(text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT, widthPct?: number): TableCell {
  return new TableCell({
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY },
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    children: [
      new Paragraph({
        alignment: align,
        children: [
          new TextRun({
            text,
            bold: true,
            size: 19,
            color: WHITE,
            font: FONT_FAMILY,
          }),
        ],
      }),
    ],
  })
}

function makeBodyCell(
  text: string,
  options: {
    align?: (typeof AlignmentType)[keyof typeof AlignmentType]
    bold?: boolean
    shaded?: boolean
    color?: string
    widthPct?: number
  } = {},
): TableCell {
  const { align = AlignmentType.LEFT, bold = false, shaded = false, color = '1E293B', widthPct } = options
  return new TableCell({
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: shaded ? { type: ShadingType.CLEAR, color: 'auto', fill: ZEBRA } : undefined,
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    children: [
      new Paragraph({
        alignment: align,
        children: [
          new TextRun({
            text,
            bold,
            size: 18,
            color,
            font: FONT_FAMILY,
          }),
        ],
      }),
    ],
  })
}

function buildBannerTable(
  title: string,
  subtitle: string,
  generatedIso: string,
  activeSheets: DatasetSheetMeta[],
  queryHash: string,
): Table {
  const sheetSummary =
    activeSheets.length > 0
      ? activeSheets.map((s) => `${s.fileName} (${s.sheetName})`).join('; ')
      : 'All active workspace sheets'

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY },
            margins: { top: 200, bottom: 200, left: 220, right: 220 },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: NAVY },
              bottom: { style: BorderStyle.NONE, size: 0, color: NAVY },
              left: { style: BorderStyle.NONE, size: 0, color: NAVY },
              right: { style: BorderStyle.NONE, size: 0, color: NAVY },
            },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: 'ATLAS PLATFORM V3  |  SARV BIOLABS PRIVATE LIMITED',
                    bold: true,
                    size: 17,
                    color: 'CBD5E1',
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 80 },
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 36,
                    color: WHITE,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 100 },
                children: [
                  new TextRun({
                    text: subtitle,
                    size: 21,
                    color: 'E2E8F0',
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: `Generated: ${generatedIso}   |   Active Workbooks (${activeSheets.length}): ${sheetSummary}`,
                    size: 16,
                    color: 'CBD5E1',
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `SHA-256 Audit Fingerprint: ${queryHash}`,
                    size: 15,
                    color: '94A3B8',
                    font: 'Consolas',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  })
}

export async function buildWordReport(input: WordReportInput): Promise<Blob> {
  const { title, subtitle, queryHash, activeSheets, directory, overview, quality } = input
  const stats = overview.stats ?? directory.stats
  const generatedIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'

  // Section 1: Executive Summary KPI Table
  const kpiEntries: [string, string][] = [
    ['Total Quantity (kg)', formatQtyKg(stats.totalKg)],
    ['Classified API (kg)', formatQtyKg(stats.apiKg)],
    ['Total Value (INR)', formatInr(stats.totalInr, false)],
    ['Total Value (USD)', formatUsd(stats.totalUsd, false)],
    ['Shipments', formatInt(stats.totalRows)],
    ['Distinct Bills', formatInt(stats.distinctBills)],
    ['Indian Parties', formatInt(stats.distinctIndianParties)],
    ['Foreign Parties', formatInt(stats.distinctForeignParties)],
    ['Partner Countries', formatInt(stats.distinctCountries)],
  ]

  const kpiTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Executive Metric', AlignmentType.LEFT, 55),
          makeHeaderCell('Value', AlignmentType.RIGHT, 45),
        ],
      }),
      ...kpiEntries.map(
        ([label, value], idx) =>
          new TableRow({
            children: [
              makeBodyCell(label, { bold: true, shaded: idx % 2 === 1, widthPct: 55 }),
              makeBodyCell(value, { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 45 }),
            ],
          }),
      ),
    ],
  })

  // Section 2: Top Partner Countries
  const topCountries = (overview.topCountries ?? []).slice(0, 15)
  const countryTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Rank', AlignmentType.CENTER, 8),
          makeHeaderCell('Country', AlignmentType.LEFT, 30),
          makeHeaderCell('Qty (kg)', AlignmentType.RIGHT, 16),
          makeHeaderCell('Value (INR)', AlignmentType.RIGHT, 18),
          makeHeaderCell('Value (USD)', AlignmentType.RIGHT, 16),
          makeHeaderCell('Shipments', AlignmentType.RIGHT, 12),
        ],
      }),
      ...(topCountries.length > 0
        ? topCountries.map(
            (c, idx) =>
              new TableRow({
                children: [
                  makeBodyCell(String(idx + 1), { align: AlignmentType.CENTER, shaded: idx % 2 === 1, widthPct: 8 }),
                  makeBodyCell(c.name || 'Unknown', { bold: idx < 3, shaded: idx % 2 === 1, widthPct: 30 }),
                  makeBodyCell(formatQtyKg(c.totalKg), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 16 }),
                  makeBodyCell(formatInr(c.totalInr, false), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 18 }),
                  makeBodyCell(formatUsd(c.totalUsd, false), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 16 }),
                  makeBodyCell(formatInt(c.rows), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 12 }),
                ],
              }),
          )
        : [
            new TableRow({
              children: [
                makeBodyCell('—', { align: AlignmentType.CENTER }),
                makeBodyCell('No partner country records in current scope'),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('0', { align: AlignmentType.RIGHT }),
              ],
            }),
          ]),
    ],
  })

  // Section 3: Top Indian Exporters / Importers
  const topParties = (overview.topIndianParties ?? []).slice(0, 15)
  const partyTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Rank', AlignmentType.CENTER, 8),
          makeHeaderCell('Company', AlignmentType.LEFT, 44),
          makeHeaderCell('Qty (kg)', AlignmentType.RIGHT, 16),
          makeHeaderCell('Value (INR)', AlignmentType.RIGHT, 20),
          makeHeaderCell('Shipments', AlignmentType.RIGHT, 12),
        ],
      }),
      ...(topParties.length > 0
        ? topParties.map(
            (p, idx) =>
              new TableRow({
                children: [
                  makeBodyCell(String(idx + 1), { align: AlignmentType.CENTER, shaded: idx % 2 === 1, widthPct: 8 }),
                  makeBodyCell(p.name || 'Unknown', { bold: idx < 3, shaded: idx % 2 === 1, widthPct: 44 }),
                  makeBodyCell(formatQtyKg(p.totalKg), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 16 }),
                  makeBodyCell(formatInr(p.totalInr, false), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 20 }),
                  makeBodyCell(formatInt(p.rows), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 12 }),
                ],
              }),
          )
        : [
            new TableRow({
              children: [
                makeBodyCell('—', { align: AlignmentType.CENTER }),
                makeBodyCell('No Indian party records in current scope'),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('0', { align: AlignmentType.RIGHT }),
              ],
            }),
          ]),
    ],
  })

  // Section 4: Top Products & Commercial Rate Analysis
  const topProducts = (overview.topProducts ?? []).slice(0, 15)
  const productTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Product', AlignmentType.LEFT, 32),
          makeHeaderCell('HS Code', AlignmentType.CENTER, 12),
          makeHeaderCell('Qty (kg)', AlignmentType.RIGHT, 14),
          makeHeaderCell('Value (INR)', AlignmentType.RIGHT, 16),
          makeHeaderCell('Avg INR/kg', AlignmentType.RIGHT, 13),
          makeHeaderCell('Avg USD/kg', AlignmentType.RIGHT, 13),
        ],
      }),
      ...(topProducts.length > 0
        ? topProducts.map(
            (pr, idx) =>
              new TableRow({
                children: [
                  makeBodyCell(pr.product || 'Unspecified', { bold: idx < 3, shaded: idx % 2 === 1, widthPct: 32 }),
                  makeBodyCell(pr.hsCode || '—', { align: AlignmentType.CENTER, shaded: idx % 2 === 1, widthPct: 12 }),
                  makeBodyCell(formatQtyKg(pr.qtyKg), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 14 }),
                  makeBodyCell(formatInr(pr.totalInr, false), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 16 }),
                  makeBodyCell(formatRateInr(pr.avgRateInr), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 13 }),
                  makeBodyCell(formatRateUsd(pr.avgRateUsd), { align: AlignmentType.RIGHT, shaded: idx % 2 === 1, widthPct: 13 }),
                ],
              }),
          )
        : [
            new TableRow({
              children: [
                makeBodyCell('No product records in current scope'),
                makeBodyCell('—', { align: AlignmentType.CENTER }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
                makeBodyCell('—', { align: AlignmentType.RIGHT }),
              ],
            }),
          ]),
    ],
  })

  // Section 5: Data Quality & Audit Provenance Notes
  const outlierCount = directory.groups.reduce(
    (acc, g) => acc + (g.rateSummary?.outlierRows ?? 0),
    0,
  )

  const qualityBullets = [
    `Duplicate Shipments Detected: ${formatInt(quality.duplicateRowCount)} duplicate rows carrying an aggregate value impact of ${formatInr(quality.duplicateInrImpact, false)}.`,
    `Withheld Counterparties ("TO THE ORDER"): ${formatInt(quality.withheldBuyerRows)} shipment rows have masked/withheld buyer identities and are separated from named counterparty rankings.`,
    `Missing Invoice Currency / Value Rows: ${formatInt(quality.missingCurrencyRows)} rows lack explicit invoice currency metadata; INR totals use exact Decimal.js summation.`,
    `Outlier-Trimmed Commercial Rate Methodology: Unit rates (INR/kg and USD/kg) are computed on normalized kilogram quantities (KGS/GMS/MT) excluding sample/FOC lots and IQR/MAD statistical outliers (${formatInt(outlierCount)} outlier rows trimmed across directory groups).`,
    `Audit Provenance Fingerprint (SHA-256): ${queryHash}. Active scope covers ${formatInt(stats.totalRows)} shipments across ${activeSheets.length} workbook sheet(s).`,
  ]

  const doc = new Document({
    creator: 'Atlas Platform V3 — Sarv Biolabs Private Limited',
    title,
    description: subtitle,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `Atlas Platform V3 — ${title}`,
                    size: 16,
                    color: SLATE,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `Sarv Biolabs Private Limited  |  Audit Hash: ${queryHash.slice(0, 12)}  |  Page `,
                    size: 16,
                    color: SLATE,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 16,
                    color: SLATE,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    text: ' of ',
                    size: 16,
                    color: SLATE,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 16,
                    color: SLATE,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          buildBannerTable(title, subtitle, generatedIso, activeSheets, queryHash),
          makeSectionHeading('1', 'Executive Summary KPIs'),
          kpiTable,
          makeSectionHeading('2', 'Top Partner Countries'),
          countryTable,
          makeSectionHeading('3', 'Top Indian Exporters / Importers'),
          partyTable,
          makeSectionHeading('4', 'Top Products & Commercial Rate Analysis'),
          productTable,
          makeSectionHeading('5', 'Data Quality & Audit Provenance Notes'),
          ...qualityBullets.map(
            (text) =>
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 80 },
                children: [
                  new TextRun({
                    text,
                    size: 19,
                    color: '1E293B',
                    font: FONT_FAMILY,
                  }),
                ],
              }),
          ),
        ],
      },
    ],
  })

  const arrayBuffer = await Packer.toArrayBuffer(doc)
  return new Blob([new Uint8Array(arrayBuffer)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}
