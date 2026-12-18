import * as XLSX from 'xlsx-js-style';
import type { AgeingRow } from '../hooks/useAgeingData';

interface ExportAgeingArgs {
  rows: AgeingRow[];
  reportDate: string;
  branchFilter: string;
  categoryFilter: string;
  search: string;
  sortLabel?: string;
  statusColorMap: Record<string, string>;
}

const thinBorder = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } }
};

const darkBorder = {
  top: { style: 'thin', color: { rgb: '0F172A' } },
  bottom: { style: 'medium', color: { rgb: '0F172A' } },
  left: { style: 'thin', color: { rgb: '334155' } },
  right: { style: 'thin', color: { rgb: '334155' } }
};

const hexToRgb = (hex: string) => hex.replace('#', '').toUpperCase();

// Soft pastel background tints matching status hex colors
const STATUS_TINT_MAP: Record<string, { bg: string; fg: string }> = {
  '#3b82f6': { bg: 'DBEAFE', fg: '1D4ED8' },
  '#10b981': { bg: 'DCFCE7', fg: '15803D' },
  '#f59e0b': { bg: 'FEF3C7', fg: 'B45309' },
  '#fb923c': { bg: 'FFEDD5', fg: 'C2410C' },
  '#ef4444': { bg: 'FEE2E2', fg: 'B91C1C' },
  '#a855f7': { bg: 'F3E8FF', fg: '7E22CE' },
  '#06b6d4': { bg: 'CFFAFE', fg: '0E7490' },
  '#94a3b8': { bg: 'F1F5F9', fg: '334155' }
};

