import React, { useState, useMemo, useEffect } from 'react';
import {
  ComposedChart, Area, Line, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, ReferenceLine
} from 'recharts';
import {
  TrendingDown, TrendingUp, Minus, ArrowUpRight, ArrowDownRight,
  Info, Layers, CalendarRange, Scale
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { SsrDailyPoint } from '../../hooks/useSsrData';
import type { TmoDailyNetInvPoint } from '../../hooks/useTmoData';
import type { TmoPillarDailyTuple } from '../../utils/tmoParsers';

type PillarFilter = 'ALL' | 'PROMOPACK' | 'NPD' | 'TRADEDEALS' | 'PRICEOFF';
type CompareMode = 'cumulative' | 'daily';
type UnitMode = 'cs' | 'val';

interface SsrVsNetInvoicedModalProps {
  isOpen: boolean;
  onClose: () => void;
  ssrDailyTrend: SsrDailyPoint[];
  ssrDailyByBranch?: Record<string, Record<string, TmoPillarDailyTuple>>;
  dailyNetInvoicedAll: TmoDailyNetInvPoint[];
  dailyNetInvByBranch?: Record<string, Record<string, TmoPillarDailyTuple>>;
  selectedBranch: string;
  hideValuation: boolean;
}

interface AlignedPoint {
  date: string;
  label: string;
  rolledRange: string;
  rolledDaysCount: number;
  ssrStock: number;
  prevSsrStock: number | null;
  ssrDepletionCum: number; // BOM - Current SSR
  ssrDropDaily: number; // Prev SSR - Current SSR (>0 dropped, <0 restocked)
  netInvCum: number; // Cumulative MTD Net Invoiced up to this SSR date
  netInvPeriod: number; // Net Invoiced rolled into this SSR snapshot window
  varianceCum: number; // (Current SSR + MTD Net Inv) - BOM = netInvCum - ssrDepletionCum
  varianceDaily: number; // (Current SSR + Period Net Inv) - Prev SSR = netInvPeriod - ssrDropDaily
  isBaseline: boolean;
}

const PILLARS: Array<{ id: PillarFilter; label: string; color: string }> = [
  { id: 'ALL', label: 'All TMO', color: '#3b82f6' },
  { id: 'PROMOPACK', label: 'Promo Packs', color: '#fb923c' },
  { id: 'NPD', label: 'NPD', color: '#10b981' },
  { id: 'TRADEDEALS', label: 'Trade Deals', color: '#a855f7' },
  { id: 'PRICEOFF', label: 'Price Off', color: '#06b6d4' }
];

const formatPeso = (val: number) =>
  `₱${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatCompactPeso = (val: number) => {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${sign}₱${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}₱${(abs / 1_000).toFixed(1)}K`;
  return `${sign}₱${abs.toFixed(0)}`;
};

const formatCs = (val: number) =>
  `${val.toLocaleString(undefined, { maximumFractionDigits: 1 })} cs`;

const pickSsrMetric = (pt: SsrDailyPoint, pillar: PillarFilter, unit: UnitMode): number => {
  const isCs = unit === 'cs';
  if (pillar === 'PROMOPACK') return isCs ? pt.promoCs : pt.promoVal;
  if (pillar === 'NPD') return isCs ? pt.npdCs : pt.npdVal;
  if (pillar === 'TRADEDEALS') return isCs ? pt.tdCs : pt.tdVal;
  if (pillar === 'PRICEOFF') return isCs ? pt.priceOffCs : pt.priceOffVal;
  return isCs
    ? (pt.promoCs + pt.npdCs + pt.tdCs + pt.priceOffCs)
    : (pt.promoVal + pt.npdVal + pt.tdVal + pt.priceOffVal);
};

const pickTupleMetric = (tuple: TmoPillarDailyTuple, pillar: PillarFilter, unit: UnitMode): number => {
  const isCs = unit === 'cs';
  if (pillar === 'PROMOPACK') return isCs ? (tuple[0] || 0) : (tuple[1] || 0);
  if (pillar === 'NPD') return isCs ? (tuple[2] || 0) : (tuple[3] || 0);
  if (pillar === 'TRADEDEALS') return isCs ? (tuple[4] || 0) : (tuple[5] || 0);
  if (pillar === 'PRICEOFF') return isCs ? (tuple[6] || 0) : (tuple[7] || 0);
  return isCs
    ? ((tuple[0] || 0) + (tuple[2] || 0) + (tuple[4] || 0) + (tuple[6] || 0))
    : ((tuple[1] || 0) + (tuple[3] || 0) + (tuple[5] || 0) + (tuple[7] || 0));
};

