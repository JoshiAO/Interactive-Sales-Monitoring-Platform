import * as XLSX from 'xlsx-js-style';
import type { PillarAnalytics } from '../hooks/useTmoData';
import type { SsrEnrichedRow } from '../hooks/useSsrData';

interface ExportTmoArgs {
  allAnalytics: PillarAnalytics;
  promoAnalytics: PillarAnalytics;
  npdAnalytics: PillarAnalytics;
  tradeDealAnalytics: PillarAnalytics;
  priceOffAnalytics: PillarAnalytics;
  ssrRows: SsrEnrichedRow[];
  ssrByProduct: Record<string, { onHandCs: number; allocCs: number; totalCs: number; totalValue: number; bomTotalCs: number; hasBom: boolean; availPct: number | null }>;
  soldByBranchSku: Record<string, number>;
  includeSsr: boolean;
  hideValuation: boolean;
  monthLabel: string;
  branchLabel: string;
  teamLabel: string;
}

const headerStyle = {
  font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 },
  fill: { fgColor: { rgb: '1E3A8A' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: {
    top: { style: 'thin', color: { rgb: '0F172A' } },
    bottom: { style: 'thin', color: { rgb: '0F172A' } },
    left: { style: 'thin', color: { rgb: '0F172A' } },
    right: { style: 'thin', color: { rgb: '0F172A' } }
  }
};

const sectionStyle = {
  font: { bold: true, color: { rgb: '0F172A' }, sz: 11 },
  fill: { fgColor: { rgb: 'DBEAFE' } },
  alignment: { horizontal: 'left', vertical: 'center' }
};

const cellStyle = {
  font: { sz: 10 },
  alignment: { horizontal: 'left', vertical: 'center' },
  border: {
    top: { style: 'thin', color: { rgb: 'E2E8F0' } },
    bottom: { style: 'thin', color: { rgb: 'E2E8F0' } },
    left: { style: 'thin', color: { rgb: 'E2E8F0' } },
    right: { style: 'thin', color: { rgb: 'E2E8F0' } }
  }
};

const numStyle = { ...cellStyle, alignment: { horizontal: 'right', vertical: 'center' }, numFmt: '#,##0.00' };
const intStyle = { ...cellStyle, alignment: { horizontal: 'right', vertical: 'center' }, numFmt: '#,##0' };
const pctStyle = { ...cellStyle, alignment: { horizontal: 'right', vertical: 'center' }, numFmt: '0.0%' };

const styleSheet = (ws: XLSX.WorkSheet, headerRows: number[], sectionRows: number[], numCols: number[], intCols: number[], pctCols: number[], colWidths: number[]) => {
  const ref = ws['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let R = range.s.r; R <= range.e.r; R++) {
    const isHeader = headerRows.includes(R);
    const isSection = sectionRows.includes(R);
    for (let C = range.s.c; C <= range.e.c; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[addr]) continue;
      if (isHeader) ws[addr].s = headerStyle;
      else if (isSection) ws[addr].s = sectionStyle;
      else if (pctCols.includes(C)) ws[addr].s = pctStyle;
      else if (intCols.includes(C)) ws[addr].s = intStyle;
      else if (numCols.includes(C)) ws[addr].s = numStyle;
      else ws[addr].s = cellStyle;
    }
  }
  ws['!cols'] = colWidths.map(w => ({ wch: w }));
};

