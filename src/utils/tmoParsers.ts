import * as XLSX from 'xlsx';

export type TmoPillarType = 'PROMOPACK' | 'NPD' | 'TRADEDEALS' | 'PRICEOFF';
export type SsrUploadTag = 'BOM' | 'Daily' | 'EOM';

export interface ParsedSsrRow {
  branch: string;
  product_code: string;
  product_description: string;
  on_hand_cs: number;
  on_hand_scs: number;
  on_hand_pc: number;
  alloc_cs: number;
  alloc_scs: number;
  alloc_pc: number;
  total_inv_amount: number;
}

// Compact tuple stored in ssr_current/all:
// [branch, code, ohCs, ohScs, ohPc, alCs, alScs, alPc, invAmt, descFallback?]
export type SsrCompactTuple = [
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  string?
];

// Compact monthly BOM / EOM entry per "BRANCH:CODE":
// [ohCs, ohPc, alCs, alPc, totalVal]
export type SsrMonthlySkuTuple = [number, number, number, number, number];

// Compact daily trend entry per "YYYY-MM-DD":
// [totalCs, totalVal, kneCs, kneVal, keaCs, keaVal, promoCs, promoVal, npdCs, npdVal, tdCs, tdVal, priceOffCs?, priceOffVal?]
export type SsrDailyTrendTuple = [
  number, number,
  number, number,
  number, number,
  number, number,
  number, number,
  number, number,
  number?, number?
];

// Compact daily TMO pillar tuple per "YYYY-MM-DD":
// [promoCs, promoVal, npdCs, npdVal, tdCs, tdVal, priceOffCs, priceOffVal]
export type TmoPillarDailyTuple = [
  number, number,
  number, number,
  number, number,
  number, number
];

export interface SimplePriceEntry {
  case_price: number;
  subcase_price: number;
  piece_price: number;
}

export const normalizeTmoType = (raw: any): TmoPillarType => {
  const s = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s === 'NPD' || s.includes('NEWPROD')) return 'NPD';
  if (s === 'PRICEOFF' || s.includes('PRICEOFF') || s === 'DISCOUNT' || s === 'POFF') return 'PRICEOFF';
  if (
    s === 'TRADEDEALS' ||
    s === 'TRADEDEAL' ||
    s === 'TD' ||
    s.includes('TRADE') ||
    s.includes('FREEGOOD')
  ) {
    return 'TRADEDEALS';
  }
  return 'PROMOPACK';
};

export const extractParentSku = (row: Record<string, any>): string => {
  if (!row || typeof row !== 'object') return '';
  const targetKeys = [
    'parentsku',
    'parentcode',
    'parentitemcode',
    'freegoodsku',
    'freegoodssku',
    'freegoodcode',
    'parent',
    'basesku'
  ];
  for (const key of Object.keys(row)) {
    const nk = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (targetKeys.includes(nk)) {
      const val = String(row[key] ?? '').trim();
      if (val && val !== '-' && val.toLowerCase() !== 'n/a') return val;
    }
  }
  return '';
};

export const parseNumericCell = (val: any): number => {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val).replace(/,/g, '').replace(/[₱$]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
};

/**
 * Parses the Stock Status Report (SSR) Excel worksheet with its 2-row merged headers:
 * Row 2: [ ... | On Hand (merged 3 cols) | Allocated (merged 3 cols) | ... ]
 * Row 3: Branch Name | Product Code | Product Description | Case | Subcase | Piece | Case | Subcase | Piece | Total inventory amount (...)
 * Safely ignores extra manual formula columns (L-N) and skips footer summary rows.
 */
