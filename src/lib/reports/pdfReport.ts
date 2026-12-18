import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type {
  DatasetSheetMeta,
  DirectoryResult,
  OverviewResult,
  QualityResult,
} from '@/types/atlas'
import { formatInt, formatQtyKg } from '@/lib/format'

export interface PdfReportInput {
  title: string
  subtitle: string
  queryHash: string
  activeSheets: DatasetSheetMeta[]
  directory: DirectoryResult
  overview: OverviewResult
  quality: QualityResult
}

const NAVY: [number, number, number] = [27, 54, 93]
const SLATE: [number, number, number] = [71, 85, 105]
const LIGHT_BG: [number, number, number] = [244, 247, 250]
const BORDER: [number, number, number] = [203, 213, 225]
const INK: [number, number, number] = [30, 41, 59]

const INR_FMT = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const USD_FMT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const USD_DEC_FMT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function pdfInr(val: number | string | null | undefined, compact = false): string {
  const num = typeof val === 'number' ? val : Number(val)
  if (!Number.isFinite(num)) return '-'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  if (compact) {
    if (abs >= 1e7) return `${sign}INR ${(abs / 1e7).toFixed(2)} Cr`
    if (abs >= 1e5) return `${sign}INR ${(abs / 1e5).toFixed(2)} L`
    if (abs >= 1e3) return `${sign}INR ${(abs / 1e3).toFixed(1)}K`
  }
  return `${sign}INR ${INR_FMT.format(Math.round(abs))}`
}

