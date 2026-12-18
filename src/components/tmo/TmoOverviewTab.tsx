import React, { useState, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, AreaChart, Area, PieChart, Pie, Cell
} from 'recharts';
import {
  Package, Sparkles, Gift, Tag, Boxes, AlertTriangle, TrendingDown, Clock, RefreshCw, ShieldAlert, Scale
} from 'lucide-react';
import type { PillarAnalytics, TmoItem, TmoDailyNetInvPoint } from '../../hooks/useTmoData';
import type { SsrEnrichedRow, SsrDailyPoint } from '../../hooks/useSsrData';
import type { TmoPillarDailyTuple } from '../../utils/tmoParsers';
import { SsrVsNetInvoicedModal } from './SsrVsNetInvoicedModal';

interface TmoOverviewTabProps {
  allAnalytics: PillarAnalytics;
  promoAnalytics: PillarAnalytics;
  npdAnalytics: PillarAnalytics;
  tradeDealAnalytics: PillarAnalytics;
  priceOffAnalytics: PillarAnalytics;
  cmlUniverse: number;
  ssrRows: SsrEnrichedRow[];
  dailyTrend: SsrDailyPoint[];
  ssrDailyByBranch?: Record<string, Record<string, TmoPillarDailyTuple>>;
  dailyNetInvoiced: TmoDailyNetInvPoint[];
  dailyNetInvoicedAll: TmoDailyNetInvPoint[];
  dailyNetInvByBranch?: Record<string, Record<string, TmoPillarDailyTuple>>;
  selectedBranch: string;
  soldByBranchSku: Record<string, number>;
  hideValuation: boolean;
  canViewSsr: boolean;
  onJumpToTab: (tab: 'overview' | 'promo' | 'npd' | 'tradedeals' | 'priceoff' | 'ssr') => void;
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16'];

const formatPeso = (val: number) =>
  `₱${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatCompact = (val: number) => {
  if (Math.abs(val) >= 1_000_000) return `₱${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `₱${(val / 1_000).toFixed(1)}K`;
  return `₱${val.toFixed(0)}`;
};

export const TmoOverviewTab: React.FC<TmoOverviewTabProps> = ({
  allAnalytics,
  promoAnalytics,
  npdAnalytics,
  tradeDealAnalytics,
  priceOffAnalytics,
  cmlUniverse,
  ssrRows,
  dailyTrend,
  ssrDailyByBranch,
  dailyNetInvoiced,
  dailyNetInvoicedAll,
  dailyNetInvByBranch,
  selectedBranch,
  soldByBranchSku,
  hideValuation,
  canViewSsr,
  onJumpToTab
}) => {
  const [chartMetric, setChartMetric] = useState<'stt' | 'volume' | 'uba'>('stt');
  const [dailyCurveMode, setDailyCurveMode] = useState<'ssr' | 'netinv'>('ssr');
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [alertTab, setAlertTab] = useState<'zero_move' | 'low_stock' | 'returns' | 'expiry' | 'variance'>('zero_move');

  // Branch-aware SSR daily curve so selecting KNE/KEA updates the Overview depletion curve immediately
  const effectiveSsrDailyTrend = useMemo(() => {
    if (selectedBranch !== 'all' && ssrDailyByBranch?.[selectedBranch]) {
      const entries = Object.entries(ssrDailyByBranch[selectedBranch]).sort(([a], [b]) => a.localeCompare(b));
      if (entries.length > 0) {
        return entries.map(([date, tuple]) => ({
          date,
          label: date.length >= 10 ? date.slice(5) : date,
          promoCs: tuple[0] || 0,
          promoVal: tuple[1] || 0,
          npdCs: tuple[2] || 0,
          npdVal: tuple[3] || 0,
          tdCs: tuple[4] || 0,
          tdVal: tuple[5] || 0,
          priceOffCs: tuple[6] || 0,
          priceOffVal: tuple[7] || 0
        }));
      }
    }
    return dailyTrend;
  }, [selectedBranch, ssrDailyByBranch, dailyTrend]);

  const isPartialBranchSsr =
    selectedBranch !== 'all' &&
    effectiveSsrDailyTrend.length > 0 &&
    dailyTrend.length > effectiveSsrDailyTrend.length;

  // TMO SSR totals
  const tmoSsrSummary = useMemo(() => {
    const tmoRows = ssrRows.filter(r => r.tmo_type !== 'REGULAR');
    const onHandCs = tmoRows.reduce((s, r) => s + r.on_hand_cs, 0);
    const allocCs = tmoRows.reduce((s, r) => s + r.alloc_cs, 0);
    const totalVal = tmoRows.reduce((s, r) => s + r.total_value, 0);
    const bomCs = tmoRows.reduce((s, r) => s + (r.bom_total_cs || 0), 0);
    const hasBom = tmoRows.some(r => r.bom_total_cs !== null);

    const soldCs = allAnalytics.totals.volume;
    const denom = hasBom && bomCs > 0 ? bomCs : (soldCs + onHandCs + allocCs);
    const sellThrough = denom > 0 ? Math.min(100, (soldCs / denom) * 100) : 0;
    return { onHandCs, allocCs, totalVal, sellThrough, skuCount: tmoRows.length };
  }, [ssrRows, allAnalytics.totals.volume]);

  // Branch comparison dataset across the 4 pillars
  const branchChartData = useMemo(() => {
    const branches = Array.from(new Set([
      ...promoAnalytics.byBranch.map(b => b.label),
      ...npdAnalytics.byBranch.map(b => b.label),
      ...tradeDealAnalytics.byBranch.map(b => b.label),
      ...priceOffAnalytics.byBranch.map(b => b.label)
    ])).sort();

    return branches.map(br => {
      const p = promoAnalytics.byBranch.find(x => x.label === br);
      const n = npdAnalytics.byBranch.find(x => x.label === br);
      const t = tradeDealAnalytics.byBranch.find(x => x.label === br);
      const po = priceOffAnalytics.byBranch.find(x => x.label === br);
      return {
        branch: br,
        Promo: p ? p[chartMetric] : 0,
        NPD: n ? n[chartMetric] : 0,
        'Trade Deals': t ? t[chartMetric] : 0,
        'Price Off': po ? po[chartMetric] : 0
      };
    });
  }, [promoAnalytics.byBranch, npdAnalytics.byBranch, tradeDealAnalytics.byBranch, priceOffAnalytics.byBranch, chartMetric]);

  // Team comparison (top 10 teams)
  const teamChartData = useMemo(() => {
    return allAnalytics.byTeam.slice(0, 10).map(t => ({
      team: t.label,
      Promo: promoAnalytics.byTeam.find(x => x.label === t.label)?.[chartMetric] || 0,
      NPD: npdAnalytics.byTeam.find(x => x.label === t.label)?.[chartMetric] || 0,
      'Trade Deals': tradeDealAnalytics.byTeam.find(x => x.label === t.label)?.[chartMetric] || 0,
      'Price Off': priceOffAnalytics.byTeam.find(x => x.label === t.label)?.[chartMetric] || 0
    }));
  }, [allAnalytics.byTeam, promoAnalytics.byTeam, npdAnalytics.byTeam, tradeDealAnalytics.byTeam, priceOffAnalytics.byTeam, chartMetric]);

  // Weekly trend across all 4 pillars
  const weeklyChartData = useMemo(() => {
    const weeks = Array.from(new Set([
      ...promoAnalytics.byWeek.map(w => w.week),
      ...npdAnalytics.byWeek.map(w => w.week),
      ...tradeDealAnalytics.byWeek.map(w => w.week),
      ...priceOffAnalytics.byWeek.map(w => w.week)
    ])).sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 99) - (parseInt(b.replace(/\D/g, ''), 10) || 99));

    return weeks.map(wk => ({
      week: wk,
      Promo: promoAnalytics.byWeek.find(x => x.week === wk)?.[chartMetric] || 0,
      NPD: npdAnalytics.byWeek.find(x => x.week === wk)?.[chartMetric] || 0,
      'Trade Deals': tradeDealAnalytics.byWeek.find(x => x.week === wk)?.[chartMetric] || 0,
      'Price Off': priceOffAnalytics.byWeek.find(x => x.week === wk)?.[chartMetric] || 0
    }));
  }, [promoAnalytics.byWeek, npdAnalytics.byWeek, tradeDealAnalytics.byWeek, priceOffAnalytics.byWeek, chartMetric]);

  // Actionable TMO Alerts (100% client-side computed)
  const alerts = useMemo(() => {
    const tmoItemByCode: Record<string, TmoItem> = {};
    allAnalytics.items.forEach(it => { tmoItemByCode[it.product_code] = it; });

    // 1. Zero-Movement TMO Stock: SSR On Hand > 0 but 0 MTD sales in that branch
    const zeroMove = ssrRows
      .filter(r => r.tmo_type !== 'REGULAR' && r.on_hand_cs > 0 && (soldByBranchSku[r.key] || 0) <= 0)
      .sort((a, b) => b.on_hand_cs - a.on_hand_cs)
      .slice(0, 15);

    // 2. Low / Out-of-Stock Active Deals: selling actively (UBA > 0) with On Hand === 0 or low DOI (< 7 days)
    const lowStock = ssrRows
      .filter(r => {
        if (r.tmo_type === 'REGULAR') return false;
        const sold = soldByBranchSku[r.key] || 0;
        const item = tmoItemByCode[r.product_code];
        const isActive = sold > 0 || (item && item.uba > 0);
        if (!isActive) return false;
        return r.on_hand_cs <= 0 || (r.doi !== null && r.doi < 7) || (sold > 0 && r.on_hand_cs < sold * 0.25);
      })
      .sort((a, b) => a.on_hand_cs - b.on_hand_cs)
      .slice(0, 15);

    // 3. High Returns Watchlist (GSR + BSR > 0, ranked by return amount)
    const highReturns = allAnalytics.items
      .filter(it => (it.gsr + it.bsr) > 0)
      .map(it => {
        const ret = it.gsr + it.bsr;
        const gross = Math.max(1, it.stt + ret);
        return { ...it, totalReturns: ret, returnRate: (ret / gross) * 100 };
      })
      .sort((a, b) => b.totalReturns - a.totalReturns)
      .slice(0, 15);

    // 4. Near-Expiry TMO Watchlist (cross-checked with Ageing Report, <= 90 days)
    const nearExpiry = ssrRows
      .filter(r => r.tmo_type !== 'REGULAR' && r.min_days_to_go !== null && r.min_days_to_go <= 90)
      .sort((a, b) => (a.min_days_to_go ?? 999) - (b.min_days_to_go ?? 999))
      .slice(0, 15);

    // 5. Stock Variance / Mid-Month Restock Flags (requires BOM)
    const variance = ssrRows
      .filter(r => r.tmo_type !== 'REGULAR' && r.bom_total_cs !== null)
      .map(r => {
        const sold = soldByBranchSku[r.key] || 0;
        const diff = (r.total_cs + sold) - (r.bom_total_cs || 0); // > 0 restock, < 0 unexplained drop
        return { ...r, sold, diff };
      })
      .filter(r => Math.abs(r.diff) >= 2)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
      .slice(0, 15);

    return { zeroMove, lowStock, highReturns, nearExpiry, variance };
  }, [allAnalytics.items, ssrRows, soldByBranchSku]);

  const penetrationPct = (uba: number) => cmlUniverse > 0 ? `${((uba / cmlUniverse) * 100).toFixed(1)}% of CML` : 'CML N/A';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Executive KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
        <div className="glass-panel interactive" onClick={() => onJumpToTab('promo')} style={{ padding: '18px', cursor: 'pointer', borderLeft: '3px solid #fb923c' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>PROMO PACKS / BUNDLES</span>
            <Package size={18} color="#fb923c" />
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, color: '#fb923c' }}>{formatPeso(promoAnalytics.totals.stt)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{promoAnalytics.totals.volume.toFixed(1)} cs</strong></span>
            <span>UBA: <strong style={{ color: 'var(--accent-success)' }}>{promoAnalytics.totals.uba.toLocaleString()}</strong></span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {penetrationPct(promoAnalytics.totals.uba)} · {promoAnalytics.totals.activeItems} active SKUs
          </div>
        </div>

        <div className="glass-panel interactive" onClick={() => onJumpToTab('npd')} style={{ padding: '18px', cursor: 'pointer', borderLeft: '3px solid #10b981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>NEW PRODUCTS (NPD)</span>
            <Sparkles size={18} color="#10b981" />
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, color: '#10b981' }}>{formatPeso(npdAnalytics.totals.stt)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{npdAnalytics.totals.volume.toFixed(1)} cs</strong></span>
            <span>UBA: <strong style={{ color: 'var(--accent-success)' }}>{npdAnalytics.totals.uba.toLocaleString()}</strong></span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {penetrationPct(npdAnalytics.totals.uba)} · {npdAnalytics.totals.activeItems} active SKUs
          </div>
        </div>

        <div className="glass-panel interactive" onClick={() => onJumpToTab('tradedeals')} style={{ padding: '18px', cursor: 'pointer', borderLeft: '3px solid #a855f7' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>TRADE DEALS (FREE GOODS)</span>
            <Gift size={18} color="#a855f7" />
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, color: '#a855f7' }}>{formatPeso(tradeDealAnalytics.totals.stt)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{tradeDealAnalytics.totals.volume.toFixed(1)} cs</strong></span>
            <span>UBA: <strong style={{ color: 'var(--accent-success)' }}>{tradeDealAnalytics.totals.uba.toLocaleString()}</strong></span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {penetrationPct(tradeDealAnalytics.totals.uba)} · {tradeDealAnalytics.totals.activeItems} active deals
          </div>
        </div>

        <div className="glass-panel interactive" onClick={() => onJumpToTab('priceoff')} style={{ padding: '18px', cursor: 'pointer', borderLeft: '3px solid #06b6d4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>PRICE OFF</span>
            <Tag size={18} color="#06b6d4" />
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, color: '#06b6d4' }}>{formatPeso(priceOffAnalytics.totals.stt)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{priceOffAnalytics.totals.volume.toFixed(1)} cs</strong></span>
            <span>UBA: <strong style={{ color: 'var(--accent-success)' }}>{priceOffAnalytics.totals.uba.toLocaleString()}</strong></span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {penetrationPct(priceOffAnalytics.totals.uba)} · {priceOffAnalytics.totals.activeItems} active SKUs
          </div>
        </div>

        <div
          className={`glass-panel ${canViewSsr ? 'interactive' : ''}`}
          onClick={() => canViewSsr && onJumpToTab('ssr')}
          style={{ padding: '18px', cursor: canViewSsr ? 'pointer' : 'default', borderLeft: '3px solid #3b82f6' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>TMO STOCK HEALTH (SSR)</span>
            <Boxes size={18} color="#3b82f6" />
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, color: '#3b82f6' }}>
            {hideValuation ? `${(tmoSsrSummary.onHandCs + tmoSsrSummary.allocCs).toLocaleString()} cs` : formatPeso(tmoSsrSummary.totalVal)}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span>OH: <strong style={{ color: 'var(--text-main)' }}>{tmoSsrSummary.onHandCs.toLocaleString()} cs</strong></span>
            <span>Alloc: <strong style={{ color: '#f59e0b' }}>{tmoSsrSummary.allocCs.toLocaleString()} cs</strong></span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Sell-Through: <strong style={{ color: '#10b981' }}>{tmoSsrSummary.sellThrough.toFixed(1)}%</strong> · {tmoSsrSummary.skuCount} TMO lines in SSR
          </div>
        </div>
      </div>

      {/* Metric Toggle for Charts */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>Performance Analytics</div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {([
            { id: 'stt', label: 'Value (₱)' },
            { id: 'volume', label: 'Volume (CS)' },
            { id: 'uba', label: 'UBA' }
          ] as const).map(m => (
            <button
              key={m.id}
              onClick={() => setChartMetric(m.id)}
              style={{
                padding: '5px 12px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer',
                border: '1px solid',
                borderColor: chartMetric === m.id ? 'var(--accent-primary)' : 'var(--border)',
                background: chartMetric === m.id ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
                color: chartMetric === m.id ? '#fff' : 'var(--text-muted)',
                fontWeight: chartMetric === m.id ? 600 : 400
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Charts Grid Row 1: Branch Comparison & Weekly Trend */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div className="glass-panel" style={{ padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)' }}>Branch Comparison (KNE vs KEA)</h4>
          {branchChartData.length === 0 ? (
            <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No branch data yet</div>
          ) : (
            <div style={{ width: '100%', height: '240px' }}>
              <ResponsiveContainer>
                <BarChart data={branchChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="branch" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={v => chartMetric === 'stt' ? formatCompact(v) : v} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(val: any) => chartMetric === 'stt' ? formatPeso(Number(val)) : Number(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Promo" fill="#fb923c" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="NPD" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Trade Deals" fill="#a855f7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Price Off" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)' }}>Weekly Trend (Week 1–5)</h4>
          {weeklyChartData.length === 0 ? (
            <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>Upload Net Invoiced to populate weekly trend</div>
          ) : (
            <div style={{ width: '100%', height: '240px' }}>
              <ResponsiveContainer>
                <LineChart data={weeklyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="week" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={v => chartMetric === 'stt' ? formatCompact(v) : v} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(val: any) => chartMetric === 'stt' ? formatPeso(Number(val)) : Number(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="Promo" stroke="#fb923c" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="NPD" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="Trade Deals" stroke="#a855f7" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="Price Off" stroke="#06b6d4" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Grid Row 2: Team Breakdown & Daily SSR Inventory Depletion Curve */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div className="glass-panel" style={{ padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)' }}>Team Comparison</h4>
          {teamChartData.length === 0 ? (
            <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No team data yet</div>
          ) : (
            <div style={{ width: '100%', height: '240px' }}>
              <ResponsiveContainer>
                <BarChart data={teamChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="team" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={v => chartMetric === 'stt' ? formatCompact(v) : v} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(val: any) => chartMetric === 'stt' ? formatPeso(Number(val)) : Number(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Promo" stackId="a" fill="#fb923c" />
                  <Bar dataKey="NPD" stackId="a" fill="#10b981" />
                  <Bar dataKey="Trade Deals" stackId="a" fill="#a855f7" />
                  <Bar dataKey="Price Off" stackId="a" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isPartialBranchSsr && dailyCurveMode === 'ssr' ? '6px' : '12px', flexWrap: 'wrap', gap: '8px' }}>
            <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main)' }}>
              {dailyCurveMode === 'ssr'
                ? `Daily TMO Stock Depletion Curve (${selectedBranch === 'all' ? 'Cases' : `${selectedBranch} · Cases`})`
                : `Daily MTD Net Invoiced Curve (${selectedBranch === 'all' ? '' : `${selectedBranch} · `}${chartMetric === 'stt' ? '₱' : 'Cases'})`}
            </h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <div style={{
                display: 'inline-flex',
                background: 'rgba(0,0,0,0.28)',
                borderRadius: '14px',
                padding: '2px',
                border: '1px solid var(--border)'
              }}>
                {([
                  { id: 'ssr', label: 'SSR Stock' },
                  { id: 'netinv', label: 'MTD Net Inv.' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDailyCurveMode(opt.id)}
                    style={{
                      padding: '3px 9px',
                      borderRadius: '12px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '11px',
                      fontWeight: dailyCurveMode === opt.id ? 600 : 500,
                      background: dailyCurveMode === opt.id ? 'var(--accent-primary)' : 'transparent',
                      color: dailyCurveMode === opt.id ? '#fff' : 'var(--text-muted)',
                      transition: 'all 0.15s'
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {canViewSsr && (
                <button
                  type="button"
                  onClick={() => setIsCompareModalOpen(true)}
                  title="Compare Daily SSR Stock Depletion vs. MTD Net Invoiced"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: '1px solid rgba(59, 130, 246, 0.45)',
                    background: 'rgba(59, 130, 246, 0.14)',
                    color: '#93c5fd',
                    transition: 'all 0.15s'
                  }}
                >
                  <Scale size={12} /> vs Net Inv.
                </button>
              )}
            </div>
          </div>

          {isPartialBranchSsr && dailyCurveMode === 'ssr' && (
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
              Showing {effectiveSsrDailyTrend.length} of {dailyTrend.length} dates for <strong>{selectedBranch}</strong> (BOM + branch-tracked uploads). Future daily SSR uploads automatically track {selectedBranch} daily.
            </div>
          )}

          {dailyCurveMode === 'ssr' ? (
            effectiveSsrDailyTrend.length === 0 ? (
              <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '0 16px' }}>
                Upload BOM &amp; Daily SSR in Data Management → Transactional Data to track daily inventory burn-down.
              </div>
            ) : (
              <div style={{ width: '100%', height: '240px' }}>
                <ResponsiveContainer>
                  <AreaChart data={effectiveSsrDailyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip
                      contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                      formatter={(val: any) => `${Number(val).toLocaleString()} cs`}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area type="monotone" dataKey="promoCs" name="Promo CS" stroke="#fb923c" fill="rgba(251,146,60,0.2)" dot={{ r: effectiveSsrDailyTrend.length <= 3 ? 4 : 0 }} />
                    <Area type="monotone" dataKey="npdCs" name="NPD CS" stroke="#10b981" fill="rgba(16,185,129,0.2)" dot={{ r: effectiveSsrDailyTrend.length <= 3 ? 4 : 0 }} />
                    <Area type="monotone" dataKey="tdCs" name="Trade Deals CS" stroke="#a855f7" fill="rgba(168,85,247,0.2)" dot={{ r: effectiveSsrDailyTrend.length <= 3 ? 4 : 0 }} />
                    <Area type="monotone" dataKey="priceOffCs" name="Price Off CS" stroke="#06b6d4" fill="rgba(6,182,212,0.2)" dot={{ r: effectiveSsrDailyTrend.length <= 3 ? 4 : 0 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )
          ) : (
            dailyNetInvoiced.length === 0 ? (
              <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '0 16px' }}>
                Re-upload your latest Net Invoiced file in Data Management → Transactional Data to populate the daily MTD Net Invoiced curve.
              </div>
            ) : (
              <div style={{ width: '100%', height: '240px' }}>
                <ResponsiveContainer>
                  <AreaChart data={dailyNetInvoiced}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickFormatter={v => chartMetric === 'stt' ? formatCompact(v) : Number(v).toLocaleString()}
                    />
                    <Tooltip
                      contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                      formatter={(val: any) => chartMetric === 'stt' ? formatPeso(Number(val)) : `${Number(val).toLocaleString(undefined, { maximumFractionDigits: 1 })} cs`}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area
                      type="monotone"
                      dataKey={chartMetric === 'stt' ? 'cumPromoVal' : 'cumPromoCs'}
                      name={chartMetric === 'stt' ? 'Promo MTD (₱)' : 'Promo MTD (CS)'}
                      stroke="#fb923c"
                      fill="rgba(251,146,60,0.2)"
                    />
                    <Area
                      type="monotone"
                      dataKey={chartMetric === 'stt' ? 'cumNpdVal' : 'cumNpdCs'}
                      name={chartMetric === 'stt' ? 'NPD MTD (₱)' : 'NPD MTD (CS)'}
                      stroke="#10b981"
                      fill="rgba(16,185,129,0.2)"
                    />
                    <Area
                      type="monotone"
                      dataKey={chartMetric === 'stt' ? 'cumTdVal' : 'cumTdCs'}
                      name={chartMetric === 'stt' ? 'Trade Deals MTD (₱)' : 'Trade Deals MTD (CS)'}
                      stroke="#a855f7"
                      fill="rgba(168,85,247,0.2)"
                    />
                    <Area
                      type="monotone"
                      dataKey={chartMetric === 'stt' ? 'cumPriceOffVal' : 'cumPriceOffCs'}
                      name={chartMetric === 'stt' ? 'Price Off MTD (₱)' : 'Price Off MTD (CS)'}
                      stroke="#06b6d4"
                      fill="rgba(6,182,212,0.2)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )
          )}
        </div>
      </div>

      {/* Charts Grid Row 3: Channel & Category Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div className="glass-panel" style={{ padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)' }}>Channel Mix (All TMO)</h4>
          {allAnalytics.byChannel.length === 0 ? (
            <div style={{ height: '220px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No channel breakdown yet</div>
          ) : (
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ width: '180px', height: '180px', flexShrink: 0 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={allAnalytics.byChannel.slice(0, 8)} dataKey="stt" nameKey="label" cx="50%" cy="50%" innerRadius={42} outerRadius={78} paddingAngle={2}>
                      {allAnalytics.byChannel.slice(0, 8).map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                      formatter={(val: any) => formatPeso(Number(val))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ flex: 1, minWidth: '150px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '190px', overflowY: 'auto' }}>
                {allAnalytics.byChannel.slice(0, 8).map((c, idx) => (
                  <div key={c.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: COLORS[idx % COLORS.length], display: 'inline-block' }} />
                      <span>{c.label}</span>
                    </span>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatCompact(c.stt)} <span style={{ color: 'var(--accent-success)', fontWeight: 500 }}>({c.uba} UBA)</span></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)' }}>Category Mix (All TMO)</h4>
          {allAnalytics.byCategory.length === 0 ? (
            <div style={{ height: '220px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No category breakdown yet</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '210px', overflowY: 'auto' }}>
              {allAnalytics.byCategory.slice(0, 10).map((cat, idx) => {
                const pct = allAnalytics.totals.stt > 0 ? (cat.stt / allAnalytics.totals.stt) * 100 : 0;
                return (
                  <div key={cat.key}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
                      <span style={{ fontWeight: 500 }}>{cat.label}</span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        <strong style={{ color: 'var(--text-main)' }}>{formatPeso(cat.stt)}</strong> ({pct.toFixed(1)}%) · {cat.uba} UBA
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.06)', borderRadius: '3px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: COLORS[idx % COLORS.length], borderRadius: '3px' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Actionable TMO Alerts Panel */}
      <div className="glass-panel" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
          <h4 style={{ margin: 0, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)' }}>
            <AlertTriangle size={18} color="#f59e0b" /> Actionable TMO Watchlist & Alerts
          </h4>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'zero_move', label: 'Zero-Movement Stock', count: alerts.zeroMove.length, icon: <TrendingDown size={13} /> },
              { id: 'low_stock', label: 'Low / OOS Active', count: alerts.lowStock.length, icon: <ShieldAlert size={13} /> },
              { id: 'returns', label: 'High Returns', count: alerts.highReturns.length, icon: <RefreshCw size={13} /> },
              { id: 'expiry', label: 'Near-Expiry (Ageing)', count: alerts.nearExpiry.length, icon: <Clock size={13} /> },
              { id: 'variance', label: 'BOM Variance / Restock', count: alerts.variance.length, icon: <Boxes size={13} /> }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setAlertTab(tab.id as any)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '6px 12px', borderRadius: '18px', fontSize: '12px', cursor: 'pointer',
                  border: '1px solid',
                  borderColor: alertTab === tab.id ? 'var(--accent-primary)' : 'var(--border)',
                  background: alertTab === tab.id ? 'rgba(59,130,246,0.2)' : 'rgba(0,0,0,0.2)',
                  color: alertTab === tab.id ? '#fff' : 'var(--text-muted)',
                  fontWeight: alertTab === tab.id ? 600 : 400
                }}
              >
                {tab.icon} {tab.label}
                <span style={{
                  padding: '1px 6px', borderRadius: '10px', fontSize: '11px', fontWeight: 700,
                  background: tab.count > 0 ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.08)',
                  color: tab.count > 0 ? '#fbbf24' : 'var(--text-muted)'
                }}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          {alertTab === 'zero_move' && (
            alerts.zeroMove.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No zero-movement TMO stock alerts (upload SSR to monitor).</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Branch</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>SKU</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Tag</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>On Hand (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Allocated (CS)</th>
                    {!hideValuation && <th style={{ padding: '8px', textAlign: 'right' }}>Stock Value</th>}
                  </tr>
                </thead>
                <tbody>
                  {alerts.zeroMove.map(r => (
                    <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px', fontWeight: 600 }}>{r.branch}</td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 500 }}>{r.product_description}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code}</div>
                      </td>
                      <td style={{ padding: '8px' }}><span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '8px', background: 'rgba(251,146,60,0.18)', color: '#fb923c' }}>{r.tmo_type}</span></td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: '#f59e0b' }}>{r.on_hand_cs.toLocaleString()}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{r.alloc_cs.toLocaleString()}</td>
                      {!hideValuation && <td style={{ padding: '8px', textAlign: 'right' }}>{formatPeso(r.total_value)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {alertTab === 'low_stock' && (
            alerts.lowStock.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No low-stock / out-of-stock active TMO deals right now.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Branch</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>SKU</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>MTD Sold (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>On Hand (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>DOI</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.lowStock.map(r => (
                    <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px', fontWeight: 600 }}>{r.branch}</td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 500 }}>{r.product_description}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code}</div>
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{(soldByBranchSku[r.key] || 0).toFixed(1)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: r.on_hand_cs <= 0 ? '#ef4444' : '#f59e0b' }}>{r.on_hand_cs.toLocaleString()}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{r.doi !== null ? `${r.doi.toFixed(1)}d` : '-'}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '11px', fontWeight: 600, background: r.on_hand_cs <= 0 ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)', color: r.on_hand_cs <= 0 ? '#f87171' : '#fbbf24' }}>
                          {r.on_hand_cs <= 0 ? 'OUT OF STOCK' : 'LOW STOCK'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {alertTab === 'returns' && (
            alerts.highReturns.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No GSR/BSR returns recorded for TMO items.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>SKU</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Type</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Net Value</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>GSR</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>BSR</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Return %</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.highReturns.map(it => (
                    <tr key={it.product_code} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 500 }}>{it.product_description}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{it.product_code}</div>
                      </td>
                      <td style={{ padding: '8px' }}>{it.type}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{formatPeso(it.stt)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', color: '#f59e0b' }}>{formatPeso(it.gsr)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', color: '#ef4444' }}>{formatPeso(it.bsr)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: '#ef4444' }}>{it.returnRate.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {alertTab === 'expiry' && (
            alerts.nearExpiry.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No near-expiry TMO items (&le; 90 days to go) found in Ageing Report.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Branch</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>SKU</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Tag</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>SSR On Hand (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Nearest Expiry</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.nearExpiry.map(r => (
                    <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px', fontWeight: 600 }}>{r.branch}</td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 500 }}>{r.product_description}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code}</div>
                      </td>
                      <td style={{ padding: '8px' }}>{r.tmo_type}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{r.on_hand_cs.toLocaleString()}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: (r.min_days_to_go ?? 99) <= 30 ? '#ef4444' : '#f59e0b' }}>
                        {r.min_days_to_go === 0 ? 'EXPIRED' : `${r.min_days_to_go} days`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {alertTab === 'variance' && (
            alerts.variance.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>Upload a BOM SSR snapshot to track mid-month restocks & stock variances.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Branch</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>SKU</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>BOM (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>MTD Sold (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Current (CS)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Implied Restock / Var</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.variance.map(r => (
                    <tr key={r.key} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px', fontWeight: 600 }}>{r.branch}</td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 500 }}>{r.product_description}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.product_code}</div>
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{(r.bom_total_cs ?? 0).toFixed(1)}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{r.sold.toFixed(1)}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{r.total_cs.toFixed(1)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: r.diff > 0 ? '#10b981' : '#ef4444' }}>
                        {r.diff > 0 ? `+${r.diff.toFixed(1)} cs (Restock)` : `${r.diff.toFixed(1)} cs (Drop)`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      </div>
      {/* SSR vs MTD Net Invoiced Comparison Modal */}
      {canViewSsr && (
        <SsrVsNetInvoicedModal
          isOpen={isCompareModalOpen}
          onClose={() => setIsCompareModalOpen(false)}
          ssrDailyTrend={dailyTrend}
          ssrDailyByBranch={ssrDailyByBranch}
          dailyNetInvoicedAll={dailyNetInvoicedAll}
          dailyNetInvByBranch={dailyNetInvByBranch}
          selectedBranch={selectedBranch}
          hideValuation={hideValuation}
        />
      )}
    </div>
  );
};

