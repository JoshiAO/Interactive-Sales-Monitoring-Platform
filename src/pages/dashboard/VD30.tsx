import React, { useState, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine
} from 'recharts';
import {
  Target, CheckCircle2, Layers, Store, Download, Search, Table2, LayoutGrid,
  Award, AlertTriangle, Users, X, Eye, ChevronDown, ChevronUp, ArrowUpDown
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDashboardData } from '../../hooks/useDashboardData';
import { useCustomersData } from '../../hooks/useCustomersData';
import { useTeams } from '../../hooks/useTeams';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { exportVd30ToExcel } from '../../utils/excelExport';
import { getSellingDaysPacing, getPaceStatus } from '../../utils/dateUtils';
import { BiKpiCard } from '../../components/bi/BiKpiCard';
import { Vd30ItemDetailModal } from '../../components/bi/Vd30ItemDetailModal';
import { SalesmanDrilldownModal } from '../../components/bi/SalesmanDrilldownModal';

type ItemSortKey = 'code' | 'pct-asc' | 'pct-desc' | 'gap-desc';
type RepSortKey = 'vd30Pct' | 'vd30' | 'sttPct';

const VD30: React.FC = () => {
  const { role, selectedMonth } = useAuth();
  const availableTeams = useTeams();
  const [selectedTeam, setSelectedTeam] = useState('all');

  // Interactive BI states
  const [chartMode, setChartMode] = useState<'pct' | 'count'>('pct');
  const [itemSearch, setItemSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | 'core' | 'large'>('all');
  const [paceFilter, setPaceFilter] = useState<'all' | 'hit' | 'on_pace' | 'behind'>('all');
  const [itemSort, setItemSort] = useState<ItemSortKey>('code');
  const [itemViewMode, setItemViewMode] = useState<'cards' | 'table'>('cards');

  // Salesman Compliance Matrix states
  const [showRepMatrix, setShowRepMatrix] = useState(true);
  const [repSearch, setRepSearch] = useState('');
  const [repModelFilter, setRepModelFilter] = useState<'all' | 'Ex-Truck' | 'Booking'>('all');
  const [repSortBy, setRepSortBy] = useState<RepSortKey>('vd30Pct');
  const [repSortDir, setRepSortDir] = useState<'desc' | 'asc'>('desc');

  // Modals
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [selectedSalesmanModal, setSelectedSalesmanModal] = useState<any>(null);

  const { loading, data } = useDashboardData(selectedTeam);
  const { customers } = useCustomersData(selectedTeam);

  const pacing = useMemo(
    () => getSellingDaysPacing(data.cobDate, selectedMonth, data.weekMapping),
    [data.cobDate, selectedMonth, data.weekMapping]
  );

  // Build product list per VD30 code from refVd30Items (cached, zero extra reads)
  const productsByVd30Code = useMemo(() => {
    const map: Record<string, Array<{ product_code: string; product_description: string; customers: number; volume: number }>> = {};
    (data.refVd30Items || []).forEach((item: any) => {
      const code = item.vd30_code;
      if (!code) return;
      if (!map[code]) map[code] = [];
      map[code].push({
        product_code: item.product_code || item.id || '',
        product_description: item.product_description || '',
        customers: item.customers || 0,
        volume: item.volume || 0
      });
    });
    return map;
  }, [data.refVd30Items]);

  // Live verified VD actual customer counts from loaded customer sales
  const liveVdActuals = useMemo(() => {
    if (!customers || customers.length === 0) return {};
    const map: Record<string, number> = {};

    (data.vd30 || []).forEach(item => {
      const code = item.code || item.name || '';
      const baseCode = code.split('_')[0].toUpperCase();
      const fullCode = code.toUpperCase();
      const baseCodeMatch = code.match(/F0*(\d+)/i);
      const fNum = baseCodeMatch ? parseInt(baseCodeMatch[1], 10) : 1;
      const groupProducts = productsByVd30Code[code] || [];

      const count = customers.filter(c => {
        if (!c.isSariSariStore) return false;
        if (fNum >= 20 && fNum <= 30 && !c.isLargeSariSariStore) return false;

        if (groupProducts.length > 0) {
          let net = 0;
          let vol = 0;
          groupProducts.forEach(p => {
            const pSales = c.productSales?.[p.product_code];
            if (pSales) {
              net += (pSales.netValue || 0);
              vol += (pSales.volume || 0);
            }
          });
          return net >= 1 || vol >= 1;
        }

        return Array.isArray(c.vd30Bought) && (
          c.vd30Bought.includes(baseCode) ||
          c.vd30Bought.includes(fullCode) ||
          c.vd30Bought.some((b: string) => String(b).toUpperCase().startsWith(baseCode))
        );
      }).length;

      map[code] = count;
    });

    return map;
  }, [customers, data.vd30, productsByVd30Code]);

  // Enrich all active VD30 items with tier, pct, gap, and pace status
  const displayItems = useMemo(() => {
    return (data.vd30 || [])
      .filter(item => item.target > 0)
      .map(item => {
        const liveActual = liveVdActuals[item.code];
        const actual = liveActual !== undefined ? liveActual : (item.actual || 0);
        const target = item.target || 0;
        const rawPct = target > 0 ? (actual / target) * 100 : 0;
        const cappedPct = Math.min(rawPct, 100);
        const gap = Math.max(target - actual, 0);
        const fNumMatch = (item.name || item.code || '').match(/F0*(\d+)/i);
        const fNum = fNumMatch ? parseInt(fNumMatch[1], 10) : 1;
        const tier: 'core' | 'large' = fNum >= 20 ? 'large' : 'core';
        const pace = getPaceStatus(rawPct, pacing.timeGonePct);

        return {
          ...item,
          actual,
          target,
          rawPct,
          cappedPct,
          gap,
          fNum,
          tier,
          pace
        };
      });
  }, [data.vd30, liveVdActuals, pacing.timeGonePct]);

  // Aggregate KPI metrics across all items & tiers
  const summaryStats = useMemo(() => {
    const totalItems = displayItems.length;
    const hitCount = displayItems.filter(i => i.rawPct >= 100).length;
    const onPaceCount = displayItems.filter(i => i.rawPct >= pacing.timeGonePct - 2 && i.rawPct < 100).length;
    const behindCount = displayItems.filter(i => i.rawPct < pacing.timeGonePct - 2).length;
    const avgPct = totalItems > 0 ? displayItems.reduce((s, i) => s + i.rawPct, 0) / totalItems : 0;

    const coreItems = displayItems.filter(i => i.tier === 'core');
    const largeItems = displayItems.filter(i => i.tier === 'large');

    const coreActual = coreItems.reduce((s, i) => s + i.actual, 0);
    const coreTarget = coreItems.reduce((s, i) => s + i.target, 0);
    const coreAvgPct = coreItems.length > 0 ? coreItems.reduce((s, i) => s + i.rawPct, 0) / coreItems.length : 0;

    const largeActual = largeItems.reduce((s, i) => s + i.actual, 0);
    const largeTarget = largeItems.reduce((s, i) => s + i.target, 0);
    const largeAvgPct = largeItems.length > 0 ? largeItems.reduce((s, i) => s + i.rawPct, 0) / largeItems.length : 0;

    const totalGap = displayItems.reduce((s, i) => s + i.gap, 0);
    const totalActual = coreActual + largeActual;
    const totalTarget = coreTarget + largeTarget;

    return {
      totalItems,
      hitCount,
      onPaceCount,
      behindCount,
      avgPct,
      coreCount: coreItems.length,
      coreActual,
      coreTarget,
      coreAvgPct,
      largeCount: largeItems.length,
      largeActual,
      largeTarget,
      largeAvgPct,
      totalGap,
      totalActual,
      totalTarget
    };
  }, [displayItems, pacing.timeGonePct]);

  // Top 5 Performers & Top 5 Priority Gaps
  const { topPerformers, biggestGaps } = useMemo(() => {
    const byPctDesc = [...displayItems].sort((a, b) => b.rawPct - a.rawPct);
    const byGapDesc = [...displayItems].filter(i => i.gap > 0).sort((a, b) => b.gap - a.gap);
    return {
      topPerformers: byPctDesc.slice(0, 5),
      biggestGaps: byGapDesc.slice(0, 5)
    };
  }, [displayItems]);

  // Filtered & sorted itemized items
  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return displayItems
      .filter(i => {
        if (q && !(i.code || '').toLowerCase().includes(q) && !(i.description || '').toLowerCase().includes(q)) {
          return false;
        }
        if (tierFilter !== 'all' && i.tier !== tierFilter) return false;
        if (paceFilter === 'hit' && i.rawPct < 100) return false;
        if (paceFilter === 'on_pace' && !(i.rawPct >= pacing.timeGonePct - 2 && i.rawPct < 100)) return false;
        if (paceFilter === 'behind' && i.rawPct >= pacing.timeGonePct - 2) return false;
        return true;
      })
      .sort((a, b) => {
        if (itemSort === 'pct-asc') return a.rawPct - b.rawPct;
        if (itemSort === 'pct-desc') return b.rawPct - a.rawPct;
        if (itemSort === 'gap-desc') return b.gap - a.gap;
        return a.fNum - b.fNum;
      });
  }, [displayItems, itemSearch, tierFilter, paceFilter, itemSort, pacing.timeGonePct]);

  // Team VD30 breakdown (sorted by VD30 %)
  const teamVd30ChartData = useMemo(() => {
    return [...(data.teamBreakdown || [])]
      .filter(t => t.vd30Target > 0)
      .sort((a, b) => b.vd30Pct - a.vd30Pct);
  }, [data.teamBreakdown]);

  // Scoped salesmen compliance matrix
  const scopedSalesmen = useMemo(() => {
    return data.scopedSalesmen.length > 0 ? data.scopedSalesmen : data.salesmen;
  }, [data.scopedSalesmen, data.salesmen]);

  const filteredReps = useMemo(() => {
    const q = repSearch.trim().toLowerCase();
    return scopedSalesmen
      .filter(s => s.vd30Target > 0)
      .map(s => {
        const vd30Pct = s.vd30Target > 0 ? (s.vd30 / s.vd30Target) * 100 : 0;
        const sttPct = s.target > 0 ? (s.mtdSales / s.target) * 100 : 0;
        // Also compute average item placement index across targeted items
        let sumItemPct = 0;
        let itemCount = 0;
        if (s.vd30TargetMap) {
          Object.keys(s.vd30TargetMap).forEach(k => {
            const tgt = s.vd30TargetMap[k] || 0;
            if (tgt > 0) {
              const base = k.split('_')[0];
              const act = s.vd30ActualMap?.[base] ?? s.vd30ActualMap?.[k] ?? 0;
              sumItemPct += Math.min((act / tgt) * 100, 100);
              itemCount++;
            }
          });
        }
        const avgPlacementPct = itemCount > 0 ? sumItemPct / itemCount : 0;
        const pace = getPaceStatus(avgPlacementPct, pacing.timeGonePct);
        return { ...s, vd30Pct, sttPct, avgPlacementPct, pace };
      })
      .filter(s => {
        if (q && !(s.name || '').toLowerCase().includes(q) && !String(s.id).toLowerCase().includes(q) && !(s.team || '').toLowerCase().includes(q)) {
          return false;
        }
        if (repModelFilter !== 'all' && s.type !== repModelFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const valA = repSortBy === 'vd30Pct' ? a.avgPlacementPct : (a[repSortBy] || 0);
        const valB = repSortBy === 'vd30Pct' ? b.avgPlacementPct : (b[repSortBy] || 0);
        const diff = valA - valB;
        return repSortDir === 'desc' ? -diff : diff;
      });
  }, [scopedSalesmen, repSearch, repModelFilter, repSortBy, repSortDir, pacing.timeGonePct]);

  // Eligible customers for currently selected VD30 item modal
  const selectedItemCustomers = useMemo(() => {
    if (!selectedItem) return [];
    const baseCode = (selectedItem.name || selectedItem.code || '').split('_')[0].toUpperCase();
    const fullCode = (selectedItem.code || '').toUpperCase();
    const baseCodeMatch = (selectedItem.name || selectedItem.code || '').match(/F0*(\d+)/i);
    const fNum = baseCodeMatch ? parseInt(baseCodeMatch[1], 10) : 1;
    const groupProducts = productsByVd30Code[selectedItem.code] || [];

    const eligible = customers.filter(c => {
      if (!c.isSariSariStore) return false;
      if (fNum >= 20 && fNum <= 30) return c.isLargeSariSariStore;
      return true;
    });

    return eligible.map(c => {
      let vdVolume = 0;
      let vdNetValue = 0;

      if (groupProducts.length > 0) {
        groupProducts.forEach((prod: any) => {
          const pSales = c.productSales?.[prod.product_code];
          if (pSales) {
            vdVolume += (pSales.volume || 0);
            vdNetValue += (pSales.netValue || 0);
          }
        });
      }

      const hasGroupProducts = groupProducts.length > 0;
      const isBought = hasGroupProducts
        ? (vdNetValue >= 1 || vdVolume >= 1)
        : (Array.isArray(c.vd30Bought) && (
            c.vd30Bought.includes(baseCode) ||
            c.vd30Bought.includes(fullCode) ||
            c.vd30Bought.some((code: string) => String(code).toUpperCase().startsWith(baseCode))
          ));

      return { ...c, vdVolume, vdNetValue, isVdBought: isBought };
    });
  }, [selectedItem, customers, productsByVd30Code]);

  const selectedProducts = selectedItem ? (productsByVd30Code[selectedItem.code] || []) : [];

  if (loading && data.salesmen.length === 0) {
    return <PageSkeleton />;
  }

  const canFilterTeams = (role === 'manager' || role === 'admin') && availableTeams.length > 0;
  const isManagement = role === 'admin' || role === 'manager' || role === 'supervisor';
  const showTeamChart = (role === 'manager' || role === 'admin') && teamVd30ChartData.length > 1;

  const overallPace = getPaceStatus(summaryStats.avgPct, pacing.timeGonePct);
  const corePace = getPaceStatus(summaryStats.coreAvgPct, pacing.timeGonePct);
  const largePace = getPaceStatus(summaryStats.largeAvgPct, pacing.timeGonePct);

  const handleRepSortToggle = (key: RepSortKey) => {
    if (repSortBy === key) setRepSortDir(d => (d === 'desc' ? 'asc' : 'desc'));
    else { setRepSortBy(key); setRepSortDir('desc'); }
  };

  return (
    <div className="animate-fade-in">
      {/* ─── Executive Header ─── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ fontSize: '12px', color: 'var(--accent-primary)', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '4px' }}>
            Distribution Execution BI • W{pacing.currentWeek} ({pacing.elapsedSellingDays}/{pacing.totalSellingDays}d • {pacing.timeGonePct.toFixed(0)}% Time Gone)
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '24px' }}>VD30 Performance</h2>
            {selectedTeam !== 'all' && (
              <span className="bi-badge" style={{ color: '#60a5fa', background: 'rgba(59, 130, 246, 0.16)', border: '1px solid rgba(59, 130, 246, 0.4)' }}>
                Team: {selectedTeam}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
          {isManagement && (
            <button
              type="button"
              onClick={() => exportVd30ToExcel(scopedSalesmen, data.refVd30Items, availableTeams, `VD30_Performance_${new Date().toISOString().split('T')[0]}.xlsx`)}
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
              title="Export VD30 Performance to Excel"
            >
              <Download size={15} /> Export Excel
            </button>
          )}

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

      {/* ─── 4-Card BI KPI Strip ─── */}
      <div className="bi-kpi-grid-4">
        <BiKpiCard
          label="Overall VD30 Index"
          value={`${summaryStats.avgPct.toFixed(1)}%`}
          subtitle={`${summaryStats.totalActual.toLocaleString()} / ${summaryStats.totalTarget.toLocaleString()} placements`}
          icon={<Target size={17} />}
          accentColor={overallPace.color}
          statusBadge={{
            text: overallPace.label,
            color: overallPace.color,
            bg: overallPace.bg,
            border: overallPace.border
          }}
          progress={{
            pct: summaryStats.avgPct,
            paceMarkerPct: pacing.timeGonePct,
            barColor: overallPace.color
          }}
        />

        <BiKpiCard
          label="Items Hit ≥ 100%"
          value={`${summaryStats.hitCount} / ${summaryStats.totalItems}`}
          subtitle={`On Pace: ${summaryStats.onPaceCount} • Behind: ${summaryStats.behindCount}`}
          icon={<CheckCircle2 size={17} />}
          accentColor="#10b981"
          statusBadge={{
            text: `${summaryStats.totalItems > 0 ? ((summaryStats.hitCount / summaryStats.totalItems) * 100).toFixed(0) : 0}% hit`,
            color: '#10b981',
            bg: 'rgba(16, 185, 129, 0.14)',
            border: 'rgba(16, 185, 129, 0.35)'
          }}
          progress={{
            pct: summaryStats.totalItems > 0 ? (summaryStats.hitCount / summaryStats.totalItems) * 100 : 0,
            barColor: '#10b981'
          }}
        />

        <BiKpiCard
          label="Core F01–F19 (All SSS)"
          value={`${summaryStats.coreAvgPct.toFixed(1)}%`}
          subtitle={`${summaryStats.coreActual.toLocaleString()} / ${summaryStats.coreTarget.toLocaleString()} (${summaryStats.coreCount} items)`}
          icon={<Layers size={17} />}
          accentColor="#38bdf8"
          statusBadge={{
            text: corePace.label,
            color: corePace.color,
            bg: corePace.bg,
            border: corePace.border
          }}
          progress={{
            pct: summaryStats.coreAvgPct,
            paceMarkerPct: pacing.timeGonePct,
            barColor: '#38bdf8'
          }}
        />

        {summaryStats.largeCount > 0 ? (
          <BiKpiCard
            label="Large SSS (F20–F30)"
            value={`${summaryStats.largeAvgPct.toFixed(1)}%`}
            subtitle={`${summaryStats.largeActual.toLocaleString()} / ${summaryStats.largeTarget.toLocaleString()} • Gap: ${summaryStats.totalGap.toLocaleString()}`}
            icon={<Store size={17} />}
            accentColor="#a855f7"
            statusBadge={{
              text: largePace.label,
              color: largePace.color,
              bg: largePace.bg,
              border: largePace.border
            }}
            progress={{
              pct: summaryStats.largeAvgPct,
              paceMarkerPct: pacing.timeGonePct,
              barColor: '#a855f7'
            }}
          />
        ) : (
          <BiKpiCard
            label="Remaining Placements"
            value={summaryStats.totalGap.toLocaleString()}
            subtitle={
              pacing.remainingSellingDays > 0
                ? `Need ~${Math.ceil(summaryStats.totalGap / pacing.remainingSellingDays).toLocaleString()} placements/day`
                : 'Remaining to hit all F01–F19 targets'
            }
            icon={<AlertTriangle size={17} />}
            accentColor={summaryStats.totalGap === 0 ? '#10b981' : '#f59e0b'}
          />
        )}
      </div>

      {/* ─── Dual-Mode Overall VD30 Achievement Chart ─── */}
      <div className="bi-panel" style={{ height: '390px', display: 'flex', flexDirection: 'column', marginBottom: '20px', minWidth: 0 }}>
        <div className="bi-panel-header">
          <div>
            <div className="bi-panel-title">
              <Award size={15} color="#3b82f6" />
              <span>Overall VD30 Achievement (F01–F30)</span>
            </div>
            <div className="bi-panel-subtitle">
              {chartMode === 'pct'
                ? `Normalized % Index across All SSS & Large SSS vs. ${pacing.timeGonePct.toFixed(0)}% Time-Gone • Click any bar to inspect`
                : 'Raw Target vs. Actual store placements • Click any bar to inspect'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div className="bi-segment-group">
              <button type="button" onClick={() => setChartMode('pct')} className={`bi-segment-btn ${chartMode === 'pct' ? 'active' : ''}`}>
                % Index
              </button>
              <button type="button" onClick={() => setChartMode('count')} className={`bi-segment-btn ${chartMode === 'count' ? 'active' : ''}`}>
                Counts
              </button>
            </div>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0 }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={displayItems}
              margin={{ top: 10, right: 12, left: -8, bottom: 4 }}
              onClick={(state: any) => {
                if (state?.activePayload?.[0]?.payload) {
                  setSelectedItem(state.activePayload[0].payload);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
              <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                domain={chartMode === 'pct' ? [0, 100] : [0, 'auto']}
                tickFormatter={v => chartMode === 'pct' ? `${v}%` : Number(v).toLocaleString()}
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
                labelFormatter={(label, payload) => {
                  const p = payload?.[0]?.payload;
                  return p?.description ? `${label} — ${p.description}` : String(label);
                }}
                formatter={(value: any, name: any, item: any) => {
                  const p = item?.payload;
                  if (chartMode === 'pct' && p) {
                    return [`${p.rawPct.toFixed(1)}% (${p.actual.toLocaleString()} / ${p.target.toLocaleString()} • Gap: ${p.gap.toLocaleString()})`, 'Placement Index'];
                  }
                  return [Number(value).toLocaleString(), String(name)];
                }}
              />

              {chartMode === 'pct' && pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                <ReferenceLine
                  y={pacing.timeGonePct}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: `Pace ${pacing.timeGonePct.toFixed(0)}%`, position: 'insideTopRight', fill: '#f59e0b', fontSize: 10 }}
                />
              )}

              {chartMode === 'pct' ? (
                <Bar name="Index" dataKey="cappedPct" radius={[4, 4, 0, 0]} maxBarSize={22} style={{ cursor: 'pointer' }}>
                  {displayItems.map((entry, idx) => (
                    <Cell key={idx} fill={entry.pace.color} />
                  ))}
                </Bar>
              ) : (
                <>
                  <Bar name="Target" dataKey="target" fill="rgba(148, 163, 184, 0.22)" radius={[4, 4, 0, 0]} style={{ cursor: 'pointer' }} />
                  <Bar name="Actual" dataKey="actual" fill="#3b82f6" radius={[4, 4, 0, 0]} style={{ cursor: 'pointer' }} />
                </>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ─── Management Analytical Row: Team VD30 Comparison + Priority Gap Spotlight ─── */}
      <div className={showTeamChart ? 'bi-grid-12' : ''} style={!showTeamChart ? { marginBottom: '20px' } : undefined}>
        {showTeamChart && (
          <div className="bi-span-5 bi-panel" style={{ height: '360px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="bi-panel-header">
              <div>
                <div className="bi-panel-title">
                  <Users size={15} color="#10b981" />
                  <span>Team VD30 Comparison</span>
                </div>
                <div className="bi-panel-subtitle">Overall placement % by team • Click bar to filter</div>
              </div>
              {selectedTeam !== 'all' && (
                <button type="button" onClick={() => setSelectedTeam('all')} className="bi-segment-btn" style={{ border: '1px solid rgba(148,163,184,0.2)', fontSize: '11px' }}>
                  Reset
                </button>
              )}
            </div>

            <div style={{ flex: 1, minHeight: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={teamVd30ChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                  onClick={(state: any) => {
                    const clicked = state?.activePayload?.[0]?.payload?.team;
                    if (clicked) setSelectedTeam(prev => (prev === clicked ? 'all' : clicked));
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} />
                  <YAxis type="category" dataKey="team" stroke="var(--text-main)" fontSize={11} tickLine={false} axisLine={false} width={78} />
                  <Tooltip
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)', borderRadius: '10px', fontSize: '12px', color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '4px' }}
                    itemStyle={{ color: '#e2e8f0' }}
                    formatter={(_val: any, _name: any, item: any) => {
                      const p = item?.payload;
                      return [`${p.vd30Pct.toFixed(1)}% (${p.vd30Actual.toLocaleString()} / ${p.vd30Target.toLocaleString()})`, 'VD30 Index'];
                    }}
                  />
                  {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                    <ReferenceLine x={pacing.timeGonePct} stroke="#f59e0b" strokeDasharray="4 4" />
                  )}
                  <Bar dataKey="vd30Pct" radius={[0, 5, 5, 0]} barSize={16} style={{ cursor: 'pointer' }}>
                    {teamVd30ChartData.map(entry => {
                      const tPace = getPaceStatus(entry.vd30Pct, pacing.timeGonePct);
                      const dimmed = selectedTeam !== 'all' && selectedTeam !== entry.team;
                      return <Cell key={entry.team} fill={tPace.color} fillOpacity={dimmed ? 0.28 : 0.95} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Top Performing vs. Biggest Gap Spotlight */}
        <div className={showTeamChart ? 'bi-span-7 bi-panel' : 'bi-panel'} style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="bi-panel-header" style={{ marginBottom: '12px' }}>
            <div>
              <div className="bi-panel-title">
                <AlertTriangle size={15} color="#f59e0b" />
                <span>Execution Spotlight — Leaders vs. Priority Gaps</span>
              </div>
              <div className="bi-panel-subtitle">Click any item to view SKUs, salesmen breakdown, and export non-buying stores</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px', flex: 1 }}>
            {/* Top 5 Performing */}
            <div style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '11px', padding: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
                Top 5 Highest Compliance
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {topPerformers.map(item => (
                  <div
                    key={item.code}
                    onClick={() => setSelectedItem(item)}
                    style={{ cursor: 'pointer', padding: '7px 9px', borderRadius: '8px', background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.08)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <strong style={{ color: '#34d399' }}>{item.name}</strong> {item.description}
                      </span>
                      <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 700, color: item.pace.color, flexShrink: 0 }}>
                        {item.rawPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="bi-progress-track" style={{ height: '4px' }}>
                      <div className="bi-progress-fill" style={{ width: `${item.cappedPct}%`, background: item.pace.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom 5 Biggest Placement Gaps */}
            <div style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(239, 68, 68, 0.22)', borderRadius: '11px', padding: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#f87171', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
                Top 5 Priority Placement Gaps
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {biggestGaps.length === 0 ? (
                  <div style={{ fontSize: '12px', color: '#34d399', padding: '20px', textAlign: 'center' }}>All VD30 targets hit!</div>
                ) : (
                  biggestGaps.map(item => (
                    <div
                      key={item.code}
                      onClick={() => setSelectedItem(item)}
                      style={{ cursor: 'pointer', padding: '7px 9px', borderRadius: '8px', background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.08)' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <strong style={{ color: '#f87171' }}>{item.name}</strong> {item.description}
                        </span>
                        <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: '#fbbf24', flexShrink: 0 }}>
                          -{item.gap.toLocaleString()} stores
                        </span>
                      </div>
                      <div className="bi-progress-track" style={{ height: '4px' }}>
                        <div className="bi-progress-fill" style={{ width: `${item.cappedPct}%`, background: item.pace.color }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Interactive Itemized Performance (F01–F30) ─── */}
      <div className="bi-panel" style={{ marginBottom: '20px' }}>
        <div className="bi-panel-header" style={{ marginBottom: '14px' }}>
          <div>
            <div className="bi-panel-title">
              <Layers size={15} color="#3b82f6" />
              <span>Itemized VD30 Performance</span>
              <span className="bi-badge tabular-nums" style={{ color: 'var(--text-muted)', background: 'rgba(148,163,184,0.12)' }}>
                {filteredItems.length} of {displayItems.length} items
              </span>
            </div>
            <div className="bi-panel-subtitle">Click any item to inspect SKUs, salesmen compliance, and export non-buying stores</div>
          </div>

          <div className="bi-segment-group">
            <button type="button" onClick={() => setItemViewMode('cards')} className={`bi-segment-btn ${itemViewMode === 'cards' ? 'active' : ''}`}>
              <LayoutGrid size={13} /> Cards
            </button>
            <button type="button" onClick={() => setItemViewMode('table')} className={`bi-segment-btn ${itemViewMode === 'table' ? 'active' : ''}`}>
              <Table2 size={13} /> BI Table
            </button>
          </div>
        </div>

        {/* Filter & Sort Toolbar */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ position: 'relative', flex: '1 1 210px', minWidth: '180px' }}>
            <Search size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              type="text"
              value={itemSearch}
              onChange={e => setItemSearch(e.target.value)}
              placeholder="Search F-code or product description..."
              style={{ paddingLeft: '36px', minHeight: '38px', fontSize: '13px' }}
            />
          </div>

          <div className="bi-segment-group">
            {([
              { key: 'all', label: 'All Tiers' },
              { key: 'core', label: 'F01–F19 All SSS' },
              { key: 'large', label: 'F20–F30 Large SSS' }
            ] as const).map(t => (
              <button key={t.key} type="button" onClick={() => setTierFilter(t.key)} className={`bi-segment-btn ${tierFilter === t.key ? 'active' : ''}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="bi-segment-group">
            {([
              { key: 'all', label: 'All Pace' },
              { key: 'hit', label: 'Hit' },
              { key: 'on_pace', label: 'On Pace' },
              { key: 'behind', label: 'Behind' }
            ] as const).map(p => (
              <button key={p.key} type="button" onClick={() => setPaceFilter(p.key)} className={`bi-segment-btn ${paceFilter === p.key ? 'active' : ''}`}>
                {p.label}
              </button>
            ))}
          </div>

          <select
            value={itemSort}
            onChange={e => setItemSort(e.target.value as ItemSortKey)}
            style={{ width: 'auto', minHeight: '38px', padding: '6px 12px', fontSize: '12px' }}
          >
            <option value="code">Sort: Code (F01–F30)</option>
            <option value="pct-asc">Sort: % Low → High</option>
            <option value="pct-desc">Sort: % High → Low</option>
            <option value="gap-desc">Sort: Biggest Gap</option>
          </select>
        </div>

        {/* Cards vs BI Table */}
        {filteredItems.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
            No VD30 items match the selected filters.
          </div>
        ) : itemViewMode === 'cards' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 255px), 1fr))', gap: '12px' }}>
            {filteredItems.map(item => (
              <div
                key={item.code}
                onClick={() => setSelectedItem(item)}
                className="active:scale-98"
                style={{
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(148, 163, 184, 0.14)',
                  borderTop: `2px solid ${item.pace.color}`,
                  borderRadius: '12px',
                  padding: '14px',
                  cursor: 'pointer',
                  transition: 'transform 0.15s ease, border-color 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <span style={{ fontWeight: 700, fontSize: '13px', color: '#f8fafc', fontFamily: 'monospace' }}>{item.code}</span>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <span
                      className="bi-badge"
                      style={{
                        fontSize: '9px',
                        padding: '1px 6px',
                        color: item.tier === 'large' ? '#c084fc' : '#38bdf8',
                        background: item.tier === 'large' ? 'rgba(168,85,247,0.14)' : 'rgba(56,189,248,0.12)'
                      }}
                    >
                      {item.tier === 'large' ? 'Large SSS' : 'All SSS'}
                    </span>
                    <span className="bi-badge tabular-nums" style={{ color: item.pace.color, background: item.pace.bg, border: `1px solid ${item.pace.border}` }}>
                      {item.rawPct.toFixed(0)}%
                    </span>
                  </div>
                </div>

                <div
                  title={item.description || 'No Description'}
                  style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', minHeight: '18px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {item.description || 'No Description'}
                </div>

                <div className="bi-progress-track" style={{ height: '6px', marginBottom: '8px' }}>
                  <div className="bi-progress-fill" style={{ width: `${item.cappedPct}%`, background: item.pace.color }} />
                  {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                    <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                  )}
                </div>

                <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span><strong style={{ color: '#f8fafc' }}>{item.actual.toLocaleString()}</strong> / {item.target.toLocaleString()}</span>
                  <span style={{ color: item.gap === 0 ? '#10b981' : '#fbbf24', fontWeight: 600 }}>
                    {item.gap === 0 ? 'Target Hit' : `Gap: ${item.gap.toLocaleString()}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="table-scroll-container" style={{ maxHeight: '540px', overflowY: 'auto', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.12)' }}>
            <table className="bi-table">
              <thead>
                <tr>
                  <th className="sticky-col sticky-col-shadow" style={{ minWidth: '240px' }}>VD30 Item</th>
                  <th>Tier</th>
                  <th>Actual</th>
                  <th>Target</th>
                  <th>Gap</th>
                  <th style={{ minWidth: '160px' }}>Compliance %</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Details</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {filteredItems.map(item => (
                  <tr key={item.code} onClick={() => setSelectedItem(item)} style={{ cursor: 'pointer' }}>
                    <td className="sticky-col sticky-col-shadow">
                      <div style={{ fontWeight: 700, fontSize: '12px', color: '#60a5fa', fontFamily: 'monospace' }}>{item.code}</div>
                      <div style={{ fontSize: '12px', color: '#f8fafc', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.description || 'No Description'}
                      </div>
                    </td>
                    <td>
                      <span
                        className="bi-badge"
                        style={{
                          color: item.tier === 'large' ? '#c084fc' : '#38bdf8',
                          background: item.tier === 'large' ? 'rgba(168,85,247,0.14)' : 'rgba(56,189,248,0.12)'
                        }}
                      >
                        {item.tier === 'large' ? 'Large SSS' : 'All SSS'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700 }}>{item.actual.toLocaleString()}</td>
                    <td>{item.target.toLocaleString()}</td>
                    <td style={{ color: item.gap === 0 ? '#10b981' : '#fbbf24', fontWeight: 600 }}>
                      {item.gap === 0 ? '0' : `-${item.gap.toLocaleString()}`}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div className="bi-progress-track" style={{ height: '6px', flex: 1 }}>
                          <div className="bi-progress-fill" style={{ width: `${item.cappedPct}%`, background: item.pace.color }} />
                          {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                            <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                          )}
                        </div>
                        <span style={{ fontWeight: 700, color: item.pace.color, minWidth: '42px', textAlign: 'right' }}>
                          {item.rawPct.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="bi-badge" style={{ color: item.pace.color, background: item.pace.bg, border: `1px solid ${item.pace.border}` }}>
                        {item.pace.label}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); setSelectedItem(item); }}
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
        )}
      </div>

      {/* ─── Collapsible Salesman VD30 Compliance Matrix (Management) ─── */}
      {isManagement && (
        <div className="bi-panel" style={{ marginBottom: '32px' }}>
          <div
            className="bi-panel-header"
            style={{ marginBottom: showRepMatrix ? '14px' : 0, cursor: 'pointer' }}
            onClick={() => setShowRepMatrix(s => !s)}
          >
            <div>
              <div className="bi-panel-title">
                <Users size={15} color="#a855f7" />
                <span>Salesman VD30 Compliance Matrix</span>
                <span className="bi-badge tabular-nums" style={{ color: 'var(--text-muted)', background: 'rgba(148,163,184,0.12)' }}>
                  {filteredReps.length} reps
                </span>
              </div>
              <div className="bi-panel-subtitle">Click any salesman row to open their full 2-column BI Profile & VD30 breakdown</div>
            </div>

            <button
              type="button"
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148,163,184,0.2)',
                background: 'rgba(15, 23, 42, 0.6)',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              {showRepMatrix ? <><ChevronUp size={14} /> Collapse</> : <><ChevronDown size={14} /> Expand</>}
            </button>
          </div>

          {showRepMatrix && (
            <>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '180px' }}>
                  <Search size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                  <input
                    type="text"
                    value={repSearch}
                    onChange={e => setRepSearch(e.target.value)}
                    placeholder="Search salesman name, ID, or team..."
                    style={{ paddingLeft: '36px', minHeight: '38px', fontSize: '13px' }}
                  />
                </div>

                <div className="bi-segment-group">
                  {(['all', 'Ex-Truck', 'Booking'] as const).map(m => (
                    <button key={m} type="button" onClick={() => setRepModelFilter(m)} className={`bi-segment-btn ${repModelFilter === m ? 'active' : ''}`}>
                      {m === 'all' ? 'All Models' : m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="table-scroll-container" style={{ maxHeight: '480px', overflowY: 'auto', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.12)' }}>
                <table className="bi-table">
                  <thead>
                    <tr>
                      <th className="sticky-col sticky-col-shadow" style={{ minWidth: '210px' }}>Salesman</th>
                      <th>Model / Team</th>
                      <th style={{ cursor: 'pointer' }} onClick={() => handleRepSortToggle('vd30')}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Items Hit <ArrowUpDown size={11} /></span>
                      </th>
                      <th style={{ cursor: 'pointer', minWidth: '165px' }} onClick={() => handleRepSortToggle('vd30Pct')}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Avg Placement % <ArrowUpDown size={11} /></span>
                      </th>
                      <th style={{ cursor: 'pointer' }} onClick={() => handleRepSortToggle('sttPct')}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>STT % <ArrowUpDown size={11} /></span>
                      </th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Profile</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {filteredReps.map(rep => (
                      <tr key={rep.id} onClick={() => setSelectedSalesmanModal(rep)} style={{ cursor: 'pointer' }}>
                        <td className="sticky-col sticky-col-shadow">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            {rep.photoURL ? (
                              <img src={rep.photoURL} alt={rep.name} style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                            ) : (
                              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px', flexShrink: 0 }}>
                                {(rep.name || '?').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: '13px', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rep.name}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{rep.id}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '12px', fontWeight: 500 }}>{rep.team || '—'}</div>
                          <div style={{ fontSize: '10px', color: rep.type === 'Ex-Truck' ? '#38bdf8' : '#34d399' }}>{rep.type}</div>
                        </td>
                        <td>
                          <span style={{ fontWeight: 700, color: rep.vd30 > 0 ? '#34d399' : 'var(--text-muted)' }}>{rep.vd30}</span>
                          <span style={{ color: 'var(--text-muted)' }}> / {rep.vd30Target}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div className="bi-progress-track" style={{ height: '6px', flex: 1 }}>
                              <div className="bi-progress-fill" style={{ width: `${Math.min(rep.avgPlacementPct, 100)}%`, background: rep.pace.color }} />
                              {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
                                <div className="bi-pace-marker" style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }} />
                              )}
                            </div>
                            <span style={{ fontWeight: 700, color: rep.pace.color, minWidth: '42px', textAlign: 'right' }}>
                              {rep.avgPlacementPct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{rep.sttPct.toFixed(1)}%</td>
                        <td>
                          <span className="bi-badge" style={{ color: rep.pace.color, background: rep.pace.bg, border: `1px solid ${rep.pace.border}` }}>
                            {rep.pace.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={e => { e.stopPropagation(); setSelectedSalesmanModal(rep); }}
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
            </>
          )}
        </div>
      )}

      {/* ─── Wide 2-Column VD30 Item Detail Modal ─── */}
      <Vd30ItemDetailModal
        item={selectedItem}
        products={selectedProducts}
        eligibleCustomers={selectedItemCustomers}
        scopedSalesmen={scopedSalesmen}
        pacing={pacing}
        isManagement={isManagement}
        onSelectSalesman={s => {
          setSelectedItem(null);
          setSelectedSalesmanModal(s);
        }}
        onClose={() => setSelectedItem(null)}
      />

      {/* ─── Wide 2-Column Salesman BI Profile Modal ─── */}
      <SalesmanDrilldownModal
        salesman={selectedSalesmanModal}
        vd30Catalog={data.vd30}
        pacing={pacing}
        onClose={() => setSelectedSalesmanModal(null)}
      />
    </div>
  );
};

export default VD30;
