import React, { useState, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
  ScatterChart, Scatter, ZAxis, ReferenceLine
} from 'recharts';
import {
  Target, PhilippinePeso, Users, Box, Download, TrendingUp, Repeat,
  AlertTriangle, RotateCcw, MapPin, Store, Layers, Crosshair, Search,
  Table2, LayoutGrid, ArrowUpDown, Eye, X, BarChart2
} from 'lucide-react';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { useAuth } from '../../contexts/AuthContext';
import { useDashboardData } from '../../hooks/useDashboardData';
import { useTeams } from '../../hooks/useTeams';
import { exportSalesToExcel } from '../../utils/excelExport';
import { getSellingDaysPacing, getPaceStatus } from '../../utils/dateUtils';
import { BiKpiCard } from '../../components/bi/BiKpiCard';
import { PacingBanner } from '../../components/bi/PacingBanner';
import { SalesmanDrilldownModal } from '../../components/bi/SalesmanDrilldownModal';
import {
  formatPeso, formatCompactPeso, computeMomDelta, formatMonthShort
} from '../../components/bi/biFormatters';

type SortKey = 'sttPct' | 'mtdSales' | 'ubaPct' | 'vd30Pct' | 'mtdVolume' | 'bsrPct';

const Sales: React.FC = () => {
  const { role, selectedMonth } = useAuth();
  const availableTeams = useTeams();
  const [selectedTeam, setSelectedTeam] = useState('all');
  const { loading, data } = useDashboardData(selectedTeam);

  // Interactive chart & table states
  const [rollupMode, setRollupMode] = useState<'team' | 'supervisor'>('team');
  const [geoShowAll, setGeoShowAll] = useState(false);
  const [channelShowAll, setChannelShowAll] = useState(false);
  const [categoryShowAll, setCategoryShowAll] = useState(false);

  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 900 ? 'cards' : 'table'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Ex-Truck' | 'Booking'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'on_pace' | 'watch' | 'at_risk'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('sttPct');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedSalesmanModal, setSelectedSalesmanModal] = useState<any>(null);

  const pacing = useMemo(
    () => getSellingDaysPacing(data.cobDate, selectedMonth, data.weekMapping),
    [data.cobDate, selectedMonth, data.weekMapping]
  );

  // Enrich scoped salesmen with computed BI KPIs
  const enrichedSalesmen = useMemo(() => {
    const baseList = data.scopedSalesmen.length > 0 ? data.scopedSalesmen : data.salesmen;
    return baseList.map(s => {
      const sttPct = s.target > 0 ? (s.mtdSales / s.target) * 100 : 0;
      const ubaPct = s.ubaTarget > 0 ? (s.uba / s.ubaTarget) * 100 : 0;
      const vd30Pct = s.vd30Target > 0 ? (s.vd30 / s.vd30Target) * 100 : 0;
      const bsrPct = (s.mtdSales + (s.bsr || 0)) > 0
        ? ((s.bsr || 0) / (s.mtdSales + (s.bsr || 0))) * 100
        : 0;
      const pace = getPaceStatus(sttPct, pacing.timeGonePct);
      const effectiveDrops = s.dropCount > 0 ? s.dropCount : (s.uba || 0);
      const dropSize = effectiveDrops > 0 ? s.mtdSales / effectiveDrops : 0;
      const casesPerDrop = effectiveDrops > 0 ? (s.mtdVolume || 0) / effectiveDrops : 0;
      return {
        ...s,
        sttPct,
        ubaPct,
        vd30Pct,
        bsrPct,
        pace,
        dropSize,
        casesPerDrop,
        effectiveDrops
      };
    });
  }, [data.scopedSalesmen, data.salesmen, pacing.timeGonePct]);

  // Quadrant scatter data (active reps with targets)
  const { quadrantPoints, quadrantCounts } = useMemo(() => {
    const tGone = pacing.timeGonePct;
    const counts = { star: 0, highVal: 0, highCov: 0, atRisk: 0 };
    const pts = enrichedSalesmen
      .filter(s => s.target > 0 || s.ubaTarget > 0)
      .map(s => {
        const sttOk = s.sttPct >= tGone;
        const ubaOk = s.ubaPct >= tGone;
        let quadrant: 'star' | 'highVal' | 'highCov' | 'atRisk' = 'atRisk';
        let color = '#ef4444';
        if (sttOk && ubaOk) { quadrant = 'star'; color = '#10b981'; counts.star++; }
        else if (sttOk && !ubaOk) { quadrant = 'highVal'; color = '#3b82f6'; counts.highVal++; }
        else if (!sttOk && ubaOk) { quadrant = 'highCov'; color = '#f59e0b'; counts.highCov++; }
        else { quadrant = 'atRisk'; color = '#ef4444'; counts.atRisk++; }

        return {
          ...s,
          x: Math.min(Math.round(s.ubaPct * 10) / 10, 150),
          y: Math.min(Math.round(s.sttPct * 10) / 10, 150),
          z: Math.max(s.mtdSales, 10000),
          quadrant,
          color
        };
      });
    return { quadrantPoints: pts, quadrantCounts: counts };
  }, [enrichedSalesmen, pacing.timeGonePct]);

  // Filtered & sorted salesmen for table/cards
  const filteredSalesmen = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedSalesmen
      .filter(s => {
        if (q && !s.name.toLowerCase().includes(q) && !String(s.id).toLowerCase().includes(q) && !(s.team || '').toLowerCase().includes(q)) {
          return false;
        }
        if (typeFilter !== 'all' && s.type !== typeFilter) return false;
        if (statusFilter !== 'all') {
          if (statusFilter === 'on_pace' && !(s.pace.status === 'on_pace' || s.pace.status === 'achieved')) return false;
          if (statusFilter === 'watch' && s.pace.status !== 'watch') return false;
          if (statusFilter === 'at_risk' && s.pace.status !== 'at_risk') return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = (a[sortBy] || 0) - (b[sortBy] || 0);
        return sortDir === 'desc' ? -diff : diff;
      });
  }, [enrichedSalesmen, searchQuery, typeFilter, statusFilter, sortBy, sortDir]);

  // Geo / Channel / Category datasets with % share
  const geoChartData = useMemo(() => {
    const src = data.allGeo.length > 0 ? data.allGeo : data.geo;
    const total = src.reduce((sum, g) => sum + (g.value || 0), 0);
    const list = geoShowAll ? src.slice(0, 30) : src.slice(0, 10);
    return list.map(item => ({
      ...item,
      share: total > 0 ? (item.value / total) * 100 : 0
    }));
  }, [data.allGeo, data.geo, geoShowAll]);

  const channelChartData = useMemo(() => {
    const total = data.channels.reduce((sum, c) => sum + (c.value || 0), 0);
    const list = channelShowAll ? data.channels : data.channels.slice(0, 10);
    return list.map(item => ({
      ...item,
      share: total > 0 ? (item.value / total) * 100 : 0
    }));
  }, [data.channels, channelShowAll]);

  const categoryChartData = useMemo(() => {
    const total = data.categories.reduce((sum, c) => sum + (c.value || 0), 0);
    const list = categoryShowAll ? data.categories : data.categories.slice(0, 10);
    return list.map(item => ({
      ...item,
      share: total > 0 ? (item.value / total) * 100 : 0
    }));
  }, [data.categories, categoryShowAll]);

  // Separated Avg Drop Size for Ex-Truck vs Booking (STT / Drops)
  const dropSizeByModel = useMemo(() => {
    const acc = {
      exTruck: { sales: 0, vol: 0, drops: 0, exact: false, count: 0 },
      booking: { sales: 0, vol: 0, drops: 0, exact: false, count: 0 },
      overall: { sales: 0, vol: 0, drops: 0, exact: false }
    };
    enrichedSalesmen.forEach(s => {
      const sales = s.mtdSales || 0;
      const vol = s.mtdVolume || 0;
      const drops = s.effectiveDrops || 0;
      acc.overall.sales += sales;
      acc.overall.vol += vol;
      acc.overall.drops += drops;
      if (s.isExactDrops) acc.overall.exact = true;

      if (s.type === 'Ex-Truck') {
        acc.exTruck.sales += sales;
        acc.exTruck.vol += vol;
        acc.exTruck.drops += drops;
        acc.exTruck.count += 1;
        if (s.isExactDrops) acc.exTruck.exact = true;
      } else if (s.type === 'Booking') {
        acc.booking.sales += sales;
        acc.booking.vol += vol;
        acc.booking.drops += drops;
        acc.booking.count += 1;
        if (s.isExactDrops) acc.booking.exact = true;
      }
    });
    return {
      exTruck: {
        avgDrop: acc.exTruck.drops > 0 ? acc.exTruck.sales / acc.exTruck.drops : 0,
        casesPerDrop: acc.exTruck.drops > 0 ? acc.exTruck.vol / acc.exTruck.drops : 0,
        drops: acc.exTruck.drops,
        hasReps: acc.exTruck.count > 0
      },
      booking: {
        avgDrop: acc.booking.drops > 0 ? acc.booking.sales / acc.booking.drops : 0,
        casesPerDrop: acc.booking.drops > 0 ? acc.booking.vol / acc.booking.drops : 0,
        drops: acc.booking.drops,
        hasReps: acc.booking.count > 0
      },
      overall: {
        avgDrop: acc.overall.drops > 0 ? acc.overall.sales / acc.overall.drops : 0,
        casesPerDrop: acc.overall.drops > 0 ? acc.overall.vol / acc.overall.drops : 0,
        exact: acc.overall.exact
      }
    };
  }, [enrichedSalesmen]);

  if (loading && data.salesmen.length === 0) {
    return <PageSkeleton />;
  }

  // Core KPI Calculations
  const sttPct = data.target > 0 ? (data.mtdSales / data.target) * 100 : 0;
  const ubaPct = data.ubaTarget > 0 ? (data.uba / data.ubaTarget) * 100 : 0;
  const sttPace = getPaceStatus(sttPct, pacing.timeGonePct);
  const ubaPace = getPaceStatus(ubaPct, pacing.timeGonePct);
  const strikeRate = data.cml > 0 ? (data.uba / data.cml) * 100 : 0;
  const avgValPerCase = data.mtdVolume > 0 ? data.mtdSales / data.mtdVolume : 0;

  const grossPlusReturns = data.mtdSales + data.bsr + data.gsr;
  const bsrPct = (data.mtdSales + data.bsr) > 0 ? (data.bsr / (data.mtdSales + data.bsr)) * 100 : 0;
  const gsrPct = grossPlusReturns > 0 ? (data.gsr / grossPlusReturns) * 100 : 0;
  const totalReturnsPct = grossPlusReturns > 0 ? ((data.bsr + data.gsr) / grossPlusReturns) * 100 : 0;
  const bsrColor = bsrPct <= 1.5 ? '#10b981' : bsrPct <= 3 ? '#f59e0b' : '#ef4444';

  const f1 = data.frequency?.f1 || 0;
  const f2 = data.frequency?.f2 || 0;
  const f3 = data.frequency?.f3 || 0;
  const f4 = data.frequency?.f4 || 0;
  const freqTotal = f1 + f2 + f3 + f4;

  const frequencyChartData = [
    { name: 'F1 (1 wk)', count: f1, color: '#64748b', share: freqTotal > 0 ? (f1 / freqTotal) * 100 : 0 },
    { name: 'F2 (2 wks)', count: f2, color: '#3b82f6', share: freqTotal > 0 ? (f2 / freqTotal) * 100 : 0 },
    { name: 'F3 (3 wks)', count: f3, color: '#10b981', share: freqTotal > 0 ? (f3 / freqTotal) * 100 : 0 },
    { name: 'F4 (4+ wks)', count: f4, color: '#a855f7', share: freqTotal > 0 ? (f4 / freqTotal) * 100 : 0 }
  ];

  // MoM Deltas
  const prevLabel = data.prevMonth ? formatMonthShort(data.prevMonth.monthKey) : undefined;
  const sttMom = computeMomDelta(data.mtdSales, data.prevMonth?.mtdSales);
  const ubaMom = computeMomDelta(data.uba, data.prevMonth?.uba);
  const volMom = computeMomDelta(data.mtdVolume, data.prevMonth?.mtdVolume);
  const bsrMom = computeMomDelta(data.bsr, data.prevMonth?.bsr);

  const canFilterTeams = (role === 'manager' || role === 'admin') && availableTeams.length > 0;
  const isManagement = role === 'admin' || role === 'manager' || role === 'supervisor';

  const handleSortToggle = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  const rollupData = rollupMode === 'team' && data.teamBreakdown.length > 0
    ? data.teamBreakdown.map(t => ({ label: t.team, target: t.target, actual: t.mtdSales, pct: t.sttPct, ubaPct: t.ubaPct, count: t.salesmenCount }))
    : data.supervisorBreakdown.map(s => ({ label: s.supervisor, target: s.target, actual: s.mtdSales, pct: s.sttPct, ubaPct: s.ubaPct, count: s.salesmenCount }));

  return (
    <div className="animate-fade-in">
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ fontSize: '12px', color: 'var(--accent-primary)', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '4px' }}>
            Commercial BI Suite
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '24px' }}>Sales Performance Analytics</h2>
            {selectedTeam !== 'all' && (
              <span
                className="bi-badge"
                style={{ color: '#60a5fa', background: 'rgba(59, 130, 246, 0.16)', border: '1px solid rgba(59, 130, 246, 0.4)' }}
              >
                Team: {selectedTeam}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
            {isManagement && (
              <button
                type="button"
                onClick={() => exportSalesToExcel(data.scopedSalesmen.length > 0 ? data.scopedSalesmen : data.salesmen, availableTeams, `Sales_Performance_${new Date().toISOString().split('T')[0]}.xlsx`)}
                className="active:scale-95"
                style={{
                  minHeight: '38px',
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px'
                }}
                title="Export Salesmen Data to Excel"
              >
                <Download size={15} /> Export Excel
              </button>
            )}
          </div>

          {canFilterTeams && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setSelectedTeam('all')}
                className={`filter-pill active:scale-95 ${selectedTeam === 'all' ? 'active' : ''}`}
                style={{ minHeight: '34px', padding: '5px 13px', fontSize: '12px' }}
              >
                All Teams
              </button>
              {availableTeams.map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedTeam(prev => (prev === t ? 'all' : t))}
                  className={`filter-pill active:scale-95 ${selectedTeam === t ? 'active' : ''}`}
                  style={{ minHeight: '34px', padding: '5px 13px', fontSize: '12px' }}
                >
                  {t}
                </button>
              ))}
              {selectedTeam !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedTeam('all')}
                  style={{
                    minHeight: '34px',
                    padding: '5px 10px',
                    borderRadius: '22px',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                    color: '#f87171',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <X size={13} /> Clear
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Executive Pacing & Run-Rate Strip */}
      <PacingBanner
        pacing={pacing}
        mtdSales={data.mtdSales}
        target={data.target}
        balance={data.balance}
        sttPct={sttPct}
        paceStatus={sttPace}
        cobDate={data.cobDate}
      />

      {/* Consolidated 8-Card KPI Command Grid (4x2 Desktop, Balanced 2-Col + Full-Width Rich Cards on Mobile) */}
      <div className="bi-kpi-grid-4">
        <BiKpiCard
          label="STT Net Value"
          value={formatPeso(data.mtdSales)}
          compactValue={formatCompactPeso(data.mtdSales)}
          fullValueTitle={`Actual: ${formatPeso(data.mtdSales)} | Target: ${formatPeso(data.target)} | Balance: ${formatPeso(data.balance)}`}
          subtitle={`Tgt ${formatCompactPeso(data.target)} • Bal ${formatCompactPeso(data.balance)}`}
          icon={<PhilippinePeso size={16} />}
          accentColor={sttPace.color}
          statusBadge={{
            text: `${sttPct.toFixed(1)}%`,
            color: sttPace.color,
            bg: sttPace.bg,
            border: sttPace.border
          }}
          progress={{
            pct: sttPct,
            paceMarkerPct: pacing.timeGonePct,
            barColor: sttPace.color
          }}
          momDelta={{ pct: sttMom, prevLabel }}
        />

        <BiKpiCard
          label="UBA Performance"
          value={data.uba.toLocaleString()}
          fullValueTitle={`Actual: ${data.uba.toLocaleString()} | Target: ${data.ubaTarget.toLocaleString()} | Balance: ${Math.max(data.ubaTarget - data.uba, 0).toLocaleString()}`}
          subtitle={`Tgt ${data.ubaTarget.toLocaleString()} • Bal ${Math.max(data.ubaTarget - data.uba, 0).toLocaleString()}`}
          icon={<Users size={16} />}
          accentColor={ubaPace.color}
          statusBadge={{
            text: `${ubaPct.toFixed(1)}%`,
            color: ubaPace.color,
            bg: ubaPace.bg,
            border: ubaPace.border
          }}
          progress={{
            pct: ubaPct,
            paceMarkerPct: pacing.timeGonePct,
            barColor: ubaPace.color
          }}
          momDelta={{ pct: ubaMom, prevLabel }}
        />

        <BiKpiCard
          label="Volume (Cases)"
          value={`${data.mtdVolume.toLocaleString(undefined, { maximumFractionDigits: 1 })} CS`}
          compactValue={`${data.mtdVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} CS`}
          subtitle={`Avg ${formatCompactPeso(avgValPerCase)} / case`}
          icon={<Box size={16} />}
          accentColor="#38bdf8"
          momDelta={{ pct: volMom, prevLabel }}
        />

        {/* Separated Ex-Truck vs Booking Avg Drop Size BI Card (Full 2-col on mobile, 1-col on desktop) */}
        <div
          className="bi-panel interactive bi-kpi-span-mobile-2"
          style={{
            padding: '14px',
            minHeight: '126px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            borderTop: '2px solid #8b5cf6'
          }}
          title={
            dropSizeByModel.overall.exact
              ? 'Exact Avg Drop Size = STT Net Value ÷ Unique Invoice / Customer-Date Drops'
              : 'Estimated Avg Drop Size = STT Net Value ÷ Buying Occasions (F1×1 + F2×2 + F3×3 + F4×4). Re-upload Net Invoiced for exact invoice drops.'
          }
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                Avg Drop Size
              </span>
              <span
                className="bi-badge"
                style={{
                  color: dropSizeByModel.overall.exact ? '#34d399' : '#c084fc',
                  background: dropSizeByModel.overall.exact ? 'rgba(16, 185, 129, 0.14)' : 'rgba(139, 92, 246, 0.16)',
                  border: `1px solid ${dropSizeByModel.overall.exact ? 'rgba(16, 185, 129, 0.35)' : 'rgba(139, 92, 246, 0.35)'}`
                }}
              >
                {dropSizeByModel.overall.exact ? 'Exact' : 'Est.'}
              </span>
            </div>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: 'rgba(139, 92, 246, 0.14)',
                border: '1px solid rgba(139, 92, 246, 0.3)',
                color: '#a78bfa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <TrendingUp size={16} />
            </div>
          </div>

          {dropSizeByModel.exTruck.hasReps && dropSizeByModel.booking.hasReps ? (
            <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', marginTop: 'auto' }}>
              <div style={{ background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.22)', borderRadius: '8px', padding: '7px 9px' }}>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Ex-Truck</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.2, marginTop: '2px' }} title={formatPeso(dropSizeByModel.exTruck.avgDrop)}>
                  {formatCompactPeso(dropSizeByModel.exTruck.avgDrop)}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>
                  {dropSizeByModel.exTruck.casesPerDrop.toFixed(1)} CS/drop
                </div>
              </div>
              <div style={{ background: 'rgba(52, 211, 153, 0.08)', border: '1px solid rgba(52, 211, 153, 0.22)', borderRadius: '8px', padding: '7px 9px' }}>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Booking</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.2, marginTop: '2px' }} title={formatPeso(dropSizeByModel.booking.avgDrop)}>
                  {formatCompactPeso(dropSizeByModel.booking.avgDrop)}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>
                  {dropSizeByModel.booking.casesPerDrop.toFixed(1)} CS/drop
                </div>
              </div>
            </div>
          ) : (
            <div className="tabular-nums" style={{ marginTop: 'auto' }}>
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.15, marginBottom: '4px' }}>
                {formatCompactPeso(dropSizeByModel.overall.avgDrop)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {dropSizeByModel.exTruck.hasReps ? 'Ex-Truck' : dropSizeByModel.booking.hasReps ? 'Booking' : 'Overall'} • {dropSizeByModel.overall.casesPerDrop.toFixed(1)} CS/drop
              </div>
            </div>
          )}
        </div>

        <BiKpiCard
          label="CML Strike Rate"
          value={`${strikeRate.toFixed(1)}%`}
          subtitle={`CML ${data.cml.toLocaleString()} • Non-Buying ${Math.max(data.cml - data.uba, 0).toLocaleString()}`}
          icon={<Target size={16} />}
          accentColor="#3b82f6"
          progress={{
            pct: strikeRate,
            barColor: '#3b82f6'
          }}
        />

        {/* Buying Frequency Rate Card: F1-F4 counts & percentage each (Full 2-col on mobile, 1-col on desktop) */}
        <div
          className="bi-panel interactive bi-kpi-span-mobile-2"
          style={{
            padding: '14px',
            minHeight: '126px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            borderTop: '2px solid #a855f7'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Buying Frequency Rate
            </span>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: 'rgba(168, 85, 247, 0.14)',
                border: '1px solid rgba(168, 85, 247, 0.3)',
                color: '#c084fc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <Repeat size={16} />
            </div>
          </div>

          <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px', marginBottom: '8px' }}>
            {([
              { key: 'F1', val: f1, color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.08)', border: 'rgba(148, 163, 184, 0.2)' },
              { key: 'F2', val: f2, color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.08)', border: 'rgba(59, 130, 246, 0.22)' },
              { key: 'F3', val: f3, color: '#34d399', bg: 'rgba(16, 185, 129, 0.08)', border: 'rgba(16, 185, 129, 0.22)' },
              { key: 'F4', val: f4, color: '#c084fc', bg: 'rgba(168, 85, 247, 0.08)', border: 'rgba(168, 85, 247, 0.22)' }
            ]).map(item => {
              const pct = freqTotal > 0 ? (item.val / freqTotal) * 100 : 0;
              return (
                <div
                  key={item.key}
                  title={`${item.key}: ${item.val.toLocaleString()} accounts (${pct.toFixed(1)}%)`}
                  style={{
                    background: item.bg,
                    border: `1px solid ${item.border}`,
                    borderRadius: '7px',
                    padding: '5px 4px',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: '10px', fontWeight: 700, color: item.color }}>{item.key}</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.2, marginTop: '1px' }}>
                    {pct.toFixed(1)}%
                  </div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '1px' }}>
                    {item.val.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4-segment proportional bar */}
          <div style={{ display: 'flex', height: '5px', borderRadius: '999px', overflow: 'hidden', background: 'rgba(148,163,184,0.14)' }}>
            {([
              { val: f1, color: '#64748b' },
              { val: f2, color: '#3b82f6' },
              { val: f3, color: '#10b981' },
              { val: f4, color: '#a855f7' }
            ]).map((seg, i) => (
              <div
                key={i}
                style={{
                  width: `${freqTotal > 0 ? (seg.val / freqTotal) * 100 : 0}%`,
                  background: seg.color
                }}
              />
            ))}
          </div>
        </div>

        <BiKpiCard
          label="Bad Stock Returns"
          value={formatPeso(data.bsr)}
          compactValue={formatCompactPeso(data.bsr)}
          fullValueTitle={`BSR: ${formatPeso(data.bsr)} (${bsrPct.toFixed(2)}% of Net + BSR)`}
          subtitle="Bad Stock Returns (Est.)"
          icon={<AlertTriangle size={16} />}
          accentColor={bsrColor}
          statusBadge={{
            text: `${bsrPct.toFixed(2)}%`,
            color: bsrColor,
            bg: `${bsrColor}22`,
            border: `${bsrColor}55`
          }}
          momDelta={{ pct: bsrMom, prevLabel, invertColors: true }}
        />

        <BiKpiCard
          label="Good Stock Returns"
          value={formatPeso(data.gsr)}
          compactValue={formatCompactPeso(data.gsr)}
          fullValueTitle={`GSR: ${formatPeso(data.gsr)} | Total Returns: ${totalReturnsPct.toFixed(2)}%`}
          subtitle={`GSR ${gsrPct.toFixed(2)}% • Total Ret ${totalReturnsPct.toFixed(2)}%`}
          icon={<RotateCcw size={16} />}
          accentColor="#f59e0b"
        />
      </div>

      {/* Management Analytical Row: STT vs UBA Quadrant + Team/Supervisor Rollup */}
      {isManagement && (
        <div className="bi-grid-12">
          {/* Performance Quadrant Scatter Plot */}
          <div className="bi-span-7 bi-panel" style={{ height: '400px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="bi-panel-header" style={{ marginBottom: '10px' }}>
              <div>
                <div className="bi-panel-title">
                  <Crosshair size={15} color="#3b82f6" />
                  <span>STT % vs. UBA % Performance Matrix</span>
                </div>
                <div className="bi-panel-subtitle">
                  Crosshairs set at {pacing.timeGonePct.toFixed(0)}% Time-Gone • Click any dot to inspect salesman
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <span className="bi-badge tabular-nums" style={{ color: '#10b981', background: 'rgba(16,185,129,0.14)' }}>
                  Stars: {quadrantCounts.star}
                </span>
                <span className="bi-badge tabular-nums" style={{ color: '#60a5fa', background: 'rgba(59,130,246,0.14)' }}>
                  High Value: {quadrantCounts.highVal}
                </span>
                <span className="bi-badge tabular-nums" style={{ color: '#f59e0b', background: 'rgba(245,158,11,0.14)' }}>
                  High Cov: {quadrantCounts.highCov}
                </span>
                <span className="bi-badge tabular-nums" style={{ color: '#f87171', background: 'rgba(239,68,68,0.14)' }}>
                  At Risk: {quadrantCounts.atRisk}
                </span>
              </div>
            </div>

            <div style={{ flex: 1, minHeight: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ScatterChart margin={{ top: 12, right: 16, bottom: 18, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis
                    type="number"
                    dataKey="x"
                    name="UBA %"
                    domain={[0, 'auto']}
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={v => `${v}%`}
                    label={{ value: 'UBA Achievement %', position: 'insideBottom', offset: -10, fill: '#94a3b8', fontSize: 11 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="y"
                    name="STT %"
                    domain={[0, 'auto']}
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={v => `${v}%`}
                    width={46}
                  />
                  <ZAxis type="number" dataKey="z" range={[60, 260]} />
                  <ReferenceLine x={pacing.timeGonePct} stroke="#94a3b8" strokeDasharray="4 4" strokeOpacity={0.5} />
                  <ReferenceLine y={pacing.timeGonePct} stroke="#94a3b8" strokeDasharray="4 4" strokeOpacity={0.5} />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3', stroke: 'rgba(148,163,184,0.35)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const s = payload[0].payload;
                      return (
                        <div style={{ background: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.25)', borderRadius: '10px', padding: '10px 12px', fontSize: '12px' }}>
                          <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: '2px' }}>{s.name}</div>
                          <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '6px' }}>{s.team || s.id} • {s.type}</div>
                          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', gap: '16px' }}>
                            <span style={{ color: '#94a3b8' }}>STT:</span>
                            <strong style={{ color: '#60a5fa' }}>{s.sttPct.toFixed(1)}% ({formatCompactPeso(s.mtdSales)})</strong>
                          </div>
                          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', gap: '16px' }}>
                            <span style={{ color: '#94a3b8' }}>UBA:</span>
                            <strong style={{ color: '#34d399' }}>{s.ubaPct.toFixed(1)}% ({s.uba}/{s.ubaTarget})</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    data={quadrantPoints}
                    onClick={(point: any) => {
                      if (point?.payload) setSelectedSalesmanModal(point.payload);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {quadrantPoints.map((pt, idx) => (
                      <Cell key={idx} fill={pt.color} fillOpacity={0.85} stroke="#0f172a" strokeWidth={1.5} />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Team / Supervisor Rollup Chart */}
          <div className="bi-span-5 bi-panel" style={{ height: '400px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="bi-panel-header">
              <div>
                <div className="bi-panel-title">
                  <BarChart2 size={15} color="#10b981" />
                  <span>{rollupMode === 'team' ? 'Team Rollup' : 'Supervisor Rollup'}</span>
                </div>
                <div className="bi-panel-subtitle">
                  Target vs. Actual {rollupMode === 'team' && canFilterTeams ? '• Click bar to filter' : ''}
                </div>
              </div>

              {canFilterTeams && (
                <div className="bi-segment-group">
                  <button type="button" onClick={() => setRollupMode('team')} className={`bi-segment-btn ${rollupMode === 'team' ? 'active' : ''}`}>
                    Team
                  </button>
                  <button type="button" onClick={() => setRollupMode('supervisor')} className={`bi-segment-btn ${rollupMode === 'supervisor' ? 'active' : ''}`}>
                    Supervisor
                  </button>
                </div>
              )}
            </div>

            <div style={{ flex: 1, minHeight: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={rollupData}
                  layout="vertical"
                  margin={{ top: 4, right: 14, left: 6, bottom: 4 }}
                  onClick={(state: any) => {
                    if (rollupMode === 'team' && canFilterTeams && state?.activePayload?.[0]?.payload?.label) {
                      const clickedTeam = state.activePayload[0].payload.label;
                      setSelectedTeam(prev => (prev === clickedTeam ? 'all' : clickedTeam));
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatCompactPeso(v)} />
                  <YAxis type="category" dataKey="label" stroke="var(--text-main)" fontSize={11} tickLine={false} axisLine={false} width={88} />
                  <Tooltip
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    formatter={(value: any, name: any, item: any) => {
                      if (name === 'Actual') {
                        return [`${formatPeso(Number(value), 0)} (${item?.payload?.pct?.toFixed(1) || 0}%)`, 'Actual'];
                      }
                      return [formatPeso(Number(value), 0), String(name)];
                    }}
                  />
                  <Bar name="Target" dataKey="target" fill="rgba(148,163,184,0.2)" radius={[0, 4, 4, 0]} barSize={10} />
                  <Bar name="Actual" dataKey="actual" radius={[0, 4, 4, 0]} barSize={12} style={{ cursor: rollupMode === 'team' && canFilterTeams ? 'pointer' : 'default' }}>
                    {rollupData.map((entry, idx) => {
                      const pace = getPaceStatus(entry.pct, pacing.timeGonePct);
                      const dimmed = rollupMode === 'team' && selectedTeam !== 'all' && selectedTeam !== entry.label;
                      return <Cell key={idx} fill={pace.color} fillOpacity={dimmed ? 0.25 : 0.95} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Breakdown Row 1: Geo Performance + Customer Channel (both horizontal so zero label overlap!) */}
      <div className="bi-grid-2">
        {/* Geo Breakdown */}
        <div className="bi-panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="bi-panel-header">
            <div>
              <div className="bi-panel-title">
                <MapPin size={15} color="#3b82f6" />
                <span>Geo Performance ({role === 'salesman' ? 'Barangay' : 'City'})</span>
              </div>
              <div className="bi-panel-subtitle">
                Ranked net invoiced revenue by territory ({data.allGeo.length} total)
              </div>
            </div>
            {data.allGeo.length > 10 && (
              <div className="bi-segment-group">
                <button type="button" onClick={() => setGeoShowAll(false)} className={`bi-segment-btn ${!geoShowAll ? 'active' : ''}`}>Top 10</button>
                <button type="button" onClick={() => setGeoShowAll(true)} className={`bi-segment-btn ${geoShowAll ? 'active' : ''}`}>Top 30</button>
              </div>
            )}
          </div>

          <div style={{ height: `${Math.max(310, geoChartData.length * 30)}px`, maxHeight: '520px', overflowY: 'auto' }}>
            <div style={{ height: `${Math.max(300, geoChartData.length * 30)}px`, width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={geoChartData} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatCompactPeso(v)} />
                  <YAxis type="category" dataKey="name" stroke="var(--text-main)" fontSize={11} tickLine={false} axisLine={false} width={115} />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${formatPeso(Number(value), 0)} (${item?.payload?.share?.toFixed(1) || 0}%)`,
                      'Net Value'
                    ]}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                  />
                  <Bar dataKey="value" fill="#3b82f6" radius={[0, 5, 5, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Channel Breakdown (Horizontal ranked — eliminates overlapping X-axis labels!) */}
        <div className="bi-panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="bi-panel-header">
            <div>
              <div className="bi-panel-title">
                <Store size={15} color="#10b981" />
                <span>Customer Channel Mix</span>
              </div>
              <div className="bi-panel-subtitle">
                Ranked channel revenue & contribution share ({data.channels.length} channels)
              </div>
            </div>
            {data.channels.length > 10 && (
              <div className="bi-segment-group">
                <button type="button" onClick={() => setChannelShowAll(false)} className={`bi-segment-btn ${!channelShowAll ? 'active' : ''}`}>Top 10</button>
                <button type="button" onClick={() => setChannelShowAll(true)} className={`bi-segment-btn ${channelShowAll ? 'active' : ''}`}>All</button>
              </div>
            )}
          </div>

          <div style={{ height: `${Math.max(310, Math.min(channelChartData.length * 30, 520))}px`, maxHeight: '520px', overflowY: 'auto' }}>
            <div style={{ height: `${Math.max(300, channelChartData.length * 30)}px`, width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={channelChartData} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatCompactPeso(v)} />
                  <YAxis type="category" dataKey="name" stroke="var(--text-main)" fontSize={11} tickLine={false} axisLine={false} width={125} />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${formatPeso(Number(value), 0)} (${item?.payload?.share?.toFixed(1) || 0}%)`,
                      'Net Value'
                    ]}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                  />
                  <Bar dataKey="value" fill="#10b981" radius={[0, 5, 5, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Breakdown Row 2: Product Category Pareto + Frequency & Returns Health */}
      <div className="bi-grid-12">
        {/* Product Category Breakdown */}
        <div className="bi-span-7 bi-panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="bi-panel-header">
            <div>
              <div className="bi-panel-title">
                <Layers size={15} color="#8b5cf6" />
                <span>Product Category Performance</span>
              </div>
              <div className="bi-panel-subtitle">
                Revenue contribution across {data.categories.length} product categories
              </div>
            </div>
            {data.categories.length > 10 && (
              <div className="bi-segment-group">
                <button type="button" onClick={() => setCategoryShowAll(false)} className={`bi-segment-btn ${!categoryShowAll ? 'active' : ''}`}>Top 10</button>
                <button type="button" onClick={() => setCategoryShowAll(true)} className={`bi-segment-btn ${categoryShowAll ? 'active' : ''}`}>All</button>
              </div>
            )}
          </div>

          <div style={{ height: '310px', overflowY: 'auto' }}>
            <div style={{ height: `${Math.max(300, categoryChartData.length * 30)}px`, width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={categoryChartData} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatCompactPeso(v)} />
                  <YAxis type="category" dataKey="name" stroke="var(--text-main)" fontSize={11} tickLine={false} axisLine={false} width={105} />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${formatPeso(Number(value), 0)} (${item?.payload?.share?.toFixed(1) || 0}%)`,
                      'Category Net'
                    ]}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    cursor={{ fill: 'rgba(139, 92, 246, 0.08)' }}
                  />
                  <Bar dataKey="value" fill="#8b5cf6" radius={[0, 5, 5, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Buying Frequency (F1-F4) + Returns Health Gauge */}
        <div className="bi-span-5 bi-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px', minWidth: 0 }}>
          <div>
            <div className="bi-panel-header" style={{ marginBottom: '10px' }}>
              <div>
                <div className="bi-panel-title">
                  <Repeat size={15} color="#a855f7" />
                  <span>Buying Frequency & Returns Health</span>
                </div>
                <div className="bi-panel-subtitle">Account purchase cadence (F1–F4) & stock returns mix</div>
              </div>
            </div>

            <div style={{ height: '185px', width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={frequencyChartData} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${Number(value).toLocaleString()} accounts (${item?.payload?.share?.toFixed(1) || 0}%)`,
                      'Count'
                    ]}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148,163,184,0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={36}>
                    {frequencyChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Returns Health Stacked Bar */}
          <div style={{ background: 'rgba(15, 23, 42, 0.55)', padding: '14px', borderRadius: '11px', border: '1px solid rgba(148,163,184,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', fontSize: '12px' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>Returns Ratio (GSR + BSR)</span>
              <span className="tabular-nums" style={{ fontWeight: 700, color: totalReturnsPct > 4 ? '#ef4444' : '#f59e0b' }}>
                {totalReturnsPct.toFixed(2)}% ({formatCompactPeso(data.gsr + data.bsr)})
              </span>
            </div>
            <div style={{ display: 'flex', height: '10px', borderRadius: '999px', overflow: 'hidden', background: 'rgba(148,163,184,0.15)', marginBottom: '10px' }}>
              <div
                style={{
                  width: `${(data.gsr + data.bsr) > 0 ? (data.gsr / (data.gsr + data.bsr)) * 100 : 50}%`,
                  background: '#f59e0b'
                }}
                title={`GSR: ${formatPeso(data.gsr)}`}
              />
              <div
                style={{
                  width: `${(data.gsr + data.bsr) > 0 ? (data.bsr / (data.gsr + data.bsr)) * 100 : 50}%`,
                  background: '#ef4444'
                }}
                title={`BSR: ${formatPeso(data.bsr)}`}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }} className="tabular-nums">
              <span><span style={{ color: '#f59e0b', fontWeight: 700 }}>●</span> GSR: {formatCompactPeso(data.gsr)} ({gsrPct.toFixed(2)}%)</span>
              <span><span style={{ color: '#ef4444', fontWeight: 700 }}>●</span> BSR: {formatCompactPeso(data.bsr)} ({bsrPct.toFixed(2)}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Upgraded Salesman Performance Matrix (BI Table + KPI Cards Toggle) */}
      <div className="bi-panel" style={{ marginBottom: '32px' }}>
        <div className="bi-panel-header" style={{ marginBottom: '14px' }}>
          <div>
            <div className="bi-panel-title">
              <Users size={15} color="#3b82f6" />
              <span>{role === 'salesman' ? 'My Performance Scorecard' : 'Salesman Performance Matrix'}</span>
              <span className="bi-badge tabular-nums" style={{ color: 'var(--text-muted)', background: 'rgba(148,163,184,0.12)' }}>
                {filteredSalesmen.length} {filteredSalesmen.length === 1 ? 'rep' : 'reps'}
              </span>
            </div>
            <div className="bi-panel-subtitle">
              Click any salesman to inspect full KPIs, frequency, top categories, and VD30 breakdown
            </div>
          </div>

          {isManagement && (
            <div className="bi-segment-group">
              <button type="button" onClick={() => setViewMode('table')} className={`bi-segment-btn ${viewMode === 'table' ? 'active' : ''}`}>
                <Table2 size={13} /> BI Table
              </button>
              <button type="button" onClick={() => setViewMode('cards')} className={`bi-segment-btn ${viewMode === 'cards' ? 'active' : ''}`}>
                <LayoutGrid size={13} /> KPI Cards
              </button>
            </div>
          )}
        </div>

        {/* Search & Filter Toolbar (for management) */}
        {isManagement && (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '180px' }}>
              <Search size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search salesman name, ID, or team..."
                style={{ paddingLeft: '36px', minHeight: '38px', fontSize: '13px' }}
              />
            </div>

            <div className="bi-segment-group">
              {(['all', 'Ex-Truck', 'Booking'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`bi-segment-btn ${typeFilter === t ? 'active' : ''}`}
                >
                  {t === 'all' ? 'All Models' : t}
                </button>
              ))}
            </div>

            <div className="bi-segment-group">
              {([
                { key: 'all', label: 'All Status' },
                { key: 'on_pace', label: 'On Pace' },
                { key: 'watch', label: 'Watch' },
                { key: 'at_risk', label: 'Behind' }
              ] as const).map(st => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatusFilter(st.key)}
                  className={`bi-segment-btn ${statusFilter === st.key ? 'active' : ''}`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortKey)}
              style={{ width: 'auto', minHeight: '38px', padding: '6px 12px', fontSize: '12px' }}
            >
              <option value="sttPct">Sort: STT %</option>
              <option value="mtdSales">Sort: STT Value</option>
              <option value="ubaPct">Sort: UBA %</option>
              <option value="vd30Pct">Sort: VD30 %</option>
              <option value="mtdVolume">Sort: Volume (CS)</option>
              <option value="bsrPct">Sort: BSR %</option>
            </select>
          </div>
        )}

        {/* Table View vs Cards View */}
        {filteredSalesmen.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
            No salesmen match the current filters.
          </div>
        ) : viewMode === 'table' && isManagement ? (
          <div className="table-scroll-container" style={{ maxHeight: '560px', overflowY: 'auto', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.12)' }}>
            <table className="bi-table">
              <thead>
                <tr>
                  <th className="sticky-col sticky-col-shadow" style={{ minWidth: '210px' }}>Salesman</th>
                  <th>Model / Team</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => handleSortToggle('mtdSales')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>STT Actual <ArrowUpDown size={11} /></span>
                  </th>
                  <th style={{ cursor: 'pointer', minWidth: '135px' }} onClick={() => handleSortToggle('sttPct')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>STT % <ArrowUpDown size={11} /></span>
                  </th>
                  <th style={{ cursor: 'pointer', minWidth: '125px' }} onClick={() => handleSortToggle('ubaPct')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>UBA % <ArrowUpDown size={11} /></span>
                  </th>
                  <th style={{ cursor: 'pointer' }} onClick={() => handleSortToggle('vd30Pct')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>VD30 <ArrowUpDown size={11} /></span>
                  </th>
                  <th style={{ cursor: 'pointer' }} onClick={() => handleSortToggle('mtdVolume')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Volume <ArrowUpDown size={11} /></span>
                  </th>
                  <th style={{ cursor: 'pointer' }} onClick={() => handleSortToggle('bsrPct')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>BSR % <ArrowUpDown size={11} /></span>
                  </th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Details</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {filteredSalesmen.map(s => (
                  <tr key={s.id} onClick={() => setSelectedSalesmanModal(s)} style={{ cursor: 'pointer' }}>
                    <td className="sticky-col sticky-col-shadow">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {s.photoURL ? (
                          <img src={s.photoURL} alt={s.name} style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '13px', flexShrink: 0 }}>
                            {(s.name || '?').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '13px', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '12px', fontWeight: 500 }}>{s.team || '—'}</div>
                      <div style={{ fontSize: '10px', color: s.type === 'Ex-Truck' ? '#38bdf8' : '#34d399' }}>{s.type}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{formatCompactPeso(s.mtdSales)}</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Tgt: {formatCompactPeso(s.target)}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 700, color: s.pace.color }}>{s.sttPct.toFixed(1)}%</span>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Bal {formatCompactPeso(Math.max(s.target - s.mtdSales, 0))}</span>
                      </div>
                      <div className="bi-progress-track" style={{ height: '5px' }}>
                        <div className="bi-progress-fill" style={{ width: `${Math.min(s.sttPct, 100)}%`, background: s.pace.color }} />
                        {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                          <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600 }}>{s.ubaPct.toFixed(1)}%</span>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{s.uba}/{s.ubaTarget}</span>
                      </div>
                      <div className="bi-progress-track" style={{ height: '5px' }}>
                        <div className="bi-progress-fill" style={{ width: `${Math.min(s.ubaPct, 100)}%`, background: s.ubaPct >= pacing.timeGonePct ? '#10b981' : '#3b82f6' }} />
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.vd30Pct.toFixed(0)}%</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{s.vd30}/{s.vd30Target} items</div>
                    </td>
                    <td>{(s.mtdVolume || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} CS</td>
                    <td style={{ color: s.bsrPct > 3 ? '#ef4444' : s.bsrPct > 1.5 ? '#f59e0b' : '#10b981', fontWeight: 600 }}>
                      {s.bsrPct.toFixed(1)}%
                    </td>
                    <td>
                      <span className="bi-badge" style={{ color: s.pace.color, background: s.pace.bg, border: `1px solid ${s.pace.border}` }}>
                        {s.pace.label}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); setSelectedSalesmanModal(s); }}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '7px',
                          border: '1px solid rgba(59, 130, 246, 0.35)',
                          background: 'rgba(59, 130, 246, 0.12)',
                          color: '#60a5fa',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <Eye size={12} /> Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* Upgraded BI Cards View */
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(295px, 1fr))', gap: '16px' }}>
            {filteredSalesmen.map(s => (
              <div
                key={s.id}
                onClick={() => setSelectedSalesmanModal(s)}
                style={{
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(148,163,184,0.14)',
                  borderTop: `2px solid ${s.pace.color}`,
                  borderRadius: '12px',
                  padding: '16px',
                  cursor: 'pointer',
                  transition: 'transform 0.15s ease, border-color 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    {s.photoURL ? (
                      <img src={s.photoURL} alt={s.name} style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: `2px solid ${s.pace.color}`, flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: '44px', height: '44px', borderRadius: '50%', background: 'rgba(59,130,246,0.2)', border: `2px solid ${s.pace.color}`, color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '16px', flexShrink: 0 }}>
                        {(s.name || '?').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {s.id} • {s.team || '—'} • <span style={{ color: s.type === 'Ex-Truck' ? '#38bdf8' : '#34d399' }}>{s.type}</span>
                      </div>
                    </div>
                  </div>
                  <span className="bi-badge" style={{ color: s.pace.color, background: s.pace.bg, border: `1px solid ${s.pace.border}` }}>
                    {s.pace.label}
                  </span>
                </div>

                {/* STT & UBA Progress Bars */}
                <div className="tabular-nums" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>STT <strong style={{ color: s.pace.color }}>{s.sttPct.toFixed(1)}%</strong></span>
                      <span><strong>{formatCompactPeso(s.mtdSales)}</strong> <span style={{ color: 'var(--text-muted)' }}>/ {formatCompactPeso(s.target)}</span></span>
                    </div>
                    <div className="bi-progress-track" style={{ height: '6px' }}>
                      <div className="bi-progress-fill" style={{ width: `${Math.min(s.sttPct, 100)}%`, background: s.pace.color }} />
                      {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                        <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>UBA <strong style={{ color: '#34d399' }}>{s.ubaPct.toFixed(1)}%</strong></span>
                      <span><strong>{s.uba.toLocaleString()}</strong> <span style={{ color: 'var(--text-muted)' }}>/ {s.ubaTarget.toLocaleString()}</span></span>
                    </div>
                    <div className="bi-progress-track" style={{ height: '6px' }}>
                      <div className="bi-progress-fill" style={{ width: `${Math.min(s.ubaPct, 100)}%`, background: '#10b981' }} />
                      {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                        <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                      )}
                    </div>
                  </div>
                </div>

                {/* Mini Metrics Footer */}
                <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', paddingTop: '10px', borderTop: '1px solid rgba(148,163,184,0.1)', fontSize: '11px', textAlign: 'center' }}>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>VD30</div>
                    <div style={{ fontWeight: 700, color: '#c084fc' }}>{s.vd30}/{s.vd30Target} ({s.vd30Pct.toFixed(0)}%)</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Volume</div>
                    <div style={{ fontWeight: 700 }}>{(s.mtdVolume || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })} CS</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>BSR</div>
                    <div style={{ fontWeight: 700, color: s.bsrPct > 3 ? '#ef4444' : '#f59e0b' }}>{s.bsrPct.toFixed(1)}%</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rich Salesman Drilldown Modal */}
      <SalesmanDrilldownModal
        salesman={selectedSalesmanModal}
        vd30Catalog={data.vd30}
        pacing={pacing}
        onClose={() => setSelectedSalesmanModal(null)}
      />
    </div>
  );
};

export default Sales;
