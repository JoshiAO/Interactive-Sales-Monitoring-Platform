import { saveAs } from 'file-saver';
import type { AgeingRow } from '../hooks/useAgeingData';

interface ExportAgeingArgs {
  rows: AgeingRow[];
  reportDate: string;
  branchFilter: string;
  categoryFilter: string;
  search: string;
  sortLabel?: string;
  statusColorMap: Record<string, string>;
  sourceOptions: string[];
  statusOptions: string[];
}

const thinBorder = {
  top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } }
};

const darkHeaderBorder = {
  top: { style: 'thin' as const, color: { argb: 'FF0F172A' } },
  bottom: { style: 'medium' as const, color: { argb: 'FF0F172A' } },
  left: { style: 'thin' as const, color: { argb: 'FF334155' } },
  right: { style: 'thin' as const, color: { argb: 'FF334155' } }
};

const toArgb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;

const STATUS_TINT_MAP: Record<string, { bg: string; fg: string }> = {
  '#3b82f6': { bg: 'FFDBEAFE', fg: 'FF1D4ED8' },
  '#10b981': { bg: 'FFDCFCE7', fg: 'FF15803D' },
  '#f59e0b': { bg: 'FFFEF3C7', fg: 'FFB45309' },
  '#fb923c': { bg: 'FFFFEDD5', fg: 'FFC2410C' },
  '#ef4444': { bg: 'FFFEE2E2', fg: 'FFB91C1C' },
  '#a855f7': { bg: 'FFF3E8FF', fg: 'FF7E22CE' },
  '#06b6d4': { bg: 'FFCFFAFE', fg: 'FF0E7490' },
  '#94a3b8': { bg: 'FFF1F5F9', fg: 'FF334155' }
};