export const exportAgeingToExcel = ({
  rows,
  reportDate,
  branchFilter,
  categoryFilter,
  search,
  sortLabel,
  statusColorMap
}: ExportAgeingArgs) => {
  const wb = XLSX.utils.book_new();
  const todayStr = new Date().toISOString().split('T')[0];

  const headers = [
    'Branch',
    'Category',
    'Item Code',
    'Item Description',
    'ADS',
    'Prod. Date',
    'Expiry Date',
    'Qty',
    'Prev Qty',
    'Movement',
    'UOM',
    'Days to Go (-5d)',
    'IDL',
    'Updated',
    'Entry',
    'Source',
    'Status',
    'Remarks'
  ];
  const colCount = headers.length;

  // Compute summary stats
  let totalQty = 0;
  let expiredCount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  let safeCount = 0;

  rows.forEach(r => {
    totalQty += Number(r.qty) || 0;
    if (r.days_to_go === 'Expired') expiredCount++;
    else {
      const d = Number(r.days_to_go);
      if (isNaN(d) || d <= 0) expiredCount++;
      else if (d <= 30) criticalCount++;
      else if (d <= 60) warningCount++;
      else safeCount++;
    }
  });

  const filterSummaryParts = [
    `Exported: ${todayStr}`,
    reportDate ? `Report Date: ${reportDate}` : null,
    `Branch: ${branchFilter === 'all' ? 'All' : branchFilter}`,
    `Category: ${categoryFilter === 'all' ? 'All' : categoryFilter}`,
    search ? `Search: "${search}"` : null,
    sortLabel ? `Sorted by: ${sortLabel}` : null,
    `Rows: ${rows.length.toLocaleString()}`
  ].filter(Boolean);

  const wsData: any[][] = [];

  // Row 0: Title Banner
  wsData.push(['AGEING INVENTORY REPORT (5-DAY ACTION BUFFER)', ...Array(colCount - 1).fill('')]);
  // Row 1: Filter & Metadata Strip
  wsData.push([filterSummaryParts.join('   |   '), ...Array(colCount - 1).fill('')]);
  // Row 2: Summary KPI Strip
  wsData.push([
    'SUMMARY',
    `Total Lines: ${rows.length.toLocaleString()}`,
    '',
    `Total Qty: ${totalQty.toLocaleString()}`,
    '',
    `Expired: ${expiredCount}`,
    '',
    `1–30 Days: ${criticalCount}`,
    '',
    `31–60 Days: ${warningCount}`,
    '',
    `> 60 Days: ${safeCount}`,
    ...Array(colCount - 12).fill('')
  ]);
  // Row 3: Blank Spacer
  wsData.push(Array(colCount).fill(''));
  // Row 4: Table Header
  wsData.push(headers);

  // Row 5+: Data Rows
  const headerRowIdx = 4;
  rows.forEach(r => {
    const hist = Array.isArray(r.qty_history) ? r.qty_history : [];
    const hasPrev = hist.length >= 2;
    const prevQty = hasPrev ? Number(hist[hist.length - 2][1]) : '';
    const qtyMove = hasPrev ? (Number(r.qty) - Number(hist[hist.length - 2][1])) : '';
    const idlNum = typeof r.idl === 'number' ? r.idl : parseFloat(String(r.idl));

    wsData.push([
      r.branch || '',
      r.category || '',
      r.item_code || '',
      r.item_description || '',
      Number(r.ads) || 0,
      r.production_date || '',
      r.expiry_date || '',
      Number(r.qty) || 0,
      prevQty,
      qtyMove,
      r.uom || '',
      r.days_to_go,
      isNaN(idlNum) ? (r.idl ?? '') : idlNum,
      r.timestamp || '-',
      r.source || '-',
      r.stock_source || '',
      r.status || '',
      r.remarks || ''
    ]);
  });

  // Footer Totals Row
  const footerRowIdx = wsData.length;
  wsData.push([
    'TOTAL',
    `${rows.length.toLocaleString()} items`,
    '', '', '', '', '',
    totalQty,
    '', '', '', '', '', '', '', '', '', ''
  ]);

  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Merges for Title, Subtitle, and KPI Strip
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
    { s: { r: 2, c: 1 }, e: { r: 2, c: 2 } },
    { s: { r: 2, c: 3 }, e: { r: 2, c: 4 } },
    { s: { r: 2, c: 5 }, e: { r: 2, c: 6 } },
    { s: { r: 2, c: 7 }, e: { r: 2, c: 8 } },
    { s: { r: 2, c: 9 }, e: { r: 2, c: 10 } },
    { s: { r: 2, c: 11 }, e: { r: 2, c: 12 } }
  ];

  // Style Row 0 (Title Banner)
  for (let c = 0; c < colCount; c++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    if (!ws[addr]) ws[addr] = { t: 's', v: '' };
    ws[addr].s = {
      font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' }, name: 'Calibri' },
      fill: { fgColor: { rgb: '0F172A' } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1 }
    };
  }

  // Style Row 1 (Metadata Strip)
  for (let c = 0; c < colCount; c++) {
    const addr = XLSX.utils.encode_cell({ r: 1, c });
    if (!ws[addr]) ws[addr] = { t: 's', v: '' };
    ws[addr].s = {
      font: { sz: 10, italic: true, color: { rgb: '1E3A8A' }, name: 'Calibri' },
      fill: { fgColor: { rgb: 'EFF6FF' } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1 },
      border: { bottom: { style: 'thin', color: { rgb: 'BFDBFE' } } }
    };
  }

  // Style Row 2 (KPI Ribbon)
  const kpiStyles: Record<number, { bg: string; fg: string }> = {
    0: { bg: '1E293B', fg: 'FFFFFF' },
    1: { bg: 'F1F5F9', fg: '0F172A' },
    2: { bg: 'F1F5F9', fg: '0F172A' },
    3: { bg: 'DBEAFE', fg: '1E40AF' },
    4: { bg: 'DBEAFE', fg: '1E40AF' },
    5: { bg: 'FEE2E2', fg: 'B91C1C' },
    6: { bg: 'FEE2E2', fg: 'B91C1C' },
    7: { bg: 'FFEDD5', fg: 'C2410C' },
    8: { bg: 'FFEDD5', fg: 'C2410C' },
    9: { bg: 'FEF3C7', fg: 'B45309' },
    10: { bg: 'FEF3C7', fg: 'B45309' },
    11: { bg: 'DCFCE7', fg: '15803D' },
    12: { bg: 'DCFCE7', fg: '15803D' }
  };
  for (let c = 0; c < colCount; c++) {
    const addr = XLSX.utils.encode_cell({ r: 2, c });
    if (!ws[addr]) ws[addr] = { t: 's', v: '' };
    const st = kpiStyles[c];
    ws[addr].s = {
      font: { bold: true, sz: 10, color: { rgb: st ? st.fg : '475569' }, name: 'Calibri' },
      fill: { fgColor: { rgb: st ? st.bg : 'FFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: st ? thinBorder : undefined
    };
  }

  // Style Row 4 (Table Header)
  for (let c = 0; c < colCount; c++) {
    const addr = XLSX.utils.encode_cell({ r: headerRowIdx, c });
    if (!ws[addr]) continue;
    ws[addr].s = {
      font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' }, name: 'Calibri' },
      fill: { fgColor: { rgb: '1E3A8A' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: darkBorder
    };
  }

  // Style Data Rows
  rows.forEach((r, i) => {
    const rowIdx = headerRowIdx + 1 + i;
    const zebraBg = i % 2 === 0 ? 'FFFFFF' : 'F8FAFC';

    const hist = Array.isArray(r.qty_history) ? r.qty_history : [];
    const hasPrev = hist.length >= 2;
    const qtyMove = hasPrev ? (Number(r.qty) - Number(hist[hist.length - 2][1])) : null;

    const isExpired = r.days_to_go === 'Expired' || (typeof r.days_to_go === 'number' && r.days_to_go <= 0);
    const dtgNum = typeof r.days_to_go === 'number' ? r.days_to_go : -1;
    const isCritical = !isExpired && dtgNum <= 30;
    const isWarning = !isExpired && dtgNum > 30 && dtgNum <= 60;

    for (let c = 0; c < colCount; c++) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: '' };

      let bg = zebraBg;
      let fg = '0F172A';
      let bold = false;
      let horizontal: 'left' | 'center' | 'right' = 'left';
      let wrapText = false;
      let numFmt: string | undefined;

      if (c === 0 || c === 2 || c === 5 || c === 6 || c === 10 || c === 13 || c === 14) {
        horizontal = 'center';
      } else if (c === 3 || c === 17) {
        horizontal = 'left';
        wrapText = true;
      } else if (c === 4 || c === 12) {
        horizontal = 'right';
        numFmt = '#,##0.00';
      } else if (c === 7 || c === 8) {
        horizontal = 'right';
        numFmt = '#,##0';
        if (c === 7) bold = true;
      } else if (c === 9) {
        horizontal = 'right';
        if (qtyMove !== null) {
          numFmt = '+#,##0;-#,##0;0';
          bold = qtyMove !== 0;
          if (qtyMove < 0) { bg = 'DCFCE7'; fg = '15803D'; }
          else if (qtyMove > 0) { bg = 'FEF3C7'; fg = 'B45309'; }
          else { fg = '64748B'; }
        }
      } else if (c === 11) {
        horizontal = 'center';
        bold = true;
        if (isExpired) { bg = 'FEE2E2'; fg = 'B91C1C'; }
        else if (isCritical) { bg = 'FFEDD5'; fg = 'C2410C'; }
        else if (isWarning) { bg = 'FEF3C7'; fg = 'B45309'; }
        else { fg = '047857'; }
      } else if (c === 15) {
        horizontal = 'center';
      } else if (c === 16) {
        horizontal = 'center';
        if (r.status) {
          bold = true;
          const rawHex = (statusColorMap[r.status] || '#3b82f6').toLowerCase();
          const tint = STATUS_TINT_MAP[rawHex] || { bg: 'E2E8F0', fg: hexToRgb(rawHex) };
          bg = tint.bg;
          fg = tint.fg;
        }
      }

      // Highlight Expiry Date text if Expired or <=30d
      if (c === 6) {
        if (isExpired || isCritical) { fg = 'B91C1C'; bold = true; }
        else if (isWarning) { fg = 'C2410C'; bold = true; }
      }

      // Highlight Entry Source badge softly
      if (c === 14) {
        fg = r.source === 'Manual' ? 'B45309' : '047857';
        bold = true;
      }

      ws[addr].s = {
        font: { sz: 10, bold, color: { rgb: fg }, name: 'Calibri' },
        fill: { fgColor: { rgb: bg } },
        alignment: { horizontal, vertical: 'center', wrapText },
        border: thinBorder,
        ...(numFmt ? { numFmt } : {})
      };
    }
  });

  // Style Footer Totals Row
  for (let c = 0; c < colCount; c++) {
    const addr = XLSX.utils.encode_cell({ r: footerRowIdx, c });
    if (!ws[addr]) ws[addr] = { t: 's', v: '' };
    ws[addr].s = {
      font: { bold: true, sz: 10.5, color: { rgb: '0F172A' }, name: 'Calibri' },
      fill: { fgColor: { rgb: 'DBEAFE' } },
      alignment: { horizontal: c === 7 ? 'right' : c === 0 ? 'center' : 'left', vertical: 'center' },
      border: {
        top: { style: 'medium', color: { rgb: '1E3A8A' } },
        bottom: { style: 'double', color: { rgb: '1E3A8A' } },
        left: { style: 'thin', color: { rgb: '93C5FD' } },
        right: { style: 'thin', color: { rgb: '93C5FD' } }
      },
      ...(c === 7 ? { numFmt: '#,##0' } : {})
    };
  }

  // Auto-filter on table headers
  ws['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: headerRowIdx, c: 0 },
      e: { r: Math.max(headerRowIdx, footerRowIdx - 1), c: colCount - 1 }
    })
  };

  // Column widths
  ws['!cols'] = [
    { wch: 10 }, // Branch
    { wch: 15 }, // Category
    { wch: 13 }, // Item Code
    { wch: 40 }, // Description
    { wch: 11 }, // ADS
    { wch: 13 }, // Prod Date
    { wch: 13 }, // Expiry Date
    { wch: 10 }, // Qty
    { wch: 10 }, // Prev Qty
    { wch: 12 }, // Movement
    { wch: 10 }, // UOM
    { wch: 16 }, // Days to Go (-5d)
    { wch: 10 }, // IDL
    { wch: 13 }, // Updated
    { wch: 10 }, // Entry
    { wch: 16 }, // Source
    { wch: 20 }, // Status
    { wch: 32 }  // Remarks
  ];

  // Row heights
  ws['!rows'] = [
    { hpt: 28 }, // Title
    { hpt: 20 }, // Metadata
    { hpt: 22 }, // KPI Strip
    { hpt: 8 },  // Spacer
    { hpt: 26 }, // Header
    ...rows.map(r => ({ hpt: (r.remarks && r.remarks.length > 40) || (r.item_description && r.item_description.length > 45) ? 30 : 21 })),
    { hpt: 24 }  // Footer
  ];

  const parts = ['Ageing_Report'];
  if (branchFilter !== 'all') parts.push(branchFilter.replace(/[^a-zA-Z0-9_-]/g, ''));
  if (categoryFilter !== 'all') parts.push(categoryFilter.replace(/[^a-zA-Z0-9_-]/g, ''));
  parts.push(todayStr);

  XLSX.utils.book_append_sheet(wb, ws, 'Ageing Report');
  XLSX.writeFile(wb, `${parts.join('_')}.xlsx`);
};

