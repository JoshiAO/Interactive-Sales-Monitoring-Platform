import React, { useState, useMemo } from 'react';
import {
  ComposedChart, Area, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { TrendingUp, Calendar, Info } from 'lucide-react';
import type { DailySalesPoint, WeeklySalesPoint } from '../../hooks/useDashboardData';
import { countSellingDaysUpTo, type SellingDaysPacing } from '../../utils/dateUtils';
import { formatCompactPeso, formatPeso } from './biFormatters';

interface SalesTrendChartProps {
  dailySales: DailySalesPoint[];
  weeklySales: WeeklySalesPoint[];
  target: number;
  pacing: SellingDaysPacing;
  weekMapping?: Record<string, { start: string; end: string }>;
  height?: number;
}

export const SalesTrendChart: React.FC<SalesTrendChartProps> = ({
  dailySales,
  weeklySales,
  target,
  pacing,
  weekMapping,
  height = 320
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'weekly'>('daily');
  const [metricMode, setMetricMode] = useState<'net' | 'vol'>('net');

  // Build Daily Cumulative vs Linear Target Pace series
  const dailySeries = useMemo(() => {
    if (dailySales.length === 0) return [];
    const totalDays = Math.max(pacing.totalSellingDays, 1);
    const dailyTargetStep = target / totalDays;

    return dailySales.map((d, idx) => {
      const parts = d.date.split('-').map(Number);
      let sellingDaysUpToDate = idx + 1;
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        const count = countSellingDaysUpTo(parts[0], parts[1], parts[2], weekMapping);
        sellingDaysUpToDate = Math.max(count, 1);
      }

      return {
        label: d.label,
        date: d.date,
        dailyVal: metricMode === 'net' ? d.net : d.vol,
        cumVal: metricMode === 'net' ? d.cumNet : d.cumVol,
        idealPace: metricMode === 'net' ? Math.round(dailyTargetStep * Math.min(sellingDaysUpToDate, totalDays)) : undefined
      };
    });
  }, [dailySales, target, pacing.totalSellingDays, metricMode, weekMapping]);

  const weeklySeries = useMemo(() => {
    if (weeklySales.length === 0) return [];
    const weeklyTarget = weeklySales.length > 0 ? target / Math.max(weeklySales.length, 4) : 0;
    return weeklySales.map(w => ({
      label: w.week,
      val: metricMode === 'net' ? w.net : w.vol,
      weeklyTarget: metricMode === 'net' ? Math.round(weeklyTarget) : undefined
    }));
  }, [weeklySales, target, metricMode]);

  const hasData = viewMode === 'daily' ? dailySeries.length > 0 : weeklySeries.length > 0;

  const seriesColorMap: Record<string, string> = {
    cumVal: '#60a5fa',
    val: '#60a5fa',
    dailyVal: '#34d399',
    idealPace: '#fbbf24',
    weeklyTarget: '#fbbf24'
  };

  const renderCustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    return (
      <div
        className="tabular-nums"
        style={{
          backgroundColor: 'rgba(15, 23, 42, 0.97)',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          borderRadius: '10px',
          padding: '10px 13px',
          fontSize: '12px',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
          minWidth: '195px'
        }}
      >
        <div style={{ color: '#f8fafc', fontWeight: 700, marginBottom: '7px', borderBottom: '1px solid rgba(148,163,184,0.14)', paddingBottom: '5px' }}>
          {label}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          {payload.map((entry: any, idx: number) => {
            const key = String(entry.dataKey || '');
            const color = seriesColorMap[key] || '#f8fafc';
            const num = Number(entry.value) || 0;
            const formatted = metricMode === 'net'
              ? formatPeso(num, 0)
              : `${num.toLocaleString(undefined, { maximumFractionDigits: 1 })} CS`;

            return (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color, fontWeight: 600 }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0 }} />
                  {entry.name}
                </span>
                <span style={{ color, fontWeight: 700 }}>{formatted}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="bi-panel" style={{ height: `${height + 76}px`, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div className="bi-panel-header">
        <div>
          <div className="bi-panel-title">
            <TrendingUp size={15} color="#3b82f6" />
            <span>Sales Trajectory vs. Pace</span>
          </div>
          <div className="bi-panel-subtitle">
            {viewMode === 'daily'
              ? (metricMode === 'net'
                ? `Cumulative MTD Net Value against ${pacing.fromWeekConfig ? 'Week Config' : 'Mon–Sat'} ideal pace line`
                : 'Cumulative MTD Volume (Cases) & daily run')
              : 'Weekly invoiced breakdown'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="bi-segment-group">
            <button type="button" onClick={() => setViewMode('daily')} className={`bi-segment-btn ${viewMode === 'daily' ? 'active' : ''}`}>
              Daily
            </button>
            <button type="button" onClick={() => setViewMode('weekly')} className={`bi-segment-btn ${viewMode === 'weekly' ? 'active' : ''}`}>
              Weekly
            </button>
          </div>
          <div className="bi-segment-group">
            <button type="button" onClick={() => setMetricMode('net')} className={`bi-segment-btn ${metricMode === 'net' ? 'active' : ''}`}>
              ₱ Value
            </button>
            <button type="button" onClick={() => setMetricMode('vol')} className={`bi-segment-btn ${metricMode === 'vol' ? 'active' : ''}`}>
              Cases
            </button>
          </div>
        </div>
      </div>

      {!hasData ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '24px',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.45)',
            border: '1px dashed rgba(148, 163, 184, 0.2)',
            gap: '8px'
          }}
        >
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.14)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Calendar size={20} />
          </div>
          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>
            Daily & Weekly Trend Ready
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', maxWidth: '380px', lineHeight: 1.5 }}>
            Re-upload your latest <strong>Net Invoiced</strong> file in Data Management to populate daily cumulative vs. target pace curves and weekly breakdowns.
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#60a5fa', marginTop: '4px' }}>
            <Info size={13} /> Automatic tracking is now enabled on all future uploads.
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0 }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {viewMode === 'daily' ? (
              <ComposedChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="biCumSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={62}
                  tickFormatter={v => metricMode === 'net' ? formatCompactPeso(v) : `${Number(v).toLocaleString()}`}
                />
                <Tooltip content={renderCustomTooltip} />
                <Bar
                  name={metricMode === 'net' ? 'Daily Invoiced' : 'Daily Volume'}
                  dataKey="dailyVal"
                  fill="rgba(16, 185, 129, 0.35)"
                  radius={[3, 3, 0, 0]}
                  barSize={14}
                />
                <Area
                  type="monotone"
                  name={metricMode === 'net' ? 'Cumulative MTD' : 'Cumulative Cases'}
                  dataKey="cumVal"
                  stroke="#3b82f6"
                  strokeWidth={2.5}
                  fill="url(#biCumSalesGrad)"
                />
                {metricMode === 'net' && target > 0 && (
                  <Line
                    type="monotone"
                    name="Ideal Pace Target"
                    dataKey="idealPace"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={false}
                  />
                )}
              </ComposedChart>
            ) : (
              <ComposedChart data={weeklySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={62}
                  tickFormatter={v => metricMode === 'net' ? formatCompactPeso(v) : `${Number(v).toLocaleString()}`}
                />
                <Tooltip content={renderCustomTooltip} />
                <Bar
                  name={metricMode === 'net' ? 'Weekly Net Value' : 'Weekly Volume'}
                  dataKey="val"
                  fill="#3b82f6"
                  radius={[6, 6, 0, 0]}
                  barSize={44}
                />
                {metricMode === 'net' && target > 0 && (
                  <Line
                    type="monotone"
                    name="Avg Weekly Target"
                    dataKey="weeklyTarget"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={false}
                  />
                )}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

