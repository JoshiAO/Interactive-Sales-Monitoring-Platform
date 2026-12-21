import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, ReferenceLine
} from 'recharts';
import {
  Target, TrendingUp, PhilippinePeso, Activity, Layers, Award, Sparkles, Gift, Users, X
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDashboardData } from '../../hooks/useDashboardData';
import { useNpdPromoData } from '../../hooks/useNpdPromoData';
import { useTeams } from '../../hooks/useTeams';
import { Navigate } from 'react-router-dom';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { getSellingDaysPacing, getPaceStatus } from '../../utils/dateUtils';
import { BiKpiCard } from '../../components/bi/BiKpiCard';
import { PacingBanner } from '../../components/bi/PacingBanner';
import { TopSalesmenSlideshow } from '../../components/bi/TopSalesmenSlideshow';
import { SalesTrendChart } from '../../components/bi/SalesTrendChart';
import { SalesmanDrilldownModal } from '../../components/bi/SalesmanDrilldownModal';
import {
  formatPeso, formatCompactPeso, computeMomDelta, formatMonthShort
} from '../../components/bi/biFormatters';

const CATEGORY_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#84cc16', '#64748b'
];

const getTimeGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

const Home: React.FC = () => {
  const { role, name, salesmanId, selectedMonth } = useAuth();
  const availableTeams = useTeams();
  const [selectedTeam, setSelectedTeam] = useState('all');
  const [selectedSalesmanModal, setSelectedSalesmanModal] = useState<any>(null);
  const { loading, data } = useDashboardData(selectedTeam);
  const { loading: npdLoading, items: npdItems } = useNpdPromoData(selectedTeam);

  const npdTotals = useMemo(() => {
    const acc = { stt: 0, volume: 0, uba: 0 };
    npdItems.forEach(item => {
      if (item.type === 'NPD') {
        acc.stt += item.stt || 0;
        acc.volume += item.volume || 0;
        acc.uba += item.uba || 0;
      }
    });
    return acc;
  }, [npdItems]);

  const promoTotals = useMemo(() => {
    const acc = { stt: 0, volume: 0, uba: 0 };
    npdItems.forEach(item => {
      if (item.type?.toUpperCase().includes('PROMO')) {
        acc.stt += item.stt || 0;
        acc.volume += item.volume || 0;
        acc.uba += item.uba || 0;
      }
    });
    return acc;
  }, [npdItems]);

  useEffect(() => {
    const isDataLoaded = (!loading || data.salesmen.length > 0) && (!npdLoading || npdItems.length > 0);
    if (isDataLoaded) {
      window.dispatchEvent(new CustomEvent('app-page-ready'));
    }
  }, [loading, data.salesmen.length, npdLoading, npdItems.length]);

  const pacing = useMemo(
    () => getSellingDaysPacing(data.cobDate, selectedMonth, data.weekMapping),
    [data.cobDate, selectedMonth, data.weekMapping]
  );

  // VD30 Chart Data & Summary Stats
  const { vd30ChartData, vd30Summary } = useMemo(() => {
    const items = data.vd30
      .filter(item => item.target > 0)
      .map(item => {
        const rawPct = (item.actual / (item.target || 1)) * 100;
        return {
          name: item.name,
          description: item.description || '',
          actualCount: item.actual || 0,
          targetCount: item.target || 0,
          rawPct,
          actual: Math.min(rawPct, 100)
        };
      });

    const totalItems = items.length;
    const avgPct = totalItems > 0 ? items.reduce((sum, i) => sum + i.rawPct, 0) / totalItems : 0;
    const hitCount = items.filter(i => i.rawPct >= 100).length;
    const onPaceCount = items.filter(i => i.rawPct >= pacing.timeGonePct && i.rawPct < 100).length;
    const behindCount = items.filter(i => i.rawPct < pacing.timeGonePct).length;

    return {
      vd30ChartData: items,
      vd30Summary: { totalItems, avgPct, hitCount, onPaceCount, behindCount }
    };
  }, [data.vd30, pacing.timeGonePct]);

  // Clean Top 8 + Others Category Mix
  const { categoryMix, totalCategoryValue } = useMemo(() => {
    const sorted = [...data.categories].filter(c => c.value > 0).sort((a, b) => b.value - a.value);
    const total = sorted.reduce((s, c) => s + c.value, 0);
    if (sorted.length <= 8) {
      return {
        categoryMix: sorted.map(c => ({ ...c, share: total > 0 ? (c.value / total) * 100 : 0 })),
        totalCategoryValue: total
      };
    }
    const top8 = sorted.slice(0, 8);
    const othersVal = sorted.slice(8).reduce((s, c) => s + c.value, 0);
    const combined = [
      ...top8,
      { name: `Others (${sorted.length - 8})`, value: othersVal }
    ].map(c => ({ ...c, share: total > 0 ? (c.value / total) * 100 : 0 }));
    return { categoryMix: combined, totalCategoryValue: total };
  }, [data.categories]);

  if (role === 'warehouse_supervisor') {
    return <Navigate to="/ageing" replace />;
  }

  if ((loading && data.salesmen.length === 0) || (npdLoading && npdItems.length === 0)) {
    return <PageSkeleton />;
  }

  const sttPct = data.target > 0 ? (data.mtdSales / data.target) * 100 : 0;
  const ubaPct = data.ubaTarget > 0 ? (data.uba / data.ubaTarget) * 100 : 0;
  const strikeRate = data.cml > 0 ? (data.uba / data.cml) * 100 : 0;
  const sttPace = getPaceStatus(sttPct, pacing.timeGonePct);
  const ubaPace = getPaceStatus(ubaPct, pacing.timeGonePct);
  const requiredDaily = pacing.remainingSellingDays > 0 ? data.balance / pacing.remainingSellingDays : data.balance;

  const prevLabel = data.prevMonth ? formatMonthShort(data.prevMonth.monthKey) : undefined;
  const sttMom = computeMomDelta(data.mtdSales, data.prevMonth?.mtdSales);
  const targetMom = computeMomDelta(data.target, data.prevMonth?.target);
  const ubaMom = computeMomDelta(data.uba, data.prevMonth?.uba);

  const canFilterTeams = (role === 'manager' || role === 'admin') && availableTeams.length > 0;
  const showTeamChart = (role === 'manager' || role === 'admin') && data.teamBreakdown.length > 1;
  const displayName = name?.trim() || 'Executive';

  const handleTeamBarClick = (entry: any) => {
    if (!canFilterTeams || !entry?.team) return;
    setSelectedTeam(prev => (prev === entry.team ? 'all' : entry.team));
  };

  return (
    <div className="animate-fade-in">
      {/* Executive Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ fontSize: '12px', color: 'var(--accent-primary)', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '4px' }}>
            {getTimeGreeting()}, {displayName}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '24px' }}>Executive Command Overview</h2>
            {selectedTeam !== 'all' && (
              <span
                className="bi-badge"
                style={{
                  color: '#60a5fa',
                  background: 'rgba(59, 130, 246, 0.16)',
                  border: '1px solid rgba(59, 130, 246, 0.4)'
                }}
              >
                Team: {selectedTeam}
              </span>
            )}
          </div>
        </div>

        {/* Team Slicer Pills (Admin / Manager) */}
        {canFilterTeams && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setSelectedTeam('all')}
              className={`filter-pill active:scale-95 ${selectedTeam === 'all' ? 'active' : ''}`}
              style={{ minHeight: '36px', padding: '6px 14px', fontSize: '12px' }}
            >
              All Teams
            </button>
            {availableTeams.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTeam(prev => (prev === t ? 'all' : t))}
                className={`filter-pill active:scale-95 ${selectedTeam === t ? 'active' : ''}`}
                style={{ minHeight: '36px', padding: '6px 14px', fontSize: '12px' }}
              >
                {t}
              </button>
            ))}
            {selectedTeam !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedTeam('all')}
                title="Clear team filter"
                style={{
                  minHeight: '36px',
                  padding: '6px 10px',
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

      {/* 4 Hero BI KPI Cards: 4x1 Desktop, 2x2 Mobile */}
      <div className="bi-kpi-grid-4">
        <BiKpiCard
          label="Monthly Target"
          value={formatPeso(data.target)}
          compactValue={formatCompactPeso(data.target)}
          fullValueTitle={formatPeso(data.target)}
          subtitle={`Ideal MTD: ${formatCompactPeso((data.target * pacing.timeGonePct) / 100)}`}
          icon={<Target size={16} />}
          accentColor="#3b82f6"
          momDelta={{ pct: targetMom, prevLabel }}
        />

        <BiKpiCard
          label="MTD Sales (STT)"
          value={formatPeso(data.mtdSales)}
          compactValue={formatCompactPeso(data.mtdSales)}
          fullValueTitle={formatPeso(data.mtdSales)}
          subtitle={`${data.mtdVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} CS • ${sttPace.label}`}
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
          label="Balance to Target"
          value={formatPeso(data.balance)}
          compactValue={formatCompactPeso(data.balance)}
          fullValueTitle={formatPeso(data.balance)}
          subtitle={
            pacing.remainingSellingDays > 0
              ? `Need ${formatCompactPeso(requiredDaily)}/day (${pacing.remainingSellingDays}d left)`
              : (data.balance <= 0 ? 'Target Achieved' : 'Month Ended')
          }
          icon={<Activity size={16} />}
          accentColor={data.balance <= 0 ? '#10b981' : '#f59e0b'}
          statusBadge={{
            text: `${Math.max(100 - sttPct, 0).toFixed(1)}% left`,
            color: data.balance <= 0 ? '#10b981' : '#f59e0b',
            bg: data.balance <= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)',
            border: data.balance <= 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'
          }}
          progress={{
            pct: Math.min(sttPct, 100),
            paceMarkerPct: pacing.timeGonePct,
            barColor: data.balance <= 0 ? '#10b981' : '#f59e0b'
          }}
        />

        <BiKpiCard
          label="UBA Coverage"
          value={data.uba.toLocaleString()}
          fullValueTitle={`${data.uba.toLocaleString()} / ${data.ubaTarget.toLocaleString()} UBA`}
          subtitle={`Goal: ${data.ubaTarget.toLocaleString()} • Strike: ${strikeRate.toFixed(1)}%`}
          icon={<TrendingUp size={16} />}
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
      </div>

      {/* Top 3 Salesmen Spotlight Slideshow (Ex-Truck & Booking | STT / UBA / VD30) */}
      <TopSalesmenSlideshow
        salesmen={data.salesmen}
        excludedSalesmen={data.excludedSalesmen}
        excludedVd30Salesmen={data.excludedVd30Salesmen}
        role={role}
        salesmanId={salesmanId}
        onSelectSalesman={s => setSelectedSalesmanModal(s)}
      />

      {/* Row: Sales Trajectory vs. Pace + Team Performance Comparison */}
      <div className={showTeamChart ? 'bi-grid-12' : ''} style={!showTeamChart ? { marginBottom: '20px' } : undefined}>
        <div className={showTeamChart ? 'bi-span-7' : ''} style={{ minWidth: 0 }}>
          <SalesTrendChart
            dailySales={data.dailySales}
            weeklySales={data.weeklySales}
            target={data.target}
            pacing={pacing}
            weekMapping={data.weekMapping}
            height={285}
          />
        </div>

        {showTeamChart && (
          <div className="bi-span-5 bi-panel" style={{ height: '361px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="bi-panel-header">
              <div>
                <div className="bi-panel-title">
                  <Users size={15} color="#10b981" />
                  <span>Team Performance Comparison</span>
                </div>
                <div className="bi-panel-subtitle">
                  Target vs. MTD Actual • Click a bar to filter dashboard
                </div>
              </div>
              {selectedTeam !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedTeam('all')}
                  className="bi-segment-btn"
                  style={{ border: '1px solid rgba(148,163,184,0.2)', fontSize: '11px' }}
                >
                  Reset
                </button>
              )}
            </div>

            <div style={{ flex: 1, minHeight: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={data.teamBreakdown}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                  onClick={(state: any) => {
                    if (state?.activePayload?.[0]?.payload) {
                      handleTeamBarClick(state.activePayload[0].payload);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={v => formatCompactPeso(v)}
                  />
                  <YAxis
                    type="category"
                    dataKey="team"
                    stroke="var(--text-main)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={78}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.96)',
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#f8fafc'
                    }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    formatter={(value: any, name: any, item: any) => {
                      if (name === 'MTD Actual') {
                        return [`${formatPeso(Number(value), 0)} (${item?.payload?.sttPct?.toFixed(1) || 0}%)`, 'MTD Actual'];
                      }
                      return [formatPeso(Number(value), 0), String(name)];
                    }}
                  />
                  <Bar name="Target" dataKey="target" fill="rgba(148, 163, 184, 0.2)" radius={[0, 4, 4, 0]} barSize={10} />
                  <Bar name="MTD Actual" dataKey="mtdSales" radius={[0, 4, 4, 0]} barSize={12} style={{ cursor: 'pointer' }}>
                    {data.teamBreakdown.map(entry => {
                      const isSelected = selectedTeam === 'all' || selectedTeam === entry.team;
                      const teamPace = getPaceStatus(entry.sttPct, pacing.timeGonePct);
                      return (
                        <Cell
                          key={entry.team}
                          fill={teamPace.color}
                          fillOpacity={isSelected ? 0.95 : 0.28}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Upgraded Full-Width VD30 Performance Chart */}
      <div className="bi-panel" style={{ height: '380px', display: 'flex', flexDirection: 'column', marginBottom: '20px' }}>
        <div className="bi-panel-header">
          <div>
            <div className="bi-panel-title">
              <Award size={15} color="#a855f7" />
              <span>VD30 Distribution Compliance</span>
            </div>
            <div className="bi-panel-subtitle">
              Itemized distribution index (F01–F30) vs. {pacing.timeGonePct.toFixed(0)}% Time-Gone pace reference
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="bi-badge tabular-nums" style={{ color: '#60a5fa', background: 'rgba(59, 130, 246, 0.14)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
              Avg: {vd30Summary.avgPct.toFixed(1)}%
            </span>
            <span className="bi-badge tabular-nums" style={{ color: '#10b981', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
              Hit ≥100%: {vd30Summary.hitCount}/{vd30Summary.totalItems}
            </span>
            <span className="bi-badge tabular-nums" style={{ color: '#f59e0b', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
              Behind Pace: {vd30Summary.behindCount}
            </span>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0 }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={vd30ChartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />
              <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={val => `${val}%`} />
              <Tooltip
                cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                contentStyle={{
                  backgroundColor: 'rgba(15, 23, 42, 0.96)',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#f8fafc'
                }}
                labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                itemStyle={{ color: '#e2e8f0' }}
                labelFormatter={(label, payload) => {
                  const p = payload?.[0]?.payload;
                  return p?.description ? `${label} — ${p.description}` : String(label);
                }}
                formatter={(_value: any, _name: any, item: any) => {
                  const p = item?.payload;
                  if (!p) return ['0%', 'Achieved'];
                  return [`${p.rawPct.toFixed(1)}% (${p.actualCount.toLocaleString()} / ${p.targetCount.toLocaleString()})`, 'Placement Index'];
                }}
              />
              {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                <ReferenceLine
                  y={pacing.timeGonePct}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{
                    value: `Pace ${pacing.timeGonePct.toFixed(0)}%`,
                    position: 'insideTopRight',
                    fill: '#f59e0b',
                    fontSize: 10
                  }}
                />
              )}
              <Bar dataKey="actual" radius={[4, 4, 0, 0]} maxBarSize={22}>
                {vd30ChartData.map((entry, idx) => {
                  let fill = '#3b82f6';
                  if (entry.rawPct >= 100) fill = '#10b981';
                  else if (entry.rawPct >= pacing.timeGonePct) fill = '#3b82f6';
                  else if (entry.rawPct >= pacing.timeGonePct * 0.8) fill = '#f59e0b';
                  else fill = '#ef4444';
                  return <Cell key={idx} fill={fill} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Row: Product Category Mix + Coverage & Trade Marketing Health */}
      <div className="bi-grid-12" style={{ marginBottom: '28px' }}>
        {/* Product Category Mix (Top 8 + Others Donut & Ranked List) */}
        <div className="bi-span-7 bi-panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="bi-panel-header">
            <div>
              <div className="bi-panel-title">
                <Layers size={15} color="#3b82f6" />
                <span>Product Category Mix</span>
              </div>
              <div className="bi-panel-subtitle">
                Top 8 revenue-driving categories & share of total net sales
              </div>
            </div>
            <span className="bi-badge tabular-nums" style={{ color: 'var(--text-main)', background: 'rgba(148,163,184,0.12)' }}>
              {data.categories.length} Categories
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', alignItems: 'center', flex: 1 }}>
            <div style={{ height: '240px', position: 'relative', minWidth: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={categoryMix}
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="86%"
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {categoryMix.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${formatPeso(Number(value), 0)} (${item?.payload?.share?.toFixed(1) || 0}%)`,
                      item?.payload?.name || 'Category'
                    ]}
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.96)',
                      border: '1px solid rgba(148, 163, 184, 0.2)',
                      borderRadius: '10px',
                      fontSize: '12px'
                    }}
                    itemStyle={{ color: 'var(--text-main)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              {/* Donut Center Label */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none'
                }}
              >
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Total Net
                </div>
                <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                  {formatCompactPeso(totalCategoryValue)}
                </div>
              </div>
            </div>

            {/* Ranked Category Share List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto', paddingRight: '4px' }}>
              {categoryMix.map((cat, idx) => (
                <div key={cat.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', marginBottom: '3px', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                      <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: CATEGORY_COLORS[idx % CATEGORY_COLORS.length], flexShrink: 0 }} />
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-main)', fontWeight: 500 }}>
                        {cat.name}
                      </span>
                    </div>
                    <span className="tabular-nums" style={{ flexShrink: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'var(--text-main)' }}>{formatCompactPeso(cat.value)}</strong> • {cat.share.toFixed(1)}%
                    </span>
                  </div>
                  <div className="bi-progress-track" style={{ height: '4px' }}>
                    <div
                      className="bi-progress-fill"
                      style={{
                        width: `${Math.min(cat.share, 100)}%`,
                        background: CATEGORY_COLORS[idx % CATEGORY_COLORS.length]
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Coverage Health + NPD & Promo Packs */}
        <div className="bi-span-5 bi-panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          <div className="bi-panel-header" style={{ marginBottom: '4px' }}>
            <div>
              <div className="bi-panel-title">
                <Sparkles size={15} color="#10b981" />
                <span>Coverage & Trade Marketing</span>
              </div>
              <div className="bi-panel-subtitle">Universe penetration, NPD & Promo Pack contribution</div>
            </div>
          </div>

          {/* Coverage Health Box */}
          <div style={{ background: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderRadius: '11px', padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Universe Strike Rate
              </span>
              <span className="tabular-nums" style={{ fontSize: '18px', fontWeight: 700, color: strikeRate >= 70 ? '#10b981' : '#3b82f6' }}>
                {strikeRate.toFixed(1)}%
              </span>
            </div>
            <div className="bi-progress-track" style={{ height: '7px', marginBottom: '12px' }}>
              <div className="bi-progress-fill" style={{ width: `${Math.min(strikeRate, 100)}%`, background: 'linear-gradient(90deg, #3b82f6, #10b981)' }} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
              <div style={{ background: 'rgba(30, 41, 59, 0.55)', padding: '8px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>CML Universe</div>
                <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700 }}>{data.cml.toLocaleString()}</div>
              </div>
              <div style={{ background: 'rgba(30, 41, 59, 0.55)', padding: '8px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>UBA Target</div>
                <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700 }}>{data.ubaTarget.toLocaleString()}</div>
              </div>
              <div style={{ background: 'rgba(30, 41, 59, 0.55)', padding: '8px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Non-Buying</div>
                <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700, color: '#f59e0b' }}>{Math.max(data.cml - data.uba, 0).toLocaleString()}</div>
              </div>
            </div>
          </div>

          {/* NPD + Promo Packs Split */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', flex: 1 }}>
            <div style={{ background: 'linear-gradient(160deg, rgba(59, 130, 246, 0.14) 0%, rgba(15, 23, 42, 0.65) 100%)', border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: '11px', padding: '14px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#60a5fa', textTransform: 'uppercase' }}>NPD</span>
                <Sparkles size={14} color="#60a5fa" />
              </div>
              <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)' }} title={formatPeso(npdTotals.stt)}>
                {formatCompactPeso(npdTotals.stt)}
              </div>
              <div style={{ fontSize: '11px', color: '#93c5fd', marginBottom: '10px' }} className="tabular-nums">
                {data.mtdSales > 0 ? ((npdTotals.stt / data.mtdSales) * 100).toFixed(1) : '0.0'}% of STT
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', borderTop: '1px solid rgba(148,163,184,0.12)', paddingTop: '8px', color: 'var(--text-muted)' }} className="tabular-nums">
                <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{npdTotals.volume.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong></span>
                <span>UBA: <strong style={{ color: 'var(--text-main)' }}>{npdTotals.uba.toLocaleString()}</strong></span>
              </div>
            </div>

            <div style={{ background: 'linear-gradient(160deg, rgba(16, 185, 129, 0.14) 0%, rgba(15, 23, 42, 0.65) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '11px', padding: '14px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#34d399', textTransform: 'uppercase' }}>Promo Packs</span>
                <Gift size={14} color="#34d399" />
              </div>
              <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)' }} title={formatPeso(promoTotals.stt)}>
                {formatCompactPeso(promoTotals.stt)}
              </div>
              <div style={{ fontSize: '11px', color: '#6ee7b7', marginBottom: '10px' }} className="tabular-nums">
                {data.mtdSales > 0 ? ((promoTotals.stt / data.mtdSales) * 100).toFixed(1) : '0.0'}% of STT
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', borderTop: '1px solid rgba(148,163,184,0.12)', paddingTop: '8px', color: 'var(--text-muted)' }} className="tabular-nums">
                <span>Vol: <strong style={{ color: 'var(--text-main)' }}>{promoTotals.volume.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong></span>
                <span>UBA: <strong style={{ color: 'var(--text-main)' }}>{promoTotals.uba.toLocaleString()}</strong></span>
              </div>
            </div>
          </div>
        </div>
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

export default Home;