export const parseSsrWorksheet = (worksheet: XLSX.WorkSheet): ParsedSsrRow[] => {
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
  if (!rawRows || rawRows.length === 0) return [];

  // 1. Find the main sub-header row containing Branch Name & Product Code
  let headerIdx = -1;
  for (let i = 0; i < Math.min(20, rawRows.length); i++) {
    const row = rawRows[i];
    if (!row) continue;
    const joined = row.map(c => String(c || '').toLowerCase()).join(' | ');
    if (
      (joined.includes('product code') || joined.includes('item code')) &&
      (joined.includes('branch') || joined.includes('case'))
    ) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error('Could not detect SSR headers (expected Branch Name, Product Code, Case, Subcase, Piece).');
  }

  const headerRow = rawRows[headerIdx].map(c => String(c || '').trim().toLowerCase());

  const findCol = (pred: (h: string) => boolean, startFrom = 0): number => {
    for (let i = startFrom; i < headerRow.length; i++) {
      if (pred(headerRow[i])) return i;
    }
    return -1;
  };

  const colBranch = findCol(h => h.includes('branch'));
  const colCode = findCol(h => h.includes('product code') || h.includes('item code') || h === 'code');
  const colDesc = findCol(h => h.includes('product description') || h.includes('description'));
  const colInvAmt = findCol(h => h.includes('total inventory amount') || h.includes('inventory amount'));

  // Scan the sub-header row (up to Total Inventory Amount) for the 1st (On Hand) and 2nd (Allocated)
  // sets of Case / Subcase / Piece columns. This is immune to unmerged or centered Row-2 group labels.
  const scanLimit = colInvAmt > 0 ? colInvAmt : Math.min(headerRow.length, 11);
  const caseCols: number[] = [];
  const scsCols: number[] = [];
  const pcCols: number[] = [];

  for (let i = 0; i < scanLimit; i++) {
    const h = headerRow[i].replace(/\s+/g, ' ').trim();
    if (h === 'case' || h === 'cases' || h === 'cs') {
      caseCols.push(i);
    } else if (
      h.includes('subcase') ||
      h.includes('sub case') ||
      h.includes('sub-case') ||
      h === 'sc' ||
      h === 'scs'
    ) {
      scsCols.push(i);
    } else if (h === 'piece' || h === 'pieces' || h === 'pc' || h === 'pcs') {
      pcCols.push(i);
    }
  }

  const colOhCs = caseCols[0] ?? 3;
  const colOhScs = scsCols[0] ?? 4;
  const colOhPc = pcCols[0] ?? 5;
  const colAlCs = caseCols[1] ?? 6;
  const colAlScs = scsCols[1] ?? 7;
  const colAlPc = pcCols[1] ?? 8;

  if (colCode === -1) {
    throw new Error('SSR Product Code column not found.');
  }

  const dedupMap = new Map<string, ParsedSsrRow>();

  for (let r = headerIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!row || row.length === 0) continue;

    const branch = colBranch !== -1 ? String(row[colBranch] ?? '').trim().toUpperCase() : 'ALL';
    const code = String(row[colCode] ?? '').trim();
    const desc = colDesc !== -1 ? String(row[colDesc] ?? '').trim() : '';

    // Skip blank rows or summary/total footer rows
    if (!code || !branch) continue;
    if (branch.startsWith('TOTAL') || branch.startsWith('GRAND') || code.toUpperCase().startsWith('TOTAL')) continue;

    const ohCs = colOhCs !== -1 ? parseNumericCell(row[colOhCs]) : 0;
    const ohScs = colOhScs !== -1 ? parseNumericCell(row[colOhScs]) : 0;
    const ohPc = colOhPc !== -1 ? parseNumericCell(row[colOhPc]) : 0;
    const alCs = colAlCs !== -1 ? parseNumericCell(row[colAlCs]) : 0;
    const alScs = colAlScs !== -1 ? parseNumericCell(row[colAlScs]) : 0;
    const alPc = colAlPc !== -1 ? parseNumericCell(row[colAlPc]) : 0;
    const invAmt = colInvAmt !== -1 ? parseNumericCell(row[colInvAmt]) : 0;

    const key = `${branch}:${code}`;
    const existing = dedupMap.get(key);
    if (existing) {
      existing.on_hand_cs += ohCs;
      existing.on_hand_scs += ohScs;
      existing.on_hand_pc += ohPc;
      existing.alloc_cs += alCs;
      existing.alloc_scs += alScs;
      existing.alloc_pc += alPc;
      existing.total_inv_amount += invAmt;
    } else {
      dedupMap.set(key, {
        branch,
        product_code: code,
        product_description: desc,
        on_hand_cs: ohCs,
        on_hand_scs: ohScs,
        on_hand_pc: ohPc,
        alloc_cs: alCs,
        alloc_scs: alScs,
        alloc_pc: alPc,
        total_inv_amount: invAmt
      });
    }
  }

  return Array.from(dedupMap.values());
};