const buildPillarSheet = (
  analytics: PillarAnalytics,
  title: string,
  valueLabel: string,
  ssrByProduct: ExportTmoArgs['ssrByProduct']
): XLSX.WorkSheet => {
  const rows: any[][] = [];
  const headerRows: number[] = [];
  const sectionRows: number[] = [];

  rows.push([`${title} — Trade Marketing Report`]);
  sectionRows.push(0);
  rows.push([]);

  // 1. Per Branch
  sectionRows.push(rows.length);
  rows.push(['BY BRANCH']);
  headerRows.push(rows.length);
  rows.push(['Branch', 'Active SKUs', 'UBA (Deduped)', 'Volume (CS)', valueLabel, 'GSR', 'BSR']);
  analytics.byBranch.forEach(b => {
    rows.push([b.label, b.itemCount, b.uba, b.volume, b.stt, b.gsr, b.bsr]);
  });
  rows.push([]);

  // 2. Per Team
  sectionRows.push(rows.length);
  rows.push(['BY TEAM']);
  headerRows.push(rows.length);
  rows.push(['Team', 'Branch', 'UBA (Deduped)', 'Volume (CS)', valueLabel, 'GSR', 'BSR']);
  analytics.byTeam.forEach(t => {
    rows.push([t.label, t.branch || '-', t.uba, t.volume, t.stt, t.gsr, t.bsr]);
  });
  rows.push([]);

  // 3. Per Salesman
  sectionRows.push(rows.length);
  rows.push(['BY SALESMAN']);
  headerRows.push(rows.length);
  rows.push(['Salesman Code', 'Salesman Name', 'Team', 'Branch', 'UBA (Deduped)', 'Volume (CS)', valueLabel, 'GSR', 'BSR']);
  analytics.bySalesman.forEach(s => {
    rows.push([s.key, s.label, s.team || '-', s.branch || '-', s.uba, s.volume, s.stt, s.gsr, s.bsr]);
  });
  rows.push([]);

  // 4. Per Item (SKU) with SSR Stock & Sell-Through
  sectionRows.push(rows.length);
  rows.push(['BY ITEM (SKU)']);
  headerRows.push(rows.length);
  rows.push(['Product Code', 'Description', 'Category', 'Parent SKU', 'UBA', 'Volume (CS)', valueLabel, 'GSR', 'BSR', 'On Hand (CS)', 'Allocated (CS)', 'Sell-Through %']);
  analytics.items.forEach(it => {
    const ssr = ssrByProduct[it.product_code];
    const oh = ssr?.onHandCs || 0;
    const al = ssr?.allocCs || 0;
    const denom = ssr?.hasBom && ssr.bomTotalCs > 0 ? ssr.bomTotalCs : (it.volume + oh + al);
    const sellThrough = denom > 0 ? Math.min(1, Math.max(0, it.volume / denom)) : 0;
    rows.push([
      it.product_code,
      it.product_description,
      it.category,
      it.parent_sku || '-',
      it.uba,
      it.volume,
      it.stt,
      it.gsr,
      it.bsr,
      oh,
      al,
      sellThrough
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  styleSheet(
    ws,
    headerRows,
    sectionRows,
    [3, 4, 5, 6, 7, 8, 9, 10],
    [2],
    [11],
    [16, 42, 16, 14, 14, 14, 16, 14, 14, 14, 14, 14]
  );
  return ws;
};

export const exportTmoReportToExcel = (args: ExportTmoArgs) => {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Executive Summary
  const execRows: any[][] = [];
  const execHeaders: number[] = [];
  const execSections: number[] = [];

  execRows.push([`Trade Marketing BI Summary — ${args.monthLabel} | Branch: ${args.branchLabel} | Team: ${args.teamLabel}`]);
  execSections.push(0);
  execRows.push([]);

  execSections.push(execRows.length);
  execRows.push(['PILLAR SUMMARY']);
  execHeaders.push(execRows.length);
  execRows.push(['Pillar', 'Active SKUs', 'UBA (Deduped)', 'Volume (CS)', 'Value (PHP)', 'GSR', 'BSR']);
  [
    { name: 'Promo Packs / Bundles', a: args.promoAnalytics },
    { name: 'New Products (NPD)', a: args.npdAnalytics },
    { name: 'Trade Deals (Free Goods)', a: args.tradeDealAnalytics },
    { name: 'Price Off', a: args.priceOffAnalytics },
    { name: 'ALL TRADE MARKETING', a: args.allAnalytics }
  ].forEach(p => {
    execRows.push([
      p.name, p.a.totals.activeItems, p.a.totals.uba,
      p.a.totals.volume, p.a.totals.stt, p.a.totals.gsr, p.a.totals.bsr
    ]);
  });
  execRows.push([]);

  execSections.push(execRows.length);
  execRows.push(['BRANCH COMPARISON (ALL TMO)']);
  execHeaders.push(execRows.length);
  execRows.push(['Branch', 'Active SKUs', 'UBA (Deduped)', 'Volume (CS)', 'Value (PHP)', 'GSR', 'BSR']);
  args.allAnalytics.byBranch.forEach(b => {
    execRows.push([b.label, b.itemCount, b.uba, b.volume, b.stt, b.gsr, b.bsr]);
  });
  execRows.push([]);

  execSections.push(execRows.length);
  execRows.push(['WEEKLY TREND (ALL TMO)']);
  execHeaders.push(execRows.length);
  execRows.push(['Week', 'Volume (CS)', 'Value (PHP)', 'UBA']);
  args.allAnalytics.byWeek.forEach(w => {
    execRows.push([w.week, w.volume, w.stt, w.uba]);
  });

  const execWs = XLSX.utils.aoa_to_sheet(execRows);
  styleSheet(execWs, execHeaders, execSections, [3, 4, 5, 6], [1, 2], [], [34, 14, 16, 16, 18, 14, 14]);
  XLSX.utils.book_append_sheet(wb, execWs, 'Executive Summary');

  // Sheets 2, 3, 4, 5: Pillar Reports
  XLSX.utils.book_append_sheet(wb, buildPillarSheet(args.promoAnalytics, 'Promo Packs & Bundles', 'Value (STT)', args.ssrByProduct), 'Promo Packs');
  XLSX.utils.book_append_sheet(wb, buildPillarSheet(args.npdAnalytics, 'New Products (NPD)', 'Value (STT)', args.ssrByProduct), 'New Products');
  XLSX.utils.book_append_sheet(wb, buildPillarSheet(args.tradeDealAnalytics, 'Trade Deals (Free Goods)', 'Free Goods Value', args.ssrByProduct), 'Trade Deals');
  XLSX.utils.book_append_sheet(wb, buildPillarSheet(args.priceOffAnalytics, 'Price Off', 'Value (STT)', args.ssrByProduct), 'Price Off');

  // Sheet 5: SSR Reconciliation
  if (args.includeSsr && args.ssrRows.length > 0) {
    const ssrAoA: any[][] = [];
    const ssrHeaders = args.hideValuation
      ? ['Branch', 'Product Code', 'Description', 'TMO Tag', 'Category', 'BOM (CS)', 'MTD Sold (CS)', 'Implied Restock', 'On Hand (CS)', 'On Hand (SC)', 'On Hand (PC)', 'Allocated (CS)', 'Allocated (SC)', 'Allocated (PC)', 'Sell-Through %', 'Branch ADS', 'DOI (Days)', 'Avail %']
      : ['Branch', 'Product Code', 'Description', 'TMO Tag', 'Category', 'BOM (CS)', 'MTD Sold (CS)', 'Implied Restock', 'On Hand (CS)', 'On Hand (SC)', 'On Hand (PC)', 'Allocated (CS)', 'Allocated (SC)', 'Allocated (PC)', 'Total Value (PHP)', 'Sell-Through %', 'Branch ADS', 'DOI (Days)', 'Avail %'];

    ssrAoA.push(ssrHeaders);
    args.ssrRows.forEach(r => {
      const mtdSold = args.soldByBranchSku[r.key] || 0;
      const bomCs = r.bom_total_cs ?? 0;
      const impliedRestock = r.bom_total_cs !== null ? (r.total_cs + mtdSold - r.bom_total_cs) : 0;
      const denom = r.bom_total_cs !== null && r.bom_total_cs > 0 ? r.bom_total_cs : (mtdSold + r.total_cs);
      const sellThrough = denom > 0 ? Math.min(1, Math.max(0, mtdSold / denom)) : 0;
      const avail = r.avail_pct !== null ? r.avail_pct / 100 : 0;

      if (args.hideValuation) {
        ssrAoA.push([
          r.branch, r.product_code, r.product_description, r.tmo_type, r.category,
          bomCs, mtdSold, impliedRestock, r.on_hand_cs, r.on_hand_scs, r.on_hand_pc, r.alloc_cs, r.alloc_scs, r.alloc_pc,
          sellThrough, r.branch_ads, r.doi !== null ? Math.round(r.doi * 10) / 10 : '-', avail
        ]);
      } else {
        ssrAoA.push([
          r.branch, r.product_code, r.product_description, r.tmo_type, r.category,
          bomCs, mtdSold, impliedRestock, r.on_hand_cs, r.on_hand_scs, r.on_hand_pc, r.alloc_cs, r.alloc_scs, r.alloc_pc,
          r.total_value, sellThrough, r.branch_ads, r.doi !== null ? Math.round(r.doi * 10) / 10 : '-', avail
        ]);
      }
    });

    const ssrWs = XLSX.utils.aoa_to_sheet(ssrAoA);
    if (args.hideValuation) {
      styleSheet(ssrWs, [0], [], [5, 6, 7, 8, 11, 15], [9, 10, 12, 13], [14, 17], [10, 14, 42, 13, 14, 12, 13, 14, 13, 12, 12, 13, 12, 12, 14, 12, 12, 10]);
    } else {
      styleSheet(ssrWs, [0], [], [5, 6, 7, 8, 11, 14, 16], [9, 10, 12, 13], [15, 18], [10, 14, 42, 13, 14, 12, 13, 14, 13, 12, 12, 13, 12, 12, 16, 14, 12, 12, 10]);
    }
    XLSX.utils.book_append_sheet(wb, ssrWs, 'SSR Reconciliation');
  }

  const safeMonth = args.monthLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Trade_Marketing_BI_${safeMonth}.xlsx`);
};

