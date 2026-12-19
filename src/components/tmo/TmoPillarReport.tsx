import React, { useState, useMemo } from 'react';
import { Search, Package, Building2, Users, UserCheck } from 'lucide-react';
import type { PillarAnalytics, TmoItem, TmoRollupRow, TmoSalesmanEntry } from '../../hooks/useTmoData';
import type { TmoPillarType } from '../../utils/tmoParsers';
import { Modal } from '../ui/Modal';

interface SsrProductSummary {
  onHandCs: number;
  onHandPc: number;
  allocCs: number;
  allocPc: number;
  totalCs: number;
  totalValue: number;
  bomTotalCs: number;
  hasBom: boolean;
  eomTotalCs: number;
  hasEom: boolean;
  availPct: number | null;
  minDaysToGo: number | null;
}

interface TmoPillarReportProps {
  pillar: TmoPillarType;
  title: string;
  valueLabel: string;
  accentColor: string;
  analytics: PillarAnalytics;
  cmlUniverse: number;
  ssrByProduct: Record<string, SsrProductSummary>;
  cobDate: string;
  hideValuation: boolean;
  showHierarchyViews: boolean;
}

const formatPeso = (val: number) =>
  `₱${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type ViewMode = 'items' | 'branch' | 'team' | 'salesman';

export const TmoPillarReport: React.FC<TmoPillarReportProps> = ({
  pillar,
  title,
  valueLabel,
  accentColor,
  analytics,
  cmlUniverse,
  ssrByProduct,
  cobDate,
  hideValuation,
  showHierarchyViews
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('items');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showZeroSalesWithStock, setShowZeroSalesWithStock] = useState(true);
  const [sortBy, setSortBy] = useState<{ key: 'label' | 'uba' | 'volume' | 'stt' | 'gsr' | 'bsr'; dir: 'asc' | 'desc' }>({ key: 'stt', dir: 'desc' });

  // Item modal drilldown
  const [selectedItem, setSelectedItem] = useState<TmoItem | null>(null);
  const [selectedModalSalesman, setSelectedModalSalesman] = useState<TmoSalesmanEntry | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [customerModalSearch, setCustomerModalSearch] = useState('');

  // Salesman rollup modal drilldown
  const [selectedSalesmanRollup, setSelectedSalesmanRollup] = useState<TmoRollupRow | null>(null);

  const dayOfMonth = useMemo(() => {
    const d = parseInt((cobDate || '').split('-')[2] || '15', 10);
    return Math.max(1, Math.min(31, isNaN(d) ? 15 : d));
  }, [cobDate]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    analytics.items.forEach(i => { if (i.category) set.add(i.category); });
    return Array.from(set).sort();
  }, [analytics.items]);

  // Aggregate SSR remaining for items in this pillar
  const pillarSsrTotals = useMemo(() => {
    let onHandCs = 0, allocCs = 0, totalVal = 0, bomCs = 0, hasBom = false;
    analytics.items.forEach(it => {
      const s = ssrByProduct[it.product_code];
      if (!s) return;
      onHandCs += s.onHandCs;
      allocCs += s.allocCs;
      totalVal += s.totalValue;
      if (s.hasBom) { bomCs += s.bomTotalCs; hasBom = true; }
    });
    const denom = hasBom && bomCs > 0 ? bomCs : (analytics.totals.volume + onHandCs + allocCs);
    const sellThrough = denom > 0 ? Math.min(100, (analytics.totals.volume / denom) * 100) : 0;
    return { onHandCs, allocCs, totalVal, sellThrough };
  }, [analytics.items, analytics.totals.volume, ssrByProduct]);

  const filteredItems = useMemo(() => {
    const q = search.toLowerCase();
    return analytics.items.filter(it => {
      const ssr = ssrByProduct[it.product_code];
      const hasSales = it.stt !== 0 || it.volume !== 0 || it.uba > 0 || it.gsr !== 0 || it.bsr !== 0;
      const hasStock = ssr && (ssr.onHandCs > 0 || ssr.allocCs > 0);
      if (!hasSales && !(showZeroSalesWithStock && hasStock)) return false;

      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;
      if (q) {
        return (
          it.product_code.toLowerCase().includes(q) ||
          it.product_description.toLowerCase().includes(q) ||
          (it.parent_sku || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [analytics.items, ssrByProduct, showZeroSalesWithStock, categoryFilter, search]);

  const activeRollupRows = useMemo(() => {
    const source = viewMode === 'branch'
      ? analytics.byBranch
      : viewMode === 'team'
        ? analytics.byTeam
        : analytics.bySalesman;

    const q = search.toLowerCase();
    const filtered = q
      ? source.filter(r =>
          r.label.toLowerCase().includes(q) ||
          (r.subLabel || '').toLowerCase().includes(q) ||
          (r.team || '').toLowerCase().includes(q) ||
          (r.branch || '').toLowerCase().includes(q)
        )
      : source;

    const dir = sortBy.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy.key === 'label') return a.label.localeCompare(b.label) * dir;
      return ((a[sortBy.key] || 0) - (b[sortBy.key] || 0)) * dir;
    });
  }, [viewMode, analytics.byBranch, analytics.byTeam, analytics.bySalesman, search, sortBy]);

  const toggleSort = (key: typeof sortBy.key) => {
    setSortBy(prev => ({
      key,
      dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc'
    }));
  };

  const sortIndicator = (key: string) => {
    if (sortBy.key !== key) return <span style={{ opacity: 0.3, marginLeft: '4px' }}>↕</span>;
    return <span style={{ marginLeft: '4px' }}>{sortBy.dir === 'desc' ? '↓' : '↑'}</span>;
  };

  const isTradeDeals = pillar === 'TRADEDEALS';
  const penPct = cmlUniverse > 0 ? ((analytics.totals.uba / cmlUniverse) * 100).toFixed(1) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Pillar Summary Strip */}
      <div className="glass-panel" style={{ padding: '18px', borderTop: `3px solid ${accentColor}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: '16px', color: 'var(--text-main)' }}>{title}</h3>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {analytics.totals.activeItems} selling SKUs / {analytics.totals.totalItems} tagged
            {penPct && ` · ${penPct}% CML Penetration`}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '12px' }}>
          <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{valueLabel}</div>
            <div style={{ fontSize: '17px', fontWeight: 700, color: accentColor, marginTop: '2px' }}>{formatPeso(analytics.totals.stt)}</div>
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Volume (CS)</div>
            <div style={{ fontSize: '17px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>{analytics.totals.volume.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>UBA (Deduped)</div>
            <div style={{ fontSize: '17px', fontWeight: 700, color: 'var(--accent-success)', marginTop: '2px' }}>{analytics.totals.uba.toLocaleString()}</div>
          </div>
          {!isTradeDeals && (
            <>
              <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>GSR</div>
                <div style={{ fontSize: '17px', fontWeight: 700, color: '#f59e0b', marginTop: '2px' }}>{formatPeso(analytics.totals.gsr)}</div>
              </div>
              <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>BSR</div>
                <div style={{ fontSize: '17px', fontWeight: 700, color: '#ef4444', marginTop: '2px' }}>{formatPeso(analytics.totals.bsr)}</div>
              </div>
            </>
          )}
          <div style={{ padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SSR Remaining (OH / Alloc)</div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#3b82f6', marginTop: '2px' }}>
              {pillarSsrTotals.onHandCs.toLocaleString()} / {pillarSsrTotals.allocCs.toLocaleString()} cs
            </div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Sell-Through: <strong style={{ color: '#10b981' }}>{pillarSsrTotals.sellThrough.toFixed(1)}%</strong>
              {!hideValuation && pillarSsrTotals.totalVal > 0 && ` · ${formatPeso(pillarSsrTotals.totalVal)}`}
            </div>
          </div>
        </div>
      </div>

      {/* View Switcher + Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { id: 'items' as ViewMode, label: 'By Item (SKU)', icon: <Package size={14} />, show: true },
            { id: 'branch' as ViewMode, label: 'By Branch', icon: <Building2 size={14} />, show: showHierarchyViews },
            { id: 'team' as ViewMode, label: 'By Team', icon: <Users size={14} />, show: showHierarchyViews },
            { id: 'salesman' as ViewMode, label: 'By Salesman', icon: <UserCheck size={14} />, show: showHierarchyViews }
          ].filter(v => v.show).map(v => (
            <button
              key={v.id}
              onClick={() => { setViewMode(v.id); setSearch(''); }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                border: '1px solid',
                borderColor: viewMode === v.id ? accentColor : 'var(--border)',
                background: viewMode === v.id ? accentColor : 'rgba(0,0,0,0.2)',
                color: viewMode === v.id ? '#fff' : 'var(--text-muted)',
                fontWeight: viewMode === v.id ? 600 : 400
              }}
            >
              {v.icon} {v.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end', minWidth: '220px' }}>
          <div style={{ position: 'relative', minWidth: '200px', flex: '0 1 260px' }}>
            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder={viewMode === 'items' ? 'Search code, description, parent SKU...' : `Search ${viewMode}...`}
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                width: '100%', height: '36px', minHeight: '36px', padding: '6px 12px 6px 34px', boxSizing: 'border-box',
                background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)',
                borderRadius: '8px', color: 'white', fontSize: '13px'
              }}
            />
          </div>

          {viewMode === 'items' && categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              style={{
                width: 'auto', minWidth: '150px', maxWidth: '200px', height: '36px', minHeight: '36px',
                padding: '6px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)',
                borderRadius: '8px', color: 'white', fontSize: '13px', flexShrink: 0
              }}
            >
              <option value="all">All Categories</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}

          {viewMode === 'items' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <input
                type="checkbox"
                checked={showZeroSalesWithStock}
                onChange={e => setShowZeroSalesWithStock(e.target.checked)}
                style={{ width: '16px', height: '16px', minHeight: '16px', padding: 0, margin: 0, cursor: 'pointer', flexShrink: 0, accentColor }}
              />
              <span>Include 0-sales w/ stock</span>
            </label>
          )}
        </div>
      </div>

      {/* VIEW 1: BY ITEM (SKU) CARDS */}
      {viewMode === 'items' ? (
        filteredItems.length === 0 ? (
          <div className="glass-panel flex-center" style={{ height: '24vh', flexDirection: 'column', gap: '8px', color: 'var(--text-muted)' }}>
            <p style={{ margin: 0 }}>No {title.toLowerCase()} items found{search ? ` for "${search}"` : ''}.</p>
            <p style={{ margin: 0, fontSize: '12px' }}>Ensure items are tagged in NPD & Promo Pack Items and Net Invoiced / SSR is uploaded.</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '14px' }}>
            {filteredItems.map(item => {
              const ssr = ssrByProduct[item.product_code];
              const ohCs = ssr?.onHandCs || 0;
              const alCs = ssr?.allocCs || 0;
              const denom = ssr?.hasBom && ssr.bomTotalCs > 0 ? ssr.bomTotalCs : (item.volume + ohCs + alCs);
              const sellThrough = denom > 0 ? Math.min(100, Math.max(0, (item.volume / denom) * 100)) : 0;
              const dailyRunRate = item.volume / dayOfMonth;
              const estDaysLeft = dailyRunRate > 0 && ohCs > 0 ? ohCs / dailyRunRate : null;

              return (
                <div
                  key={item.product_code}
                  className="glass-panel interactive"
                  onClick={() => {
                    const topSm = [...item.salesmen].sort((a, b) => b.stt - a.stt || b.volume - a.volume)[0] || null;
                    setSelectedItem(item);
                    setSelectedModalSalesman(topSm);
                    setModalSearch('');
                    setCustomerModalSearch('');
                  }}
                  style={{ padding: '18px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '10px', position: 'relative' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {item.product_code}
                        {item.parent_sku && <span style={{ marginLeft: '6px', color: '#c084fc' }}>→ Parent: {item.parent_sku}</span>}
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 600, marginTop: '3px', lineHeight: 1.35 }}>
                        {item.product_description}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {item.category}
                      </div>
                    </div>
                    {ssr && (
                      <div className="bi-tip-wrap" onClick={e => e.stopPropagation()}>
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '8px',
                            cursor: 'help',
                            background: ohCs <= 0 ? 'rgba(239,68,68,0.2)' : (estDaysLeft !== null && estDaysLeft < 7 ? 'rgba(245,158,11,0.2)' : 'rgba(16,185,129,0.2)'),
                            color: ohCs <= 0 ? '#f87171' : (estDaysLeft !== null && estDaysLeft < 7 ? '#fbbf24' : '#34d399')
                          }}
                        >
                          {ohCs <= 0 ? 'OOS' : estDaysLeft !== null && estDaysLeft < 7 ? `~${Math.ceil(estDaysLeft)}d left` : `OH: ${ohCs} cs`}
                        </span>
                        <div className="bi-tip-box tabular-nums">
                          {ohCs <= 0 ? (
                            <>
                              <div style={{ fontWeight: 700, color: '#f87171', marginBottom: '2px' }}>Out of Stock (OOS)</div>
                              <div style={{ color: '#cbd5e1' }}>0 cs On-Hand in latest SSR{alCs > 0 ? ` (${alCs} cs allocated)` : ''}.</div>
                            </>
                          ) : estDaysLeft !== null && estDaysLeft < 7 ? (
                            <>
                              <div style={{ fontWeight: 700, color: '#fbbf24', marginBottom: '2px' }}>Low Stock Cover (~{estDaysLeft.toFixed(1)} days left)</div>
                              <div style={{ color: '#cbd5e1' }}>
                                On-Hand: <strong style={{ color: '#f8fafc' }}>{ohCs.toLocaleString()} cs</strong> ÷ Run-Rate <strong style={{ color: '#f8fafc' }}>{dailyRunRate.toFixed(1)} cs/day</strong>
                              </div>
                            </>
                          ) : (
                            <>
                              <div style={{ fontWeight: 700, color: '#34d399', marginBottom: '2px' }}>Healthy Stock On-Hand</div>
                              <div style={{ color: '#cbd5e1' }}>
                                On-Hand: <strong style={{ color: '#f8fafc' }}>{ohCs.toLocaleString()} cs</strong>
                                {estDaysLeft !== null ? ` (~${Math.round(estDaysLeft)}d cover at ${dailyRunRate.toFixed(1)} cs/day)` : ''}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sales KPIs */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{valueLabel}</div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: accentColor }}>{formatPeso(item.stt)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Volume</div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>{item.volume.toFixed(1)} cs</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>UBA</div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--accent-success)' }}>{item.uba.toLocaleString()}</div>
                    </div>
                  </div>

                  {!isTradeDeals && (item.gsr > 0 || item.bsr > 0) && (
                    <div style={{ display: 'flex', gap: '12px', fontSize: '11px', color: 'var(--text-muted)' }}>
                      <span>GSR: <strong style={{ color: '#f59e0b' }}>{formatPeso(item.gsr)}</strong></span>
                      <span>BSR: <strong style={{ color: '#ef4444' }}>{formatPeso(item.bsr)}</strong></span>
                    </div>
                  )}

                  {/* SSR Sell-Through Bar */}
                  {ssr && (
                    <div style={{ marginTop: '2px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        <span>Sell-Through: <strong style={{ color: 'var(--text-main)' }}>{sellThrough.toFixed(0)}%</strong></span>
                        <span>
                          Alloc: {alCs} cs
                          {ssr.availPct !== null && ` · Avail: ${ssr.availPct.toFixed(0)}%`}
                        </span>
                      </div>
                      <div style={{ width: '100%', height: '5px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${sellThrough}%`, height: '100%', background: accentColor, borderRadius: '3px' }} />
                      </div>
                    </div>
                  )}

                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 'auto' }}>
                    {item.salesmen.length} {item.salesmen.length === 1 ? 'salesman' : 'salesmen'} · Click for breakdown
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* VIEWS 2, 3, 4: BY BRANCH / BY TEAM / BY SALESMAN TABLE */
        <div className="glass-panel" style={{ padding: '16px', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                <th onClick={() => toggleSort('label')} style={{ padding: '10px 12px', textAlign: 'left', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {viewMode === 'branch' ? 'Branch' : viewMode === 'team' ? 'Team' : 'Salesman'}{sortIndicator('label')}
                </th>
                {viewMode === 'team' && <th style={{ padding: '10px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>Branch</th>}
                {viewMode === 'salesman' && <th style={{ padding: '10px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>Team / Branch</th>}
                <th onClick={() => toggleSort('uba')} style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  UBA (Dedup){sortIndicator('uba')}
                </th>
                <th onClick={() => toggleSort('volume')} style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  Volume (CS){sortIndicator('volume')}
                </th>
                <th onClick={() => toggleSort('stt')} style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {valueLabel}{sortIndicator('stt')}
                </th>
                {!isTradeDeals && (
                  <>
                    <th onClick={() => toggleSort('gsr')} style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      GSR{sortIndicator('gsr')}
                    </th>
                    <th onClick={() => toggleSort('bsr')} style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      BSR{sortIndicator('bsr')}
                    </th>
                  </>
                )}
                <th style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>% Share</th>
              </tr>
            </thead>
            <tbody>
              {activeRollupRows.map((row, idx) => {
                const share = analytics.totals.stt > 0 ? (row.stt / analytics.totals.stt) * 100 : 0;
                const clickable = viewMode === 'salesman';
                return (
                  <tr
                    key={row.key}
                    onClick={() => clickable && setSelectedSalesmanRollup(row)}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                      background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)',
                      cursor: clickable ? 'pointer' : 'default'
                    }}
                  >
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{row.label}</div>
                      {row.subLabel && <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{row.subLabel}</div>}
                    </td>
                    {viewMode === 'team' && <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>{row.branch || '-'}</td>}
                    {viewMode === 'salesman' && (
                      <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>
                        {row.team || '-'} <span style={{ opacity: 0.6 }}>({row.branch || '-'})</span>
                      </td>
                    )}
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: 'var(--accent-success)' }}>{row.uba.toLocaleString()}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{row.volume.toFixed(2)}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: accentColor }}>{formatPeso(row.stt)}</td>
                    {!isTradeDeals && (
                      <>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: row.gsr > 0 ? '#f59e0b' : 'var(--text-muted)' }}>{formatPeso(row.gsr)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: row.bsr > 0 ? '#ef4444' : 'var(--text-muted)' }}>{formatPeso(row.bsr)}</td>
                      </>
                    )}
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: 'var(--text-muted)' }}>{share.toFixed(1)}%</td>
                  </tr>
                );
              })}
              {activeRollupRows.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ITEM DRILL-DOWN MODAL (2-Column: Salesmen | Customers) */}
      <Modal
        isOpen={!!selectedItem}
        onClose={() => { setSelectedItem(null); setSelectedModalSalesman(null); }}
        title={selectedItem?.product_description || ''}
        maxWidth="1140px"
      >
        {selectedItem && (() => {
          const itemSsr = ssrByProduct[selectedItem.product_code];
          const sortedSalesmen = [...selectedItem.salesmen]
            .filter(s => !modalSearch || s.name.toLowerCase().includes(modalSearch.toLowerCase()) || s.code.toLowerCase().includes(modalSearch.toLowerCase()) || s.team.toLowerCase().includes(modalSearch.toLowerCase()))
            .sort((a, b) => b.stt - a.stt || b.volume - a.volume);
          const activeSm = selectedModalSalesman || sortedSalesmen[0] || null;
          const filteredCustomers = activeSm
            ? [...activeSm.customers]
                .filter(c => !customerModalSearch || c.name.toLowerCase().includes(customerModalSearch.toLowerCase()) || c.code.toLowerCase().includes(customerModalSearch.toLowerCase()) || (c.channel || '').toLowerCase().includes(customerModalSearch.toLowerCase()))
                .sort((a, b) => b.stt - a.stt || b.volume - a.volume)
            : [];

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Top KPI Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderLeft: `3px solid ${accentColor}`, borderRadius: '10px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{valueLabel}</div>
                  <div style={{ fontSize: '19px', fontWeight: 700, color: accentColor, marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{formatPeso(selectedItem.stt)}</div>
                </div>
                <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total Volume</div>
                  <div style={{ fontSize: '19px', fontWeight: 700, color: 'var(--text-main)', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{selectedItem.volume.toFixed(2)} cs</div>
                </div>
                <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Unique Accounts</div>
                  <div style={{ fontSize: '19px', fontWeight: 700, color: 'var(--accent-success)', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{selectedItem.uba.toLocaleString()} UBA</div>
                </div>
                {!isTradeDeals && (
                  <>
                    <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>GSR</div>
                      <div style={{ fontSize: '19px', fontWeight: 700, color: '#f59e0b', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{formatPeso(selectedItem.gsr)}</div>
                    </div>
                    <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>BSR</div>
                      <div style={{ fontSize: '19px', fontWeight: 700, color: '#ef4444', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{formatPeso(selectedItem.bsr)}</div>
                    </div>
                  </>
                )}
                {itemSsr && (
                  <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>SSR (OH / Alloc)</div>
                    <div style={{ fontSize: '19px', fontWeight: 700, color: '#3b82f6', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{itemSsr.onHandCs.toLocaleString()} / {itemSsr.allocCs.toLocaleString()} cs</div>
                  </div>
                )}
              </div>

              {/* 2-Column Fixed-Height Split Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px', alignItems: 'stretch' }}>
                {/* LEFT COLUMN: SALESMEN */}
                <div style={{
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '16px',
                  height: '460px',
                  display: 'flex',
                  flexDirection: 'column',
                  minWidth: 0
                }}>
                  <div style={{ minHeight: '40px', marginBottom: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                        Salesmen
                      </span>
                      <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: 'rgba(255,255,255,0.07)', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {sortedSalesmen.length} active
                      </span>
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Select a salesman to inspect their buying accounts
                    </div>
                  </div>

                  <div style={{ position: 'relative', marginBottom: '12px', flexShrink: 0 }}>
                    <Search size={14} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      placeholder="Search salesman or team..."
                      value={modalSearch}
                      onChange={e => setModalSearch(e.target.value)}
                      style={{ width: '100%', height: '36px', minHeight: '36px', padding: '6px 12px 6px 32px', boxSizing: 'border-box', background: 'rgba(0,0,0,0.28)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '12.5px' }}
                    />
                  </div>

                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                      <thead>
                        <tr style={{ position: 'sticky', top: 0, zIndex: 2, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                          <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>Salesman</th>
                          <th style={{ padding: '9px 8px', textAlign: 'left', fontWeight: 600 }}>Team</th>
                          <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Vol</th>
                          <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Value</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>UBA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedSalesmen.map((s, idx) => {
                          const isSelected = activeSm?.code === s.code;
                          return (
                            <tr
                              key={s.code}
                              onClick={() => { setSelectedModalSalesman(s); setCustomerModalSearch(''); }}
                              style={{
                                borderBottom: '1px solid rgba(255,255,255,0.04)',
                                cursor: 'pointer',
                                background: isSelected
                                  ? 'linear-gradient(90deg, rgba(168,85,247,0.18), rgba(59,130,246,0.12))'
                                  : idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)',
                                boxShadow: isSelected ? `inset 3px 0 0 ${accentColor}` : 'none',
                                transition: 'background 0.15s ease'
                              }}
                            >
                              <td style={{ padding: '9px 10px' }}>
                                <div style={{ fontWeight: isSelected ? 600 : 500, color: isSelected ? '#fff' : 'var(--text-main)' }}>{s.name}</div>
                                <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{s.code}</div>
                              </td>
                              <td style={{ padding: '9px 8px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontSize: '12px' }}>
                                <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }}>
                                  {s.team} · {s.branch}
                                </span>
                              </td>
                              <td style={{ padding: '9px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.volume.toFixed(2)}</td>
                              <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: accentColor, fontVariantNumeric: 'tabular-nums' }}>{formatPeso(s.stt)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--accent-success)', fontVariantNumeric: 'tabular-nums' }}>{s.uba}</td>
                            </tr>
                          );
                        })}
                        {sortedSalesmen.length === 0 && (
                          <tr><td colSpan={5} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>No salesmen found.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* RIGHT COLUMN: CUSTOMERS FOR SELECTED SALESMAN */}
                <div style={{
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '16px',
                  height: '460px',
                  display: 'flex',
                  flexDirection: 'column',
                  minWidth: 0
                }}>
                  <div style={{ minHeight: '40px', marginBottom: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {activeSm ? activeSm.name : 'Buying Customers'}
                      </span>
                      <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: 'rgba(16,185,129,0.16)', color: '#34d399', fontWeight: 600, flexShrink: 0 }}>
                        {filteredCustomers.length} {filteredCustomers.length === 1 ? 'account' : 'accounts'}
                      </span>
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {activeSm
                        ? <>{activeSm.code} · {activeSm.team} ({activeSm.branch}) · <strong style={{ color: accentColor }}>{formatPeso(activeSm.stt)}</strong> · {activeSm.volume.toFixed(2)} cs</>
                        : 'Select a salesman on the left'}
                    </div>
                  </div>

                  <div style={{ position: 'relative', marginBottom: '12px', flexShrink: 0 }}>
                    <Search size={14} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      placeholder="Search customer or channel..."
                      value={customerModalSearch}
                      onChange={e => setCustomerModalSearch(e.target.value)}
                      style={{ width: '100%', height: '36px', minHeight: '36px', padding: '6px 12px 6px 32px', boxSizing: 'border-box', background: 'rgba(0,0,0,0.28)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '12.5px' }}
                    />
                  </div>

                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                      <thead>
                        <tr style={{ position: 'sticky', top: 0, zIndex: 2, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                          <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>Customer</th>
                          <th style={{ padding: '9px 8px', textAlign: 'left', fontWeight: 600 }}>Channel</th>
                          <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Vol</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCustomers.map((c, idx) => (
                          <tr key={c.code} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                            <td style={{ padding: '9px 10px' }}>
                              <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{c.name}</div>
                              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{c.code}</div>
                            </td>
                            <td style={{ padding: '9px 8px' }}>
                              <span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)', display: 'inline-block' }}>
                                {c.channel || '-'}
                              </span>
                            </td>
                            <td style={{ padding: '9px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{c.volume.toFixed(2)}</td>
                            <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: accentColor, fontVariantNumeric: 'tabular-nums' }}>{formatPeso(c.stt)}</td>
                          </tr>
                        ))}
                        {filteredCustomers.length === 0 && (
                          <tr><td colSpan={4} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>No customers found.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* SALESMAN ROLLUP MODAL (2-Column: Items | Customers) */}
      <Modal
        isOpen={!!selectedSalesmanRollup}
        onClose={() => setSelectedSalesmanRollup(null)}
        title={selectedSalesmanRollup ? `${selectedSalesmanRollup.label} (${selectedSalesmanRollup.key})` : ''}
        maxWidth="1140px"
      >
        {selectedSalesmanRollup && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
              <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderLeft: `3px solid ${accentColor}`, borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{valueLabel}</div>
                <div style={{ fontSize: '19px', fontWeight: 700, color: accentColor, marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{formatPeso(selectedSalesmanRollup.stt)}</div>
              </div>
              <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total Volume</div>
                <div style={{ fontSize: '19px', fontWeight: 700, marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{selectedSalesmanRollup.volume.toFixed(2)} cs</div>
              </div>
              <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>UBA (Deduped)</div>
                <div style={{ fontSize: '19px', fontWeight: 700, color: 'var(--accent-success)', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>{selectedSalesmanRollup.uba.toLocaleString()}</div>
              </div>
              {selectedSalesmanRollup.team && (
                <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Team / Branch</div>
                  <div style={{ fontSize: '19px', fontWeight: 700, marginTop: '3px' }}>{selectedSalesmanRollup.team} ({selectedSalesmanRollup.branch || '-'})</div>
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px', alignItems: 'stretch' }}>
              {/* LEFT COLUMN: ITEMS */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '12px',
                padding: '16px', height: '440px', display: 'flex', flexDirection: 'column', minWidth: 0
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexShrink: 0 }}>
                  <span style={{ fontSize: '13.5px', fontWeight: 600 }}>Items Sold</span>
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: 'rgba(255,255,255,0.07)', color: 'var(--text-muted)', fontWeight: 600 }}>
                    {selectedSalesmanRollup.items?.length || 0} SKUs
                  </span>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ position: 'sticky', top: 0, zIndex: 2, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                        <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>SKU</th>
                        <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Vol</th>
                        <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Value</th>
                        <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>UBA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedSalesmanRollup.items || []).map((it, idx) => (
                        <tr key={it.product_code} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                          <td style={{ padding: '9px 10px' }}>
                            <div style={{ fontWeight: 500 }}>{it.product_description}</div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{it.product_code}</div>
                          </td>
                          <td style={{ padding: '9px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{it.volume.toFixed(2)}</td>
                          <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: accentColor, fontVariantNumeric: 'tabular-nums' }}>{formatPeso(it.stt)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--accent-success)', fontVariantNumeric: 'tabular-nums' }}>{it.uba}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* RIGHT COLUMN: CUSTOMERS */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '12px',
                padding: '16px', height: '440px', display: 'flex', flexDirection: 'column', minWidth: 0
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexShrink: 0 }}>
                  <span style={{ fontSize: '13.5px', fontWeight: 600 }}>Buying Customers</span>
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: 'rgba(16,185,129,0.16)', color: '#34d399', fontWeight: 600 }}>
                    {selectedSalesmanRollup.customers?.length || 0} accounts
                  </span>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ position: 'sticky', top: 0, zIndex: 2, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                        <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>Customer</th>
                        <th style={{ padding: '9px 8px', textAlign: 'left', fontWeight: 600 }}>Channel</th>
                        <th style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>Vol</th>
                        <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedSalesmanRollup.customers || []).map((c, idx) => (
                        <tr key={c.code} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                          <td style={{ padding: '9px 10px' }}>
                            <div style={{ fontWeight: 500 }}>{c.name}</div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{c.code}</div>
                          </td>
                          <td style={{ padding: '9px 8px' }}>
                            <span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)', display: 'inline-block' }}>
                              {c.channel || '-'}
                            </span>
                          </td>
                          <td style={{ padding: '9px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{c.volume.toFixed(2)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: accentColor, fontVariantNumeric: 'tabular-nums' }}>{formatPeso(c.stt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

