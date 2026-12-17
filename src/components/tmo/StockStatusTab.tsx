import React, { useState, useMemo } from 'react';
import { Search, Boxes, GitCompareArrows, Calendar, CheckCircle2 } from 'lucide-react';
import type { SsrEnrichedRow } from '../../hooks/useSsrData';
import type { SsrUploadTag } from '../../utils/tmoParsers';

interface StockStatusTabProps {
  rows: SsrEnrichedRow[];
  soldByBranchSku: Record<string, number>;
  ssrDate: string;
  ssrLastTag: SsrUploadTag | '';
  bomDate: string;
  eomDate: string;
  availTotalDays: number;
  lockedBranch: string | null;
  hideValuation: boolean;
  globalBranch: string;
}

const formatPeso = (val: number) =>
  `₱${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PAGE_SIZE = 50;

export const StockStatusTab: React.FC<StockStatusTabProps> = ({
  rows,
  soldByBranchSku,
  ssrDate,
  ssrLastTag,
  bomDate,
  eomDate,
  availTotalDays,
  lockedBranch,
  hideValuation,
  globalBranch
}) => {
  const [mode, setMode] = useState<'live' | 'reconciliation'>('live');
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [healthFilter, setHealthFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const effectiveBranch = lockedBranch || (globalBranch !== 'all' ? globalBranch : branchFilter);

  const branches = useMemo(() =>
    Array.from(new Set(rows.map(r => r.branch).filter(Boolean))).sort(), [rows]);
  const categories = useMemo(() =>
    Array.from(new Set(rows.map(r => r.category).filter(Boolean))).sort(), [rows]);

  const enrichedRows = useMemo(() => {
    return rows.map(r => {
      const mtdSold = soldByBranchSku[r.key] || 0;
      const bomCs = r.bom_total_cs;
      const impliedRestock = bomCs !== null ? (r.total_cs + mtdSold) - bomCs : null;
      const denom = bomCs !== null && bomCs > 0 ? bomCs : (mtdSold + r.total_cs);
      const sellThrough = denom > 0 ? Math.min(100, Math.max(0, (mtdSold / denom) * 100)) : 0;
      const endCs = r.eom_total_cs !== null ? r.eom_total_cs : r.total_cs;
      const avgInv = bomCs !== null ? (bomCs + endCs) / 2 : endCs;
      const turnover = avgInv > 0 ? mtdSold / avgInv : 0;

      let status: 'OOS' | 'LOW_DOI' | 'OVERSTOCK' | 'ZERO_MOVE' | 'HEALTHY' = 'HEALTHY';
      if (r.on_hand_cs <= 0 && r.on_hand_scs <= 0 && r.on_hand_pc <= 0) status = 'OOS';
      else if (r.doi !== null && r.doi < 7) status = 'LOW_DOI';
      else if (r.doi !== null && r.doi > 45) status = 'OVERSTOCK';
      else if (r.tmo_type !== 'REGULAR' && r.on_hand_cs > 0 && mtdSold <= 0) status = 'ZERO_MOVE';

      return { ...r, mtdSold, impliedRestock, sellThrough, turnover, status };
    });
  }, [rows, soldByBranchSku]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return enrichedRows.filter(r => {
      if (effectiveBranch !== 'all' && r.branch !== effectiveBranch) return false;
      if (tagFilter !== 'all' && r.tmo_type !== tagFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;

      if (healthFilter === 'oos' && r.status !== 'OOS') return false;
      if (healthFilter === 'low_doi' && r.status !== 'LOW_DOI') return false;
      if (healthFilter === 'overstock' && r.status !== 'OVERSTOCK') return false;
      if (healthFilter === 'zero_move' && !(r.on_hand_cs > 0 && r.mtdSold <= 0)) return false;
      if (healthFilter === 'variance' && (r.impliedRestock === null || Math.abs(r.impliedRestock) < 2)) return false;

      if (q) {
        return (
          r.product_code.toLowerCase().includes(q) ||
          r.product_description.toLowerCase().includes(q) ||
          r.parent_sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [enrichedRows, effectiveBranch, tagFilter, categoryFilter, healthFilter, search]);

  const totals = useMemo(() => {
    return filtered.reduce((acc, r) => {
      acc.ohCs += r.on_hand_cs;
      acc.alCs += r.alloc_cs;
      acc.totalVal += r.total_value;
      acc.ohVal += r.on_hand_value;
      acc.alVal += r.alloc_value;
      if (r.status === 'OOS') acc.oosCount++;
      return acc;
    }, { ohCs: 0, alCs: 0, totalVal: 0, ohVal: 0, alVal: 0, oosCount: 0 });
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (rows.length === 0) {
    return (
      <div className="glass-panel flex-center" style={{ height: '32vh', flexDirection: 'column', gap: '10px', color: 'var(--text-muted)', textAlign: 'center', padding: '24px' }}>
        <Boxes size={36} style={{ opacity: 0.4 }} />
        <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-main)' }}>No Stock Status Report (SSR) uploaded yet</p>
        <p style={{ margin: 0, fontSize: '13px', maxWidth: '460px' }}>
          Go to <strong>Data Management → Transactional Data → Stock Status Report (SSR)</strong> and upload your BOM, Daily, or EOM SSR Excel file.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header Status Strip */}
      <div className="glass-panel" style={{ padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', fontSize: '12px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-main)', fontWeight: 600 }}>
            <Calendar size={14} color="var(--accent-primary)" /> Latest SSR: {ssrDate || 'N/A'} {ssrLastTag && `(${ssrLastTag})`}
          </span>
          <span style={{ padding: '3px 9px', borderRadius: '12px', background: bomDate ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.06)', color: bomDate ? '#34d399' : 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {bomDate && <CheckCircle2 size={12} />} BOM: {bomDate || 'Not uploaded'}
          </span>
          <span style={{ padding: '3px 9px', borderRadius: '12px', background: eomDate ? 'rgba(59,130,246,0.18)' : 'rgba(255,255,255,0.06)', color: eomDate ? '#60a5fa' : 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {eomDate && <CheckCircle2 size={12} />} EOM: {eomDate || 'Pending'}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            Availability Days Tracked: <strong style={{ color: 'var(--text-main)' }}>{availTotalDays}</strong>
          </span>
          {lockedBranch && (
            <span style={{ padding: '3px 9px', borderRadius: '12px', background: 'rgba(245,158,11,0.18)', color: '#fbbf24', fontWeight: 600 }}>
              Branch Scope: {lockedBranch}
            </span>
          )}
        </div>

        {/* Mode Toggle */}
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            onClick={() => setMode('live')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '7px 14px', borderRadius: '18px', fontSize: '12px', cursor: 'pointer',
              border: '1px solid', borderColor: mode === 'live' ? 'var(--accent-primary)' : 'var(--border)',
              background: mode === 'live' ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
              color: mode === 'live' ? '#fff' : 'var(--text-muted)', fontWeight: mode === 'live' ? 600 : 400
            }}
          >
            <Boxes size={14} /> Live Stock Status
          </button>
          <button
            onClick={() => setMode('reconciliation')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '7px 14px', borderRadius: '18px', fontSize: '12px', cursor: 'pointer',
              border: '1px solid', borderColor: mode === 'reconciliation' ? 'var(--accent-primary)' : 'var(--border)',
              background: mode === 'reconciliation' ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
              color: mode === 'reconciliation' ? '#fff' : 'var(--text-muted)', fontWeight: mode === 'reconciliation' ? 600 : 400
            }}
          >
            <GitCompareArrows size={14} /> BOM → EOM Reconciliation
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
        <div className="glass-panel" style={{ padding: '14px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Filtered SKUs</div>
          <div style={{ fontSize: '20px', fontWeight: 700 }}>{filtered.length.toLocaleString()}</div>
        </div>
        <div className="glass-panel" style={{ padding: '14px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total On Hand (CS)</div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#3b82f6' }}>{totals.ohCs.toLocaleString()}</div>
        </div>
        <div className="glass-panel" style={{ padding: '14px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Allocated (CS)</div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#f59e0b' }}>{totals.alCs.toLocaleString()}</div>
        </div>
        {!hideValuation && (
          <div className="glass-panel" style={{ padding: '14px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Inventory Value</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: '#10b981' }}>{formatPeso(totals.totalVal)}</div>
          </div>
        )}
        <div className="glass-panel" style={{ padding: '14px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Out of Stock Lines</div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: totals.oosCount > 0 ? '#ef4444' : 'var(--accent-success)' }}>{totals.oosCount.toLocaleString()}</div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '320px' }}>
          <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search SKU code or description..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            style={{ width: '100%', height: '38px', minHeight: '38px', padding: '6px 12px 6px 34px', boxSizing: 'border-box', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '13px' }}
          />
        </div>

        {!lockedBranch && globalBranch === 'all' && (
          <select value={branchFilter} onChange={e => { setBranchFilter(e.target.value); setPage(1); }} style={{ width: 'auto', minWidth: '140px', height: '38px', minHeight: '38px', padding: '6px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '13px', flexShrink: 0 }}>
            <option value="all">All Branches</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        )}

        <select value={tagFilter} onChange={e => { setTagFilter(e.target.value); setPage(1); }} style={{ width: 'auto', minWidth: '150px', height: '38px', minHeight: '38px', padding: '6px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '13px', flexShrink: 0 }}>
          <option value="all">All Tags</option>
          <option value="PROMOPACK">Promo Packs</option>
          <option value="NPD">New Products (NPD)</option>
          <option value="TRADEDEALS">Trade Deals</option>
          <option value="PRICEOFF">Price Off</option>
          <option value="REGULAR">Regular SKUs</option>
        </select>

        <select value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }} style={{ width: 'auto', minWidth: '150px', height: '38px', minHeight: '38px', padding: '6px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '13px', flexShrink: 0 }}>
          <option value="all">All Categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select value={healthFilter} onChange={e => { setHealthFilter(e.target.value); setPage(1); }} style={{ width: 'auto', minWidth: '160px', height: '38px', minHeight: '38px', padding: '6px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '13px', flexShrink: 0 }}>
          <option value="all">All Stock Health</option>
          <option value="oos">Out of Stock (0 OH)</option>
          <option value="low_doi">Low Cover (&lt; 7d DOI)</option>
          <option value="overstock">Overstock (&gt; 45d DOI)</option>
          <option value="zero_move">Zero MTD Movement</option>
          <option value="variance">BOM Variance / Restock</option>
        </select>
      </div>

      {/* Data Table */}
      <div className="glass-panel" style={{ padding: '14px', overflowX: 'auto' }}>
        {mode === 'live' ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                <th style={{ padding: '9px 8px', textAlign: 'left' }}>Branch</th>
                <th style={{ padding: '9px 8px', textAlign: 'left' }}>SKU</th>
                <th style={{ padding: '9px 8px', textAlign: 'left' }}>Tag</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>On Hand (CS / SC / PC)</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Allocated (CS / SC / PC)</th>
                {!hideValuation && <th style={{ padding: '9px 8px', textAlign: 'right' }}>Total Value</th>}
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>ADS</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>DOI</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Avail %</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Health</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, idx) => (
                <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                  <td style={{ padding: '9px 8px', fontWeight: 600 }}>{r.branch}</td>
                  <td style={{ padding: '9px 8px', maxWidth: '300px' }}>
                    <div style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.product_description}>{r.product_description}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code} · {r.category}</div>
                  </td>
                  <td style={{ padding: '9px 8px' }}>
                    <span style={{
                      fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '8px',
                      background: r.tmo_type === 'PROMOPACK' ? 'rgba(251,146,60,0.2)' : r.tmo_type === 'NPD' ? 'rgba(16,185,129,0.2)' : r.tmo_type === 'TRADEDEALS' ? 'rgba(168,85,247,0.2)' : r.tmo_type === 'PRICEOFF' ? 'rgba(6,182,212,0.2)' : 'rgba(255,255,255,0.07)',
                      color: r.tmo_type === 'PROMOPACK' ? '#fb923c' : r.tmo_type === 'NPD' ? '#34d399' : r.tmo_type === 'TRADEDEALS' ? '#c084fc' : r.tmo_type === 'PRICEOFF' ? '#22d3ee' : 'var(--text-muted)'
                    }}>
                      {r.tmo_type === 'PRICEOFF' ? 'PRICE OFF' : r.tmo_type}
                    </span>
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: (r.on_hand_cs <= 0 && r.on_hand_scs <= 0 && r.on_hand_pc <= 0) ? '#ef4444' : '#3b82f6', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {r.on_hand_cs.toLocaleString()} cs
                    <span style={{ color: r.on_hand_scs > 0 ? '#60a5fa' : 'var(--text-muted)', fontWeight: r.on_hand_scs > 0 ? 600 : 400 }}> / {r.on_hand_scs.toLocaleString()} sc</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> / {r.on_hand_pc.toLocaleString()} pc</span>
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', color: (r.alloc_cs > 0 || r.alloc_scs > 0 || r.alloc_pc > 0) ? '#f59e0b' : 'var(--text-muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {r.alloc_cs.toLocaleString()} cs
                    <span style={{ opacity: r.alloc_scs > 0 ? 1 : 0.7 }}> / {r.alloc_scs.toLocaleString()} sc</span>
                    <span style={{ opacity: r.alloc_pc > 0 ? 1 : 0.7 }}> / {r.alloc_pc.toLocaleString()} pc</span>
                  </td>
                  {!hideValuation && (
                    <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 500 }}>
                      {formatPeso(r.total_value)}
                      {r.is_estimated_value && <span title="Estimated from Pricelist (Parent SKU)" style={{ marginLeft: '4px', fontSize: '10px', color: '#c084fc' }}>*</span>}
                    </td>
                  )}
                  <td style={{ padding: '9px 8px', textAlign: 'right', color: 'var(--text-muted)' }}>{r.branch_ads > 0 ? r.branch_ads.toFixed(2) : '-'}</td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: r.doi !== null && r.doi < 7 ? '#ef4444' : (r.doi !== null && r.doi > 45 ? '#f59e0b' : 'var(--text-main)') }}>
                    {r.doi !== null ? `${r.doi.toFixed(1)}d` : '-'}
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right' }}>{r.avail_pct !== null ? `${r.avail_pct.toFixed(0)}%` : '-'}</td>
                  <td style={{ padding: '9px 8px', textAlign: 'right' }}>
                    <span style={{
                      fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '8px',
                      background: r.status === 'OOS' ? 'rgba(239,68,68,0.2)' : r.status === 'LOW_DOI' ? 'rgba(245,158,11,0.2)' : r.status === 'OVERSTOCK' ? 'rgba(139,92,246,0.2)' : r.status === 'ZERO_MOVE' ? 'rgba(234,179,8,0.2)' : 'rgba(16,185,129,0.16)',
                      color: r.status === 'OOS' ? '#f87171' : r.status === 'LOW_DOI' ? '#fbbf24' : r.status === 'OVERSTOCK' ? '#c084fc' : r.status === 'ZERO_MOVE' ? '#facc15' : '#34d399'
                    }}>
                      {r.status === 'LOW_DOI' ? 'LOW COVER' : r.status === 'ZERO_MOVE' ? '0 SALES' : r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                <th style={{ padding: '9px 8px', textAlign: 'left' }}>Branch</th>
                <th style={{ padding: '9px 8px', textAlign: 'left' }}>SKU</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>BOM (CS)</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>MTD Sold (CS)</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Implied Restock / Var</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>{eomDate ? 'EOM (CS)' : 'Current (CS)'}</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Sell-Through</th>
                <th style={{ padding: '9px 8px', textAlign: 'right' }}>Turnover</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, idx) => (
                <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                  <td style={{ padding: '9px 8px', fontWeight: 600 }}>{r.branch}</td>
                  <td style={{ padding: '9px 8px', maxWidth: '300px' }}>
                    <div style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.product_description}>{r.product_description}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code} · {r.tmo_type}</div>
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right' }}>{r.bom_total_cs !== null ? r.bom_total_cs.toFixed(1) : '-'}</td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', color: '#3b82f6', fontWeight: 600 }}>{r.mtdSold.toFixed(1)}</td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: r.impliedRestock === null ? 'var(--text-muted)' : (r.impliedRestock > 1 ? '#10b981' : (r.impliedRestock < -1 ? '#ef4444' : 'var(--text-muted)')) }}>
                    {r.impliedRestock === null ? '-' : `${r.impliedRestock > 0 ? '+' : ''}${r.impliedRestock.toFixed(1)}`}
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>
                    {(r.eom_total_cs !== null ? r.eom_total_cs : r.total_cs).toFixed(1)}
                  </td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', color: '#10b981', fontWeight: 600 }}>{r.sellThrough.toFixed(1)}%</td>
                  <td style={{ padding: '9px 8px', textAlign: 'right', color: 'var(--text-muted)' }}>{r.turnover > 0 ? `${r.turnover.toFixed(2)}x` : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border)', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} style={{ padding: '5px 12px', fontSize: '12px' }}>Prev</button>
              <span style={{ alignSelf: 'center' }}>Page {safePage} / {totalPages}</span>
              <button className="btn" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} style={{ padding: '5px 12px', fontSize: '12px' }}>Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