const pickNetInvMetric = (pt: TmoDailyNetInvPoint, pillar: PillarFilter, unit: UnitMode): number => {
  const isCs = unit === 'cs';
  if (pillar === 'PROMOPACK') return isCs ? pt.promoCs : pt.promoVal;
  if (pillar === 'NPD') return isCs ? pt.npdCs : pt.npdVal;
  if (pillar === 'TRADEDEALS') return isCs ? pt.tdCs : pt.tdVal;
  if (pillar === 'PRICEOFF') return isCs ? pt.priceOffCs : pt.priceOffVal;
  return isCs ? pt.totalCs : pt.totalVal;
};

export const SsrVsNetInvoicedModal: React.FC<SsrVsNetInvoicedModalProps> = ({
  isOpen,
  onClose,
  ssrDailyTrend,
  ssrDailyByBranch,
  dailyNetInvoicedAll,
  dailyNetInvByBranch,
  selectedBranch,
  hideValuation
}) => {
  const [mode, setMode] = useState<CompareMode>('cumulative');
  const [pillar, setPillar] = useState<PillarFilter>('ALL');
  const [unit, setUnit] = useState<UnitMode>('cs');
  const [modalBranch, setModalBranch] = useState<string>(selectedBranch || 'all');

  useEffect(() => {
    if (isOpen) {
      setModalBranch(selectedBranch || 'all');
    }
  }, [isOpen, selectedBranch]);

  const effectiveUnit: UnitMode = hideValuation ? 'cs' : unit;

  const availableBranches = useMemo(() => {
    const s = new Set<string>();
    Object.keys(ssrDailyByBranch || {}).forEach(b => s.add(b));
    Object.keys(dailyNetInvByBranch || {}).forEach(b => s.add(b));
    return Array.from(s).sort();
  }, [ssrDailyByBranch, dailyNetInvByBranch]);

  // Check if per-branch daily SSR exists for the currently chosen modal branch
  const useBranchScopedSsr = useMemo(() => {
    if (modalBranch === 'all' || !ssrDailyByBranch?.[modalBranch]) return false;
    return Object.keys(ssrDailyByBranch[modalBranch]).length >= 1;
  }, [modalBranch, ssrDailyByBranch]);

  const effectiveNetInvSeries: TmoDailyNetInvPoint[] = useMemo(() => {
    if (useBranchScopedSsr && dailyNetInvByBranch?.[modalBranch]) {
      const dict = dailyNetInvByBranch[modalBranch];
      return Object.keys(dict)
        .sort((a, b) => a.localeCompare(b))
        .map(date => {
          const arr = dict[date] || [0, 0, 0, 0, 0, 0, 0, 0];
          const promoCs = Number(arr[0]) || 0;
          const promoVal = Number(arr[1]) || 0;
          const npdCs = Number(arr[2]) || 0;
          const npdVal = Number(arr[3]) || 0;
          const tdCs = Number(arr[4]) || 0;
          const tdVal = Number(arr[5]) || 0;
          const priceOffCs = Number(arr[6]) || 0;
          const priceOffVal = Number(arr[7]) || 0;
          return {
            date,
            label: date.length >= 10 ? date.slice(5) : date,
            promoCs, promoVal, npdCs, npdVal, tdCs, tdVal, priceOffCs, priceOffVal,
            totalCs: promoCs + npdCs + tdCs + priceOffCs,
            totalVal: promoVal + npdVal + tdVal + priceOffVal,
            cumPromoCs: 0, cumPromoVal: 0, cumNpdCs: 0, cumNpdVal: 0,
            cumTdCs: 0, cumTdVal: 0, cumPriceOffCs: 0, cumPriceOffVal: 0,
            cumTotalCs: 0, cumTotalVal: 0
          };
        });
    }
    return dailyNetInvoicedAll;
  }, [useBranchScopedSsr, modalBranch, dailyNetInvByBranch, dailyNetInvoicedAll]);

  // Align SSR snapshot dates with Net Invoiced, rolling weekend/in-between invoice dates into the next SSR snapshot
  const alignedData: AlignedPoint[] = useMemo(() => {
    const ssrPoints: Array<{ date: string; label: string; value: number }> = useBranchScopedSsr
      ? Object.entries(ssrDailyByBranch![modalBranch])
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, tuple]) => ({
            date,
            label: date.length >= 10 ? date.slice(5) : date,
            value: pickTupleMetric(tuple, pillar, effectiveUnit)
          }))
      : ssrDailyTrend.map(pt => ({
          date: pt.date,
          label: pt.label,
          value: pickSsrMetric(pt, pillar, effectiveUnit)
        }));

    if (ssrPoints.length === 0) return [];

    const sortedNetInv = [...effectiveNetInvSeries].sort((a, b) => a.date.localeCompare(b.date));
    const bomSsr = ssrPoints[0].value;
    let runningNetInv = 0;

    return ssrPoints.map((ssrPt, idx) => {
      const prevDate = idx > 0 ? ssrPoints[idx - 1].date : null;
      const prevSsr = idx > 0 ? ssrPoints[idx - 1].value : null;

      // Gather invoices belonging to this SSR window:
      // Baseline (idx === 0): all invoices up to & including ssrPoints[0].date
      // Subsequent (idx > 0): all invoices strictly after prevDate and up to & including ssrPt.date
      const rolledEntries = sortedNetInv.filter(ni =>
        prevDate === null ? ni.date <= ssrPt.date : (ni.date > prevDate && ni.date <= ssrPt.date)
      );

      const periodNetInv = rolledEntries.reduce((sum, ni) => sum + pickNetInvMetric(ni, pillar, effectiveUnit), 0);
      runningNetInv += periodNetInv;

      const ssrDepletionCum = bomSsr - ssrPt.value;
      const ssrDropDaily = prevSsr !== null ? (prevSsr - ssrPt.value) : 0;
      const varianceCum = (ssrPt.value + runningNetInv) - bomSsr;
      const varianceDaily = prevSsr !== null ? ((ssrPt.value + periodNetInv) - prevSsr) : 0;

      let rolledRange = ssrPt.label;
      if (rolledEntries.length > 1) {
        rolledRange = `${rolledEntries[0].label}–${rolledEntries[rolledEntries.length - 1].label}`;
      } else if (rolledEntries.length === 1 && rolledEntries[0].date !== ssrPt.date) {
        rolledRange = `${rolledEntries[0].label} → ${ssrPt.label}`;
      }

      return {
        date: ssrPt.date,
        label: ssrPt.label,
        rolledRange,
        rolledDaysCount: rolledEntries.length,
        ssrStock: Math.round(ssrPt.value * 100) / 100,
        prevSsrStock: prevSsr !== null ? Math.round(prevSsr * 100) / 100 : null,
        ssrDepletionCum: Math.round(ssrDepletionCum * 100) / 100,
        ssrDropDaily: Math.round(ssrDropDaily * 100) / 100,
        netInvCum: Math.round(runningNetInv * 100) / 100,
        netInvPeriod: Math.round(periodNetInv * 100) / 100,
        varianceCum: Math.round(varianceCum * 100) / 100,
        varianceDaily: Math.round(varianceDaily * 100) / 100,
        isBaseline: idx === 0
      };
    });
  }, [ssrDailyTrend, ssrDailyByBranch, useBranchScopedSsr, modalBranch, effectiveNetInvSeries, pillar, effectiveUnit]);

  const hasNetInvData = effectiveNetInvSeries.length > 0;
  const firstPoint = alignedData[0];
  const latestPoint = alignedData[alignedData.length - 1];

  // Check if there are invoices dated after the latest SSR snapshot
  const postSsrInvoices = useMemo(() => {
    if (!latestPoint || effectiveNetInvSeries.length === 0) return 0;
    return effectiveNetInvSeries
      .filter(ni => ni.date > latestPoint.date)
      .reduce((sum, ni) => sum + pickNetInvMetric(ni, pillar, effectiveUnit), 0);
  }, [latestPoint, effectiveNetInvSeries, pillar, effectiveUnit]);

  const fmtVal = (val: number) => effectiveUnit === 'val' ? formatPeso(val) : formatCs(val);
  const fmtAxis = (val: number) => effectiveUnit === 'val' ? formatCompactPeso(val) : Number(val).toLocaleString();
  const fmtSigned = (val: number) => {
    const sign = val > 0 ? '+' : '';
    return `${sign}${fmtVal(val)}`;
  };

  const balancedThreshold = effectiveUnit === 'val' ? 500 : 1;

  const getStatusMeta = (variance: number, isBaseline: boolean) => {
    if (isBaseline) {
      return { label: 'Baseline', bg: 'rgba(148,163,184,0.14)', color: '#94a3b8' };
    }
    if (Math.abs(variance) <= balancedThreshold) {
      return { label: 'Balanced', bg: 'rgba(59,130,246,0.16)', color: '#60a5fa' };
    }
    if (variance > 0) {
      return { label: 'Restock / Inflow', bg: 'rgba(16,185,129,0.16)', color: '#34d399' };
    }
    return { label: 'Unbilled / Drop', bg: 'rgba(239,68,68,0.16)', color: '#f87171' };
  };

  const sellThroughPct = useMemo(() => {
    if (!firstPoint || !latestPoint) return 0;
    const denom = firstPoint.ssrStock > 0
      ? firstPoint.ssrStock + Math.max(0, latestPoint.varianceCum)
      : (latestPoint.ssrStock + latestPoint.netInvCum);
    return denom > 0 ? Math.min(100, (latestPoint.netInvCum / denom) * 100) : 0;
  }, [firstPoint, latestPoint]);

  const activePillarColor = PILLARS.find(p => p.id === pillar)?.color || '#3b82f6';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="SSR Stock Depletion vs. MTD Net Invoiced"
      maxWidth="1040px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Controls Toolbar */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px 12px',
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid var(--border)',
          borderRadius: '10px'
        }}>
          {/* Mode Toggle */}
          <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.3)', borderRadius: '8px', padding: '3px', border: '1px solid var(--border)' }}>
            {([
              { id: 'cumulative', label: 'Cumulative MTD' },
              { id: 'daily', label: 'Daily Movement' }
            ] as const).map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: mode === m.id ? 600 : 500,
                  background: mode === m.id ? 'var(--accent-primary)' : 'transparent',
                  color: mode === m.id ? '#fff' : 'var(--text-muted)',
                  transition: 'all 0.15s'
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Pillar Filter */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            {PILLARS.map(p => {
              const active = pillar === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPillar(p.id)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: '16px',
                    fontSize: '11.5px',
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: active ? p.color : 'var(--border)',
                    background: active ? `${p.color}26` : 'rgba(0,0,0,0.2)',
                    color: active ? '#fff' : 'var(--text-muted)',
                    transition: 'all 0.15s'
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Unit Toggle & Branch Scope Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {!hideValuation && (
              <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.3)', borderRadius: '8px', padding: '3px', border: '1px solid var(--border)' }}>
                {([
                  { id: 'cs', label: 'Cases' },
                  { id: 'val', label: 'Value (₱)' }
                ] as const).map(u => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setUnit(u.id)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '11.5px',
                      fontWeight: effectiveUnit === u.id ? 600 : 500,
                      background: effectiveUnit === u.id ? 'rgba(59,130,246,0.28)' : 'transparent',
                      color: effectiveUnit === u.id ? '#fff' : 'var(--text-muted)'
                    }}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.3)', borderRadius: '8px', padding: '3px', border: '1px solid var(--border)' }}>
              {['all', ...availableBranches].map(br => {
                const active = modalBranch === br;
                return (
                  <button
                    key={br}
                    type="button"
                    onClick={() => setModalBranch(br)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '11px',
                      fontWeight: active ? 600 : 500,
                      background: active ? 'rgba(59,130,246,0.28)' : 'transparent',
                      color: active ? '#fff' : 'var(--text-muted)'
                    }}
                  >
                    {br === 'all' ? 'All' : br}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Helpful Banner if Net Invoiced hasn't been re-uploaded yet */}
        {!hasNetInvData && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            padding: '10px 14px', borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            fontSize: '12.5px', color: '#fcd34d'
          }}>
            <Info size={16} style={{ flexShrink: 0 }} />
            <span>
              Daily Net Invoiced breakdown isn&apos;t populated yet for this month. Re-upload your latest <strong>Net Invoiced</strong> file once in <strong>Data Management → Transactional Data</strong> to populate all daily invoice curves automatically.
            </span>
          </div>
        )}

        {/* Branch partial history note */}
        {modalBranch !== 'all' && alignedData.length > 0 && alignedData.length < ssrDailyTrend.length && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '8px 12px', borderRadius: '8px',
            background: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.28)',
            fontSize: '12px', color: '#93c5fd'
          }}>
            <Layers size={14} style={{ flexShrink: 0 }} />
            <span>
              <strong>{modalBranch}</strong> currently has <strong>{alignedData.length} of {ssrDailyTrend.length}</strong> SSR dates (BOM + branch-tracked uploads). Switch to <strong>All</strong> above to view all {ssrDailyTrend.length} daily points, or re-upload earlier SSR files to backfill {modalBranch}&apos;s mid-month days.
            </span>
          </div>
        )}

        {/* KPI Summary Strip */}
        {firstPoint && latestPoint && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '13px 15px', background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border)', borderLeft: '3px solid #94a3b8', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                Starting SSR ({firstPoint.label})
              </div>
              <div style={{ fontSize: '19px', fontWeight: 700, marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtVal(firstPoint.ssrStock)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                Baseline across {alignedData.length} SSR snapshot{alignedData.length === 1 ? '' : 's'}
              </div>
            </div>

            <div style={{ padding: '13px 15px', background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border)', borderLeft: '3px solid #f59e0b', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                Latest SSR ({latestPoint.label})
              </div>
              <div style={{ fontSize: '19px', fontWeight: 700, color: '#fbbf24', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtVal(latestPoint.ssrStock)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                SSR Depletion:{' '}
                <strong style={{ color: latestPoint.ssrDepletionCum >= 0 ? '#fbbf24' : '#34d399' }}>
                  {latestPoint.ssrDepletionCum >= 0 ? `−${fmtVal(latestPoint.ssrDepletionCum)}` : `+${fmtVal(Math.abs(latestPoint.ssrDepletionCum))} net gain`}
                </strong>
              </div>
            </div>

            <div style={{ padding: '13px 15px', background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border)', borderLeft: `3px solid ${activePillarColor}`, borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                MTD Net Invoiced (thru {latestPoint.label})
              </div>
              <div style={{ fontSize: '19px', fontWeight: 700, color: '#60a5fa', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtVal(latestPoint.netInvCum)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                Sell-Through: <strong style={{ color: '#34d399' }}>{sellThroughPct.toFixed(1)}%</strong>
                {postSsrInvoices > 0 && ` · +${fmtVal(postSsrInvoices)} after ${latestPoint.label}`}
              </div>
            </div>

            <div style={{
              padding: '13px 15px',
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid var(--border)',
              borderLeft: `3px solid ${latestPoint.varianceCum > balancedThreshold ? '#10b981' : latestPoint.varianceCum < -balancedThreshold ? '#ef4444' : '#3b82f6'}`,
              borderRadius: '10px'
            }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Scale size={12} /> Net Variance / Implied Restock
              </div>
              <div style={{
                fontSize: '19px', fontWeight: 700, marginTop: '4px', fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex', alignItems: 'center', gap: '4px',
                color: latestPoint.varianceCum > balancedThreshold ? '#34d399' : latestPoint.varianceCum < -balancedThreshold ? '#f87171' : '#60a5fa'
              }}>
                {latestPoint.varianceCum > balancedThreshold ? <TrendingUp size={16} /> : latestPoint.varianceCum < -balancedThreshold ? <TrendingDown size={16} /> : <Minus size={16} />}
                {fmtSigned(latestPoint.varianceCum)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                {latestPoint.varianceCum > balancedThreshold
                  ? 'Implied mid-month restock / transfer in'
                  : latestPoint.varianceCum < -balancedThreshold
                    ? 'SSR dropped more than invoiced (check unbilled/adj)'
                    : 'SSR depletion matches Net Invoiced'}
              </div>
            </div>
          </div>
        )}

        {/* Dual-Curve Comparison Chart */}
        <div style={{
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          padding: '16px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                {mode === 'cumulative'
                  ? `Cumulative MTD Net Invoiced vs. SSR Depletion (${effectiveUnit === 'val' ? '₱' : 'Cases'})`
                  : `Period Net Invoiced vs. Day-to-Day SSR Drop (${effectiveUnit === 'val' ? '₱' : 'Cases'})`}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {mode === 'cumulative'
                  ? 'Formula: Variance = (Current SSR + MTD Net Invoiced) − BOM SSR. Positive bars indicate restocks; negative bars indicate extra stock drop.'
                  : 'Weekend/gap invoices are rolled into the next SSR snapshot date so period sales align 1-to-1 with SSR stock changes.'}
              </div>
            </div>
          </div>

          {alignedData.length === 0 ? (
            <div style={{ height: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '0 16px' }}>
              Upload BOM &amp; Daily SSR in Data Management → Transactional Data to compare against Net Invoiced.
            </div>
          ) : mode === 'daily' && alignedData.length < 2 ? (
            <div style={{ height: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '0 16px' }}>
              Daily Movement needs at least 2 SSR snapshot dates{modalBranch !== 'all' ? ` for ${modalBranch}` : ''}. Switch to <strong>Cumulative MTD</strong> or <strong>All</strong> branches above.
            </div>
          ) : (
            <div style={{ width: '100%', height: '280px' }}>
              <ResponsiveContainer>
                <ComposedChart data={mode === 'daily' ? alignedData.slice(1) : alignedData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={fmtAxis} />
                  <ReferenceLine y={0} stroke="rgba(148,163,184,0.4)" strokeDasharray="4 4" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as AlignedPoint;
                      const v = mode === 'cumulative' ? pt.varianceCum : pt.varianceDaily;
                      const status = getStatusMeta(v, pt.isBaseline);
                      return (
                        <div style={{
                          background: '#0b1220',
                          border: '1px solid #334155',
                          borderRadius: '10px',
                          padding: '10px 12px',
                          fontSize: '12px',
                          minWidth: '230px',
                          boxShadow: '0 10px 25px rgba(0,0,0,0.45)'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                            <strong style={{ color: '#fff', fontSize: '12.5px' }}>{pt.date}</strong>
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '8px', background: status.bg, color: status.color }}>
                              {status.label}
                            </span>
                          </div>
                          {pt.rolledDaysCount > 1 && (
                            <div style={{ fontSize: '11px', color: '#93c5fd', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <CalendarRange size={11} /> Rolled {pt.rolledDaysCount} invoice days ({pt.rolledRange})
                            </div>
                          )}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontVariantNumeric: 'tabular-nums' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                              <span style={{ color: '#94a3b8' }}>SSR Stock:</span>
                              <strong style={{ color: '#e2e8f0' }}>{fmtVal(pt.ssrStock)}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                              <span style={{ color: '#fbbf24' }}>{mode === 'cumulative' ? 'SSR Depletion (vs BOM):' : 'SSR Drop (Period):'}</span>
                              <strong style={{ color: '#fbbf24' }}>
                                {fmtVal(mode === 'cumulative' ? pt.ssrDepletionCum : pt.ssrDropDaily)}
                              </strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                              <span style={{ color: '#60a5fa' }}>{mode === 'cumulative' ? 'MTD Net Invoiced:' : 'Period Net Invoiced:'}</span>
                              <strong style={{ color: '#60a5fa' }}>
                                {fmtVal(mode === 'cumulative' ? pt.netInvCum : pt.netInvPeriod)}
                              </strong>
                            </div>
                            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: '4px', paddingTop: '5px', display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                              <span style={{ color: '#cbd5e1', fontWeight: 600 }}>Variance / Restock:</span>
                              <strong style={{ color: v > balancedThreshold ? '#34d399' : v < -balancedThreshold ? '#f87171' : '#60a5fa' }}>
                                {fmtSigned(v)}
                              </strong>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />

                  {mode === 'cumulative' ? (
                    <>
                      <Bar dataKey="varianceCum" name="Variance / Implied Restock" barSize={16} radius={[3, 3, 0, 0]} fill="#10b981">
                        {alignedData.map((entry, index) => (
                          <Cell
                            key={`var-${index}`}
                            fill={entry.varianceCum >= 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}
                            stroke={entry.varianceCum >= 0 ? '#10b981' : '#ef4444'}
                            strokeWidth={1}
                          />
                        ))}
                      </Bar>
                      <Area
                        type="monotone"
                        dataKey="netInvCum"
                        name="MTD Net Invoiced"
                        stroke="#3b82f6"
                        fill="rgba(59, 130, 246, 0.18)"
                        strokeWidth={2.5}
                        dot={{ r: 3.5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="ssrDepletionCum"
                        name="SSR Depletion (BOM − SSR)"
                        stroke="#f59e0b"
                        strokeWidth={2.5}
                        dot={{ r: 3.5 }}
                      />
                    </>
                  ) : (
                    <>
                      <Bar dataKey="netInvPeriod" name="Net Invoiced (Period)" fill="#3b82f6" barSize={16} radius={[3, 3, 0, 0]} />
                      <Bar dataKey="ssrDropDaily" name="SSR Stock Drop" fill="#f59e0b" barSize={16} radius={[3, 3, 0, 0]} />
                      <Line
                        type="monotone"
                        dataKey="varianceDaily"
                        name="Period Variance / Restock"
                        stroke="#10b981"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                        dot={{ r: 3.5, fill: '#10b981' }}
                      />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Day-by-Day Reconciliation Table */}
        <div style={{
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
              Day-by-Day SSR vs. Net Invoiced Reconciliation
            </span>
            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              Showing latest first · {alignedData.length} SSR date{alignedData.length === 1 ? '' : 's'}
            </span>
          </div>

          <div style={{ maxHeight: '250px', overflowY: 'auto', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 600 }}>SSR Date</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>SSR Stock</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>
                    {mode === 'cumulative' ? 'SSR Depletion' : 'SSR Change'}
                  </th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>
                    {mode === 'cumulative' ? 'MTD Net Invoiced' : 'Period Net Inv.'}
                  </th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>
                    {mode === 'cumulative' ? 'Cumulative Variance' : 'Period Variance'}
                  </th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {[...alignedData].reverse().map((row, idx) => {
                  const variance = mode === 'cumulative' ? row.varianceCum : row.varianceDaily;
                  const status = getStatusMeta(variance, row.isBaseline);
                  const ssrDelta = mode === 'cumulative' ? row.ssrDepletionCum : row.ssrDropDaily;
                  const niVal = mode === 'cumulative' ? row.netInvCum : row.netInvPeriod;
                  return (
                    <tr
                      key={row.date}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)',
                        fontVariantNumeric: 'tabular-nums'
                      }}
                    >
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{row.date}</span>
                        {!row.isBaseline && row.rolledDaysCount > 1 && (
                          <span
                            title={`Rolled ${row.rolledDaysCount} invoice dates (${row.rolledRange}) into this SSR snapshot`}
                            style={{
                              marginLeft: '6px',
                              fontSize: '10px',
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: '8px',
                              background: 'rgba(59,130,246,0.16)',
                              color: '#93c5fd'
                            }}
                          >
                            {row.rolledRange}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>{fmtVal(row.ssrStock)}</td>
                      <td style={{ padding: '9px 12px', textAlign: 'right', color: row.isBaseline ? 'var(--text-muted)' : (ssrDelta >= 0 ? '#fbbf24' : '#34d399') }}>
                        {row.isBaseline
                          ? '—'
                          : ssrDelta > 0
                            ? `−${fmtVal(ssrDelta)}`
                            : ssrDelta < 0
                              ? `+${fmtVal(Math.abs(ssrDelta))}`
                              : fmtVal(0)}
                      </td>
                      <td style={{ padding: '9px 12px', textAlign: 'right', color: '#60a5fa', fontWeight: 600 }}>
                        {fmtVal(niVal)}
                      </td>
                      <td style={{
                        padding: '9px 12px',
                        textAlign: 'right',
                        fontWeight: 700,
                        color: row.isBaseline
                          ? 'var(--text-muted)'
                          : variance > balancedThreshold
                            ? '#34d399'
                            : variance < -balancedThreshold
                              ? '#f87171'
                              : '#60a5fa'
                      }}>
                        {row.isBaseline ? '—' : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                            {variance > balancedThreshold && <ArrowUpRight size={13} />}
                            {variance < -balancedThreshold && <ArrowDownRight size={13} />}
                            {fmtSigned(variance)}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '9px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <span style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '10px',
                          background: status.bg,
                          color: status.color
                        }}>
                          {status.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {alignedData.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No SSR snapshot data available for this month.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: 'var(--text-muted)' }}>
          <span>SSR snapshots track warehouse On Hand + Allocated; positive variance indicates mid-month restocks or branch transfers in.</span>
          <button
            type="button"
            onClick={onClose}
            className="btn"
            style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', padding: '6px 16px', fontSize: '12.5px', minHeight: '34px' }}
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
};