/**
 * Computes On-Hand Value, Allocated Value, and Total Value for an SSR row.
 * Uses Column J (total_inv_amount) when > 0, and automatically falls back to
 * Pricelist (using parent_sku for FREE GOODS or product_code) when Column J is 0.
 */
export const computeSsrValuation = (
  row: {
    product_code: string;
    on_hand_cs: number;
    on_hand_scs: number;
    on_hand_pc: number;
    alloc_cs: number;
    alloc_scs: number;
    alloc_pc: number;
    total_inv_amount: number;
  },
  priceMap: Record<string, SimplePriceEntry>,
  parentSku?: string
): { totalValue: number; onHandValue: number; allocValue: number; pricePerCase: number; isEstimated: boolean } => {
  const pEntry = priceMap[row.product_code] || (parentSku ? priceMap[parentSku] : undefined);
  const csPrice = pEntry?.case_price || 0;
  const scsPrice = pEntry?.subcase_price || 0;
  const pcPrice = pEntry?.piece_price || 0;

  const estOh = row.on_hand_cs * csPrice + row.on_hand_scs * scsPrice + row.on_hand_pc * pcPrice;
  const estAl = row.alloc_cs * csPrice + row.alloc_scs * scsPrice + row.alloc_pc * pcPrice;
  const estTotal = estOh + estAl;

  if (row.total_inv_amount > 0) {
    // Split total_inv_amount between on-hand and allocated
    let ohRatio = 1;
    if (estTotal > 0) {
      ohRatio = estOh / estTotal;
    } else {
      const ohUnits = row.on_hand_cs + row.on_hand_scs * 0.5 + row.on_hand_pc * 0.04;
      const alUnits = row.alloc_cs + row.alloc_scs * 0.5 + row.alloc_pc * 0.04;
      const sumUnits = ohUnits + alUnits;
      ohRatio = sumUnits > 0 ? ohUnits / sumUnits : 1;
    }
    const onHandValue = row.total_inv_amount * ohRatio;
    const allocValue = row.total_inv_amount - onHandValue;
    return {
      totalValue: row.total_inv_amount,
      onHandValue,
      allocValue,
      pricePerCase: csPrice,
      isEstimated: false
    };
  }

  // Column J is 0 (e.g. FREE GOODS) -> auto-value via Pricelist
  return {
    totalValue: estTotal,
    onHandValue: estOh,
    allocValue: estAl,
    pricePerCase: csPrice,
    isEstimated: estTotal > 0
  };
};

/**
 * Helper to check if monthKeyA (YYYY-MM) is strictly more than `keepMonths` older than currentMonthKey (YYYY-MM).
 */
export const isMonthOlderThan = (monthKey: string, referenceMonthKey: string, keepMonths = 3): boolean => {
  const mA = monthKey.match(/^(\d{4})-(\d{2})$/);
  const mRef = referenceMonthKey.match(/^(\d{4})-(\d{2})$/);
  if (!mA || !mRef) return false;
  const totalA = parseInt(mA[1], 10) * 12 + parseInt(mA[2], 10);
  const totalRef = parseInt(mRef[1], 10) * 12 + parseInt(mRef[2], 10);
  return totalRef - totalA > keepMonths;
};