export const exportAgeingToExcel = async ({
  rows,
  reportDate,
  branchFilter,
  categoryFilter,
  search,
  sortLabel,
  statusColorMap,
  sourceOptions,
  statusOptions
}: ExportAgeingArgs) => {
  // Lazy-load ExcelJS only when user exports so main bundle stays light
  const ExcelJSModule: any = await import('exceljs');
  const ExcelJS = ExcelJSModule?.Workbook
    ? ExcelJSModule
    : ExcelJSModule?.default?.Workbook
      ? ExcelJSModule.default
      : (globalThis as any).ExcelJS;
  if (!ExcelJS?.Workbook) {
    throw new Error('ExcelJS Workbook constructor could not be loaded.');
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sales Monitoring Platform';
  wb.created = new Date();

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
  const colCount = headers.length; // 18 (A..R)

  // Include any legacy values already on rows so Excel data validation never flags existing data
  const finalSources = Array.from(
    new Set([
      ...sourceOptions.map(s => s.trim()).filter(Boolean),
      ...rows.map(r => (r.stock_source || '').trim()).filter(Boolean)
    ])
  );
  const finalStatuses = Array.from(
    new Set([
      ...statusOptions.map(s => s.trim()).filter(Boolean),
      ...rows.map(r => (r.status || '').trim()).filter(Boolean)
    ])
  );

  // Main sheet
  const ws = wb.addWorksheet('Ageing Report', {
    views: [{ state: 'frozen', ySplit: 5 }]
  });

  // Hidden lookup sheet for Data Validation dropdowns (avoids Excel's 255-char inline formula limit)
  const listWs = wb.addWorksheet('Dropdown_Lists', { state: 'hidden' });
  listWs.getCell('A1').value = 'Sources';
  listWs.getCell('B1').value = 'Statuses';
  finalSources.forEach((src, i) => {
    listWs.getCell(i + 2, 1).value = src;
  });
  finalStatuses.forEach((st, i) => {
    listWs.getCell(i + 2, 2).value = st;
  });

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

  // Row 1: Title Banner
  ws.mergeCells(1, 1, 1, colCount);
  const titleRow = ws.getRow(1);
  titleRow.height = 28;
  const titleCell = ws.getCell(1, 1);
  titleCell.value = 'AGEING INVENTORY REPORT (5-DAY ACTION BUFFER)';
  for (let c = 1; c <= colCount; c++) {
    const cell = ws.getCell(1, c);
    cell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: 'left', vertical: 'center', indent: 1 };
  }

  // Row 2: Metadata Strip
  ws.mergeCells(2, 1, 2, colCount);
  const metaRow = ws.getRow(2);
  metaRow.height = 20;
  ws.getCell(2, 1).value = filterSummaryParts.join('   |   ');
  for (let c = 1; c <= colCount; c++) {
    const cell = ws.getCell(2, c);
    cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF1E3A8A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.alignment = { horizontal: 'left', vertical: 'center', indent: 1 };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } } };
  }

  // Row 3: Summary KPI Ribbon
  const kpiRow = ws.getRow(3);
  kpiRow.height = 22;
  const kpiBlocks: Array<{ start: number; end: number; text: string; bg: string; fg: string }> = [
    { start: 1, end: 1, text: 'SUMMARY', bg: 'FF1E293B', fg: 'FFFFFFFF' },
    { start: 2, end: 3, text: `Total Lines: ${rows.length.toLocaleString()}`, bg: 'FFF1F5F9', fg: 'FF0F172A' },
    { start: 4, end: 5, text: `Total Qty: ${totalQty.toLocaleString()}`, bg: 'FFDBEAFE', fg: 'FF1E40AF' },
    { start: 6, end: 7, text: `Expired: ${expiredCount}`, bg: 'FFFEE2E2', fg: 'FFB91C1C' },
    { start: 8, end: 9, text: `1–30 Days: ${criticalCount}`, bg: 'FFFFEDD5', fg: 'FFC2410C' },
    { start: 10, end: 11, text: `31–60 Days: ${warningCount}`, bg: 'FFFEF3C7', fg: 'FFB45309' },
    { start: 12, end: 13, text: `> 60 Days: ${safeCount}`, bg: 'FFDCFCE7', fg: 'FF15803D' }
  ];
  kpiBlocks.forEach(b => {
    if (b.end > b.start) ws.mergeCells(3, b.start, 3, b.end);
    ws.getCell(3, b.start).value = b.text;
    for (let c = b.start; c <= b.end; c++) {
      const cell = ws.getCell(3, c);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: b.fg } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg } };
      cell.alignment = { horizontal: 'center', vertical: 'center' };
      cell.border = thinBorder;
    }
  });

  // Row 4: Spacer
  ws.getRow(4).height = 8;

  // Row 5: Table Headers
  const headerRowIdx = 5;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.height = 26;
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
    cell.border = darkHeaderBorder;
  });

  // Data Validation formula strings referencing hidden Dropdown_Lists sheet
  const sourceValidation = finalSources.length > 0
    ? {
        type: 'list' as const,
        allowBlank: true,
        formulae: [`Dropdown_Lists!$A$2:$A$${finalSources.length + 1}`],
        showErrorMessage: true,
        errorStyle: 'warning' as const,
        errorTitle: 'Invalid Source',
        error: 'Please choose a Source from the dropdown list.'
      }
    : undefined;

  const statusValidation = finalStatuses.length > 0
    ? {
        type: 'list' as const,
        allowBlank: true,
        formulae: [`Dropdown_Lists!$B$2:$B$${finalStatuses.length + 1}`],
        showErrorMessage: true,
        errorStyle: 'warning' as const,
        errorTitle: 'Invalid Status',
        error: 'Please choose a Status from the dropdown list.'
      }
    : undefined;

  // Data Rows (Row 6+)
  rows.forEach((r, idx) => {
    const rowIdx = headerRowIdx + 1 + idx;
    const excelRow = ws.getRow(rowIdx);
    excelRow.height = (r.remarks && r.remarks.length > 40) || (r.item_description && r.item_description.length > 45) ? 30 : 21;

    const zebraBg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
    const hist = Array.isArray(r.qty_history) ? r.qty_history : [];
    const hasPrev = hist.length >= 2;
    const prevQty = hasPrev ? Number(hist[hist.length - 2][1]) : '';
    const qtyMove = hasPrev ? (Number(r.qty) - Number(hist[hist.length - 2][1])) : null;
    const idlNum = typeof r.idl === 'number' ? r.idl : parseFloat(String(r.idl));

    const isExpired = r.days_to_go === 'Expired' || (typeof r.days_to_go === 'number' && r.days_to_go <= 0);
    const dtgNum = typeof r.days_to_go === 'number' ? r.days_to_go : -1;
    const isCritical = !isExpired && dtgNum <= 30;
    const isWarning = !isExpired && dtgNum > 30 && dtgNum <= 60;

    const values: any[] = [
      r.branch || '',
      r.category || '',
      r.item_code || '',
      r.item_description || '',
      Number(r.ads) || 0,
      r.production_date || '',
      r.expiry_date || '',
      Number(r.qty) || 0,
      prevQty,
      qtyMove === null ? '' : qtyMove,
      r.uom || '',
      r.days_to_go,
      isNaN(idlNum) ? (r.idl ?? '') : idlNum,
      r.timestamp || '-',
      r.source || '-',
      r.stock_source || '',
      r.status || '',
      r.remarks || ''
    ];

    values.forEach((val, col0) => {
      const c = col0 + 1;
      const cell = excelRow.getCell(c);
      cell.value = val;

      let bg = zebraBg;
      let fg = 'FF0F172A';
      let bold = false;
      let horizontal: 'left' | 'center' | 'right' = 'left';
      let wrapText = false;

      if ([1, 3, 6, 7, 11, 14, 15, 16].includes(c)) {
        horizontal = 'center';
      } else if (c === 4 || c === 18) {
        horizontal = 'left';
        wrapText = true;
      } else if (c === 5 || c === 13) {
        horizontal = 'right';
        cell.numFmt = '#,##0.00';
      } else if (c === 8 || c === 9) {
        horizontal = 'right';
        cell.numFmt = '#,##0';
        if (c === 8) bold = true;
      } else if (c === 10) {
        horizontal = 'right';
        if (qtyMove !== null) {
          cell.numFmt = '+#,##0;-#,##0;0';
          bold = qtyMove !== 0;
          if (qtyMove < 0) { bg = 'FFDCFCE7'; fg = 'FF15803D'; }
          else if (qtyMove > 0) { bg = 'FFFEF3C7'; fg = 'FFB45309'; }
          else { fg = 'FF64748B'; }
        }
      } else if (c === 12) {
        horizontal = 'center';
        bold = true;
        if (isExpired) { bg = 'FFFEE2E2'; fg = 'FFB91C1C'; }
        else if (isCritical) { bg = 'FFFFEDD5'; fg = 'FFC2410C'; }
        else if (isWarning) { bg = 'FFFEF3C7'; fg = 'FFB45309'; }
        else { fg = 'FF047857'; }
      } else if (c === 17) {
        horizontal = 'center';
        if (r.status) {
          bold = true;
          const rawHex = (statusColorMap[r.status] || '#3b82f6').toLowerCase();
          const tint = STATUS_TINT_MAP[rawHex] || { bg: 'FFE2E8F0', fg: toArgb(rawHex) };
          bg = tint.bg;
          fg = tint.fg;
        }
      }

      if (c === 7) {
        if (isExpired || isCritical) { fg = 'FFB91C1C'; bold = true; }
        else if (isWarning) { fg = 'FFC2410C'; bold = true; }
      }

      if (c === 15) {
        fg = r.source === 'Manual' ? 'FFB45309' : 'FF047857';
        bold = true;
      }

      cell.font = { name: 'Calibri', size: 10, bold, color: { argb: fg } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { horizontal, vertical: 'center', wrapText };
      cell.border = thinBorder;

      // Attach Excel Data Validation dropdowns to Source (Col 16 / P) & Status (Col 17 / Q)
      if (c === 16 && sourceValidation) {
        cell.dataValidation = sourceValidation;
      }
      if (c === 17 && statusValidation) {
        cell.dataValidation = statusValidation;
      }
    });
  });

  // Footer Totals Row
  const lastDataRowIdx = headerRowIdx + rows.length;
  const footerRowIdx = lastDataRowIdx + 1;
  const footerRow = ws.getRow(footerRowIdx);
  footerRow.height = 24;
  footerRow.getCell(1).value = 'TOTAL';
  footerRow.getCell(2).value = `${rows.length.toLocaleString()} items`;
  footerRow.getCell(8).value = rows.length > 0
    ? { formula: `SUM(H${headerRowIdx + 1}:H${lastDataRowIdx})`, result: totalQty }
    : 0;

  for (let c = 1; c <= colCount; c++) {
    const cell = footerRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.alignment = { horizontal: c === 8 ? 'right' : c === 1 ? 'center' : 'left', vertical: 'center' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      bottom: { style: 'double', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF93C5FD' } },
      right: { style: 'thin', color: { argb: 'FF93C5FD' } }
    };
    if (c === 8) cell.numFmt = '#,##0';
  }

  // Auto-filter on table headers
  ws.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: Math.max(headerRowIdx, lastDataRowIdx), column: colCount }
  };

  // Column widths
  const widths = [10, 15, 13, 40, 11, 13, 13, 10, 10, 12, 10, 16, 10, 13, 10, 18, 22, 34];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const parts = ['Ageing_Report'];
  if (branchFilter !== 'all') parts.push(branchFilter.replace(/[^a-zA-Z0-9_-]/g, ''));
  if (categoryFilter !== 'all') parts.push(categoryFilter.replace(/[^a-zA-Z0-9_-]/g, ''));
  parts.push(todayStr);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  saveAs(blob, `${parts.join('_')}.xlsx`);
};
