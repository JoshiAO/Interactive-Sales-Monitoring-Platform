import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Package, Users, Search, Download, Target, CheckCircle2, AlertCircle, UserCheck
} from 'lucide-react';
import { getPaceStatus, type SellingDaysPacing } from '../../utils/dateUtils';
import { exportVd30NonBuyingToExcel } from '../../utils/excelExport';
import { formatPeso } from './biFormatters';

interface Vd30ItemDetailModalProps {
  item: any | null;
  products: Array<{ product_code: string; product_description: string; customers: number; volume: number }>;
  eligibleCustomers: any[];
  scopedSalesmen: any[];
  pacing: SellingDaysPacing;
  isManagement: boolean;
  onSelectSalesman?: (salesman: any) => void;
  onClose: () => void;
}

export const Vd30ItemDetailModal: React.FC<Vd30ItemDetailModalProps> = ({
  item,
  products,
  eligibleCustomers,
  scopedSalesmen,
  pacing,
  isManagement,
  onSelectSalesman,
  onClose
}) => {
  const [leftTab, setLeftTab] = useState<'products' | 'salesmen'>('products');
  const [salesmenSort, setSalesmenSort] = useState<'gap' | 'pct-asc' | 'pct-desc'>('gap');
  const [custSearch, setCustSearch] = useState('');
  const [custFilter, setCustFilter] = useState<'all' | 'buying' | 'non-buying'>('all');
  const [custSort, setCustSort] = useState<'net-desc' | 'name-asc'>('net-desc');

  useEffect(() => {
    if (!item) return;
    setLeftTab('products');
    setCustSearch('');
    setCustFilter('all');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  const timeGonePct = pacing.timeGonePct;

  const { buyingCount, nonBuyingCustomers } = useMemo(() => {
    let buying = 0;
    const nonBuying: any[] = [];
    eligibleCustomers.forEach(c => {
      if (c.isVdBought) buying++;
      else nonBuying.push(c);
    });
    return { buyingCount: buying, nonBuyingCustomers: nonBuying };
  }, [eligibleCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return eligibleCustomers
      .filter(c => {
        if (q && !(c.name || '').toLowerCase().includes(q) && !(c.id || '').toLowerCase().includes(q) && !(c.barangay || '').toLowerCase().includes(q) && !(c.city || '').toLowerCase().includes(q)) {
          return false;
        }
        if (custFilter === 'buying') return c.isVdBought;
        if (custFilter === 'non-buying') return !c.isVdBought;
        return true;
      })
      .sort((a, b) => {
        if (custSort === 'net-desc') {
          if (b.vdNetValue !== a.vdNetValue) return b.vdNetValue - a.vdNetValue;
          return (a.name || '').localeCompare(b.name || '');
        }
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [eligibleCustomers, custSearch, custFilter, custSort]);

  // Salesmen breakdown for THIS specific VD30 item
  const itemSalesmenRows = useMemo(() => {
    if (!item) return [];
    const baseCode = (item.name || item.code || '').split('_')[0];
    const fullCode = item.code || '';
    const rows = scopedSalesmen
      .map(s => {
        const tMap = s.vd30TargetMap || {};
        const aMap = s.vd30ActualMap || {};
        const targetKey = Object.keys(tMap).find(k => k === fullCode || k.split('_')[0] === baseCode);
        const target = targetKey ? (tMap[targetKey] || 0) : 0;
        const actual = aMap[baseCode] ?? (targetKey ? aMap[targetKey] : 0) ?? 0;
        const pct = target > 0 ? (actual / target) * 100 : 0;
        const gap = Math.max(target - actual, 0);
        return { salesman: s, target, actual, pct, gap };
      })
      .filter(r => r.target > 0);

    return rows.sort((a, b) => {
      if (salesmenSort === 'gap') return b.gap - a.gap;
      if (salesmenSort === 'pct-asc') return a.pct - b.pct;
      return b.pct - a.pct;
    });
  }, [item, scopedSalesmen, salesmenSort]);

  const sortedProducts = useMemo(() => {
    const totalVol = products.reduce((sum, p) => sum + (p.volume || 0), 0);
    return [...products]
      .sort((a, b) => (b.customers - a.customers) || (b.volume - a.volume))
      .map(p => ({ ...p, volShare: totalVol > 0 ? ((p.volume || 0) / totalVol) * 100 : 0 }));
  }, [products]);

  if (!item) return null;

  const displayActual = eligibleCustomers.length > 0 ? buyingCount : (item.actual || 0);
  const target = item.target || 0;
  const gap = Math.max(target - displayActual, 0);
  const pct = target > 0 ? (displayActual / target) * 100 : 0;
  const pace = getPaceStatus(pct, timeGonePct);

  const fNumMatch = (item.name || item.code || '').match(/F0*(\d+)/i);
  const fNum = fNumMatch ? parseInt(fNumMatch[1], 10) : 1;
  const isLargeOnly = fNum >= 20;

  // Radial gauge math
  const gaugeSize = 74;
  const stroke = 6.5;
  const radius = (gaugeSize - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(pct, 100) / 100) * circumference;

  return createPortal(
    <div
      className="animate-fade-in-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px'
      }}
    >
      <div
        className="animate-fade-in"
        onClick={e => e.stopPropagation()}
        style={{
          width: '96%',
          maxWidth: '1080px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '18px',
          overflow: 'hidden',
          background: 'linear-gradient(165deg, rgba(15, 23, 42, 0.98) 0%, rgba(10, 15, 30, 0.98) 100%)',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          boxShadow: `0 25px 70px rgba(0, 0, 0, 0.65), 0 0 40px ${pace.color}18`
        }}
      >
        {/* ─── Executive Gradient Hero Header ─── */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
            background: `radial-gradient(circle at 12% 20%, ${pace.color}24 0%, transparent 45%), radial-gradient(circle at 88% 15%, rgba(59, 130, 246, 0.16) 0%, transparent 45%), rgba(15, 23, 42, 0.9)`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '16px',
            flexWrap: 'wrap',
            flexShrink: 0
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 320px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
              <span
                className="bi-badge"
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  color: '#60a5fa',
                  background: 'rgba(59, 130, 246, 0.16)',
                  border: '1px solid rgba(59, 130, 246, 0.4)'
                }}
              >
                {item.code}
              </span>
              <span
                className="bi-badge"
                style={{
                  color: isLargeOnly ? '#c084fc' : '#38bdf8',
                  background: isLargeOnly ? 'rgba(168, 85, 247, 0.15)' : 'rgba(56, 189, 248, 0.14)',
                  border: `1px solid ${isLargeOnly ? 'rgba(168, 85, 247, 0.35)' : 'rgba(56, 189, 248, 0.35)'}`
                }}
              >
                {isLargeOnly ? 'Large SSS Only (F20–F30)' : 'All SSS Core (F01–F19)'}
              </span>
              <span
                className="bi-badge tabular-nums"
                style={{ color: pace.color, background: pace.bg, border: `1px solid ${pace.border}` }}
              >
                {pace.label} ({pace.variance >= 0 ? '+' : ''}{pace.variance.toFixed(1)} pts)
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#f8fafc', letterSpacing: '-0.02em' }}>
              {item.description || item.code}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            {/* Radial Gauge */}
            <div style={{ position: 'relative', width: `${gaugeSize}px`, height: `${gaugeSize}px`, flexShrink: 0 }}>
              <svg width={gaugeSize} height={gaugeSize} style={{ transform: 'rotate(-90deg)' }}>
                <circle cx={gaugeSize / 2} cy={gaugeSize / 2} r={radius} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth={stroke} />
                <circle
                  cx={gaugeSize / 2}
                  cy={gaugeSize / 2}
                  r={radius}
                  fill="none"
                  stroke={pace.color}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={offset}
                  style={{ filter: `drop-shadow(0 0 6px ${pace.color}66)` }}
                />
              </svg>
              <div className="tabular-nums" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: '15px', fontWeight: 800, color: '#f8fafc', lineHeight: 1 }}>{pct.toFixed(0)}%</span>
                <span style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>Index</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                background: 'rgba(15, 23, 42, 0.7)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ─── 2-Column Body ─── */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
          <div className="bi-modal-split">
            {/* LEFT COLUMN: Summary KPIs + SKUs / Salesmen Breakdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
              {/* 3 KPI Tiles */}
              <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: '2px solid #10b981', borderRadius: '12px', padding: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    <span>Buying</span>
                    <CheckCircle2 size={13} color="#10b981" />
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#34d399', marginTop: '4px' }}>{displayActual.toLocaleString()}</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Verified stores</div>
                </div>

                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: '2px solid #3b82f6', borderRadius: '12px', padding: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    <span>Target</span>
                    <Target size={13} color="#3b82f6" />
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#f8fafc', marginTop: '4px' }}>{target.toLocaleString()}</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Monthly goal</div>
                </div>

                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: `2px solid ${gap === 0 ? '#10b981' : '#f59e0b'}`, borderRadius: '12px', padding: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    <span>Remaining Gap</span>
                    <AlertCircle size={13} color={gap === 0 ? '#10b981' : '#f59e0b'} />
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: gap === 0 ? '#10b981' : '#fbbf24', marginTop: '4px' }}>{gap.toLocaleString()}</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {gap === 0 ? 'Target Hit!' : `${pacing.remainingSellingDays > 0 ? Math.ceil(gap / pacing.remainingSellingDays) : gap}/day needed`}
                  </div>
                </div>
              </div>

              {/* Pace Progress Bar */}
              <div style={{ background: 'rgba(30, 41, 59, 0.45)', border: '1px solid rgba(148,163,184,0.12)', borderRadius: '12px', padding: '12px 14px' }}>
                <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '6px', color: 'var(--text-muted)' }}>
                  <span>Distribution Progress: <strong style={{ color: '#f8fafc' }}>{pct.toFixed(1)}%</strong></span>
                  <span>Time-Gone Pace: <strong style={{ color: '#f8fafc' }}>{timeGonePct.toFixed(1)}%</strong> ({pacing.elapsedSellingDays}/{pacing.totalSellingDays}d)</span>
                </div>
                <div className="bi-progress-track" style={{ height: '7px' }}>
                  <div className="bi-progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: pace.color }} />
                  {timeGonePct > 0 && timeGonePct < 100 && (
                    <div className="bi-pace-marker" style={{ left: `calc(${timeGonePct}% - 1px)` }} />
                  )}
                </div>
              </div>

              {/* Left Panel Switcher: SKUs vs Salesmen */}
              <div style={{ background: 'rgba(30, 41, 59, 0.45)', border: '1px solid rgba(148,163,184,0.12)', borderRadius: '14px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                  <div className="bi-segment-group">
                    <button type="button" onClick={() => setLeftTab('products')} className={`bi-segment-btn ${leftTab === 'products' ? 'active' : ''}`}>
                      <Package size={13} /> SKUs ({sortedProducts.length})
                    </button>
                    {isManagement && (
                      <button type="button" onClick={() => setLeftTab('salesmen')} className={`bi-segment-btn ${leftTab === 'salesmen' ? 'active' : ''}`}>
                        <UserCheck size={13} /> Salesmen ({itemSalesmenRows.length})
                      </button>
                    )}
                  </div>

                  {leftTab === 'salesmen' && isManagement && (
                    <select
                      value={salesmenSort}
                      onChange={e => setSalesmenSort(e.target.value as any)}
                      style={{ width: 'auto', minHeight: '30px', padding: '4px 10px', fontSize: '11px' }}
                    >
                      <option value="gap">Sort: Biggest Gap</option>
                      <option value="pct-asc">Sort: % Low → High</option>
                      <option value="pct-desc">Sort: % High → Low</option>
                    </select>
                  )}
                </div>

                {leftTab === 'products' ? (
                  <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
                    {sortedProducts.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                        No product reference data available for this VD30 group.
                      </div>
                    ) : (
                      sortedProducts.map((prod, idx) => (
                        <div key={idx} style={{ background: 'rgba(15, 23, 42, 0.58)', border: '1px solid rgba(148,163,184,0.1)', borderRadius: '10px', padding: '10px 12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '6px' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#60a5fa', fontWeight: 700 }}>{prod.product_code}</div>
                              <div style={{ fontSize: '12px', color: '#f8fafc', fontWeight: 500, lineHeight: 1.35 }}>{prod.product_description || 'No description'}</div>
                            </div>
                            <div className="tabular-nums" style={{ display: 'flex', gap: '12px', flexShrink: 0, textAlign: 'right' }}>
                              <div>
                                <div style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Stores</div>
                                <div style={{ fontSize: '13px', fontWeight: 700, color: prod.customers > 0 ? '#34d399' : 'var(--text-muted)' }}>{prod.customers}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Vol (CS)</div>
                                <div style={{ fontSize: '13px', fontWeight: 700, color: prod.volume > 0 ? '#60a5fa' : 'var(--text-muted)' }}>
                                  {prod.volume.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="bi-progress-track" style={{ height: '4px' }}>
                            <div className="bi-progress-fill" style={{ width: `${Math.min(prod.volShare, 100)}%`, background: '#3b82f6' }} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
                    {itemSalesmenRows.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                        No salesman targets found for this item.
                      </div>
                    ) : (
                      itemSalesmenRows.map(row => {
                        const rPace = getPaceStatus(row.pct, timeGonePct);
                        return (
                          <div
                            key={row.salesman.id}
                            onClick={() => onSelectSalesman && onSelectSalesman(row.salesman)}
                            style={{
                              background: 'rgba(15, 23, 42, 0.58)',
                              border: '1px solid rgba(148,163,184,0.1)',
                              borderRadius: '10px',
                              padding: '9px 11px',
                              cursor: onSelectSalesman ? 'pointer' : 'default'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                {row.salesman.photoURL ? (
                                  <img src={row.salesman.photoURL} alt={row.salesman.name} style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                                ) : (
                                  <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, flexShrink: 0 }}>
                                    {(row.salesman.name || '?').charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {row.salesman.name}
                                  </div>
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                    {row.salesman.team || row.salesman.id} • {row.salesman.type}
                                  </div>
                                </div>
                              </div>
                              <div className="tabular-nums" style={{ textAlign: 'right', flexShrink: 0, fontSize: '11px' }}>
                                <span style={{ fontWeight: 700, color: rPace.color }}>{row.pct.toFixed(0)}%</span>
                                <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>({row.actual}/{row.target})</span>
                                {row.gap > 0 && <div style={{ fontSize: '10px', color: '#fbbf24' }}>-{row.gap} gap</div>}
                              </div>
                            </div>
                            <div className="bi-progress-track" style={{ height: '4px' }}>
                              <div className="bi-progress-fill" style={{ width: `${Math.min(row.pct, 100)}%`, background: rPace.color }} />
                              {timeGonePct > 0 && timeGonePct < 100 && (
                                <div className="bi-pace-marker" style={{ left: `calc(${timeGonePct}% - 1px)` }} />
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Live Eligible SSS Customers (Stretched Flush to Bottom) */}
            <div className="bi-modal-right-col">
              <div className="bi-modal-right-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>
                    <Users size={15} color="#3b82f6" />
                    <span>Eligible SSS Customers</span>
                    <span className="bi-badge tabular-nums" style={{ color: 'var(--text-muted)', background: 'rgba(148,163,184,0.14)' }}>
                      {eligibleCustomers.length.toLocaleString()}
                    </span>
                  </div>

                  {nonBuyingCustomers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => exportVd30NonBuyingToExcel(item.code, item.description, nonBuyingCustomers)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        border: '1px solid rgba(16, 185, 129, 0.4)',
                        background: 'rgba(16, 185, 129, 0.14)',
                        color: '#34d399',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                      title="Export all non-buying eligible stores for field execution"
                    >
                      <Download size={12} /> Export Non-Buying ({nonBuyingCustomers.length})
                    </button>
                  )}
                </div>

                {/* Search + Filter Controls */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px', flexShrink: 0 }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                      <input
                        type="text"
                        value={custSearch}
                        onChange={e => setCustSearch(e.target.value)}
                        placeholder="Search store, code, barangay, city..."
                        style={{ paddingLeft: '32px', minHeight: '34px', fontSize: '12px', paddingTop: '6px', paddingBottom: '6px' }}
                      />
                    </div>
                    <select
                      value={custSort}
                      onChange={e => setCustSort(e.target.value as any)}
                      style={{ width: 'auto', minHeight: '34px', padding: '5px 10px', fontSize: '11px' }}
                    >
                      <option value="net-desc">Net: High → Low</option>
                      <option value="name-asc">Name: A → Z</option>
                    </select>
                  </div>

                  <div className="bi-segment-group" style={{ width: '100%', justifyContent: 'space-between' }}>
                    <button type="button" onClick={() => setCustFilter('all')} className={`bi-segment-btn ${custFilter === 'all' ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'center', fontSize: '11px' }}>
                      All ({eligibleCustomers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustFilter('buying')}
                      className={`bi-segment-btn ${custFilter === 'buying' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: '11px', ...(custFilter === 'buying' ? { background: '#10b981' } : {}) }}
                    >
                      Buying ({buyingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustFilter('non-buying')}
                      className={`bi-segment-btn ${custFilter === 'non-buying' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: '11px', ...(custFilter === 'non-buying' ? { background: '#ef4444' } : {}) }}
                    >
                      Non-Buying ({nonBuyingCustomers.length})
                    </button>
                  </div>
                </div>

                {/* Scrollable Customer List */}
                <div className="bi-modal-right-scroll" style={{ gap: '7px' }}>
                  {filteredCustomers.length === 0 ? (
                    <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                      No eligible stores match your filter.
                    </div>
                  ) : (
                    filteredCustomers.map(cust => (
                      <div
                        key={cust.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '9px 11px',
                          background: 'rgba(15, 23, 42, 0.58)',
                          border: `1px solid ${cust.isVdBought ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148,163,184,0.1)'}`,
                          borderRadius: '9px'
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {cust.name}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {cust.id} • {cust.barangay}, {cust.city}
                          </div>
                          {cust.isVdBought && (
                            <div className="tabular-nums" style={{ fontSize: '11px', color: '#34d399', fontWeight: 600, marginTop: '2px', display: 'flex', gap: '10px' }}>
                              <span>{formatPeso(cust.vdNetValue, 0)}</span>
                              <span>{cust.vdVolume.toLocaleString(undefined, { maximumFractionDigits: 1 })} CS</span>
                            </div>
                          )}
                        </div>
                        <span
                          className="bi-badge"
                          style={{
                            flexShrink: 0,
                            color: cust.isVdBought ? '#10b981' : '#f87171',
                            background: cust.isVdBought ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                            border: `1px solid ${cust.isVdBought ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`
                          }}
                        >
                          {cust.isVdBought ? 'Buying' : 'Non-Buying'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