function pdfUsd(val: number | string | null | undefined, compact = false): string {
  const num = typeof val === 'number' ? val : Number(val)
  if (!Number.isFinite(num)) return '-'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  if (compact) {
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`
  }
  return `${sign}$${USD_FMT.format(Math.round(abs))}`
}

function pdfRateInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-'
  return `INR ${INR_FMT.format(Math.round(val))}/kg`
}

function pdfRateUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-'
  return `$${USD_DEC_FMT.format(val)}/kg`
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  const withAuto = doc as jsPDF & { lastAutoTable?: { finalY?: number } }
  return withAuto.lastAutoTable?.finalY ?? fallback
}

function drawSectionHeading(doc: jsPDF, text: string, y: number): number {
  const pageHeight = doc.internal.pageSize.getHeight()
  let nextY = y
  if (nextY > pageHeight - 38) {
    doc.addPage()
    nextY = 20
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...NAVY)
  doc.text(text, 14, nextY)
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.4)
  doc.line(14, nextY + 1.8, 196, nextY + 1.8)
  return nextY + 6
}

export async function buildPdfReport(input: PdfReportInput): Promise<Blob> {
  const { title, subtitle, queryHash, activeSheets, directory, overview, quality } = input
  const stats = overview.stats ?? directory.stats
  const shortHash = queryHash.slice(0, 12)
  const dateLabel = new Date().toISOString().slice(0, 10)

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  // Top dark-navy header strip (#1B365D)
  doc.setFillColor(...NAVY)
  doc.rect(0, 0, pageWidth, 32, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(203, 213, 225)
  doc.text('ATLAS PLATFORM V3  |  SARV BIOLABS PRIVATE LIMITED', 14, 9)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(255, 255, 255)
  doc.text(title, 14, 18, { maxWidth: 130 })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(226, 232, 240)
  doc.text(subtitle, 14, 25, { maxWidth: 130 })

  // Right-aligned date & short audit hash
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(226, 232, 240)
  doc.text(`Date: ${dateLabel}`, pageWidth - 14, 14, { align: 'right' })
  doc.text(`Audit: ${shortHash}`, pageWidth - 14, 20, { align: 'right' })
  doc.text(`Sheets: ${activeSheets.length}`, pageWidth - 14, 26, { align: 'right' })

  // KPI summary cards row (4 clean vector boxes)
  const cardTop = 38
  const cardHeight = 20
  const gap = 3.5
  const totalCardWidth = pageWidth - 28
  const cardWidth = (totalCardWidth - gap * 3) / 4

  const cards = [
    {
      label: 'TOTAL QUANTITY',
      value: formatQtyKg(stats.totalKg),
      sub: `API: ${formatQtyKg(stats.apiKg)}`,
    },
    {
      label: 'TOTAL VALUE (INR)',
      value: pdfInr(stats.totalInr, true),
      sub: pdfInr(stats.totalInr, false),
    },
    {
      label: 'TOTAL VALUE (USD)',
      value: pdfUsd(stats.totalUsd, true),
      sub: pdfUsd(stats.totalUsd, false),
    },
    {
      label: 'SHIPMENTS & BILLS',
      value: formatInt(stats.totalRows),
      sub: `${formatInt(stats.distinctBills)} bills | ${formatInt(stats.distinctCountries)} countries`,
    },
  ]

  cards.forEach((card, i) => {
    const x = 14 + i * (cardWidth + gap)
    doc.setFillColor(...LIGHT_BG)
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.3)
    doc.roundedRect(x, cardTop, cardWidth, cardHeight, 1.5, 1.5, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.8)
    doc.setTextColor(...SLATE)
    doc.text(card.label, x + 3, cardTop + 5.5)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(...NAVY)
    doc.text(card.value, x + 3, cardTop + 12.2, { maxWidth: cardWidth - 6 })

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(...SLATE)
    doc.text(card.sub, x + 3, cardTop + 17.2, { maxWidth: cardWidth - 6 })
  })

  let cursorY = cardTop + cardHeight + 9

  // Table 1: Top Partner Countries
  cursorY = drawSectionHeading(doc, '1. Top Partner Countries', cursorY)
  const topCountries = (overview.topCountries ?? []).slice(0, 12)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['#', 'Country', 'Qty (kg)', 'Value (INR)', 'Value (USD)', 'Shipments']],
    body:
      topCountries.length > 0
        ? topCountries.map((c, idx) => [
            String(idx + 1),
            c.name || 'Unknown',
            formatQtyKg(c.totalKg),
            pdfInr(c.totalInr, false),
            pdfUsd(c.totalUsd, false),
            formatInt(c.rows),
          ])
        : [['-', 'No partner countries in scope', '-', '-', '-', '0']],
    theme: 'striped',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: INK },
    alternateRowStyles: { fillColor: LIGHT_BG },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', cellWidth: 20 },
    },
  })

  cursorY = getLastTableY(doc, cursorY + 20) + 8

  // Table 2: Top Indian Parties
  cursorY = drawSectionHeading(doc, '2. Top Indian Exporters / Importers', cursorY)
  const topParties = (overview.topIndianParties ?? []).slice(0, 12)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['#', 'Company', 'Qty (kg)', 'Value (INR)', 'Shipments']],
    body:
      topParties.length > 0
        ? topParties.map((p, idx) => [
            String(idx + 1),
            p.name || 'Unknown',
            formatQtyKg(p.totalKg),
            pdfInr(p.totalInr, false),
            formatInt(p.rows),
          ])
        : [['-', 'No Indian parties in scope', '-', '-', '0']],
    theme: 'striped',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: INK },
    alternateRowStyles: { fillColor: LIGHT_BG },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 34 },
      4: { halign: 'right', cellWidth: 20 },
    },
  })

  cursorY = getLastTableY(doc, cursorY + 20) + 8

  // Table 3: Top Products & Rates
  cursorY = drawSectionHeading(doc, '3. Top Products & Commercial Rates', cursorY)
  const topProducts = (overview.topProducts ?? []).slice(0, 12)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['Product', 'HS Code', 'Qty (kg)', 'Value (INR)', 'Avg INR/kg', 'Avg USD/kg']],
    body:
      topProducts.length > 0
        ? topProducts.map((pr) => [
            pr.product || 'Unspecified',
            pr.hsCode || '-',
            formatQtyKg(pr.qtyKg),
            pdfInr(pr.totalInr, false),
            pdfRateInr(pr.avgRateInr),
            pdfRateUsd(pr.avgRateUsd),
          ])
        : [['No products in scope', '-', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.5, textColor: INK },
    alternateRowStyles: { fillColor: LIGHT_BG },
    columnStyles: {
      1: { halign: 'center', cellWidth: 18 },
      2: { halign: 'right', cellWidth: 22 },
      3: { halign: 'right', cellWidth: 28 },
      4: { halign: 'right', cellWidth: 24 },
      5: { halign: 'right', cellWidth: 22 },
    },
  })

  cursorY = getLastTableY(doc, cursorY + 20) + 8

  // Table 4: Data Quality Summary
  cursorY = drawSectionHeading(doc, '4. Data Quality & Audit Summary', cursorY)
  const outlierCount = directory.groups.reduce(
    (acc, g) => acc + (g.rateSummary?.outlierRows ?? 0),
    0,
  )
  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['Quality Indicator', 'Count / Metric', 'Governance Note']],
    body: [
      [
        'Duplicate Shipments',
        formatInt(quality.duplicateRowCount),
        `Potential INR impact: ${pdfInr(quality.duplicateInrImpact, false)}`,
      ],
      [
        'Withheld Buyers (TO THE ORDER)',
        formatInt(quality.withheldBuyerRows),
        'Isolated from named counterparty totals',
      ],
      [
        'Missing Currency Rows',
        formatInt(quality.missingCurrencyRows),
        'INR totals summed with exact Decimal.js precision',
      ],
      [
        'Unknown Indian State Rows',
        formatInt(quality.unknownStateRows),
        'Address state could not be parsed from raw record',
      ],
      [
        'Outlier Rows Trimmed (Rates)',
        formatInt(outlierCount),
        'Excluded from weighted average commercial unit rates',
      ],
    ],
    theme: 'striped',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: INK },
    alternateRowStyles: { fillColor: LIGHT_BG },
    columnStyles: {
      1: { halign: 'right', cellWidth: 28 },
    },
  })

  // Footer on every page
  const totalPages = doc.getNumberOfPages()
  const pageHeight = doc.internal.pageSize.getHeight()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.25)
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...SLATE)
    doc.text(
      `Atlas Platform V3 — Sarv Biolabs Private Limited | Audit Hash: ${shortHash} | Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' },
    )
  }

  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' })
}
