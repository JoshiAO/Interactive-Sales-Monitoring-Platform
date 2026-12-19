import React from 'react';
import { CalendarClock, Gauge, Flame, TrendingUp } from 'lucide-react';
import type { SellingDaysPacing, PaceStatus } from '../../utils/dateUtils';
import { formatCompactPeso, formatPeso } from './biFormatters';

interface PacingBannerProps {
  pacing: SellingDaysPacing;
  mtdSales: number;
  target: number;
  balance: number;
  sttPct: number;
  paceStatus: PaceStatus;
  cobDate?: string;
}

export const PacingBanner: React.FC<PacingBannerProps> = ({
  pacing,
  mtdSales,
  target,
  balance,
  sttPct,
  paceStatus,
  cobDate
}) => {
  const currentDailyRate = pacing.elapsedSellingDays > 0 ? mtdSales / pacing.elapsedSellingDays : 0;
  const requiredDailyRate = pacing.remainingSellingDays > 0 ? balance / pacing.remainingSellingDays : balance;
  const projectedEom = currentDailyRate * pacing.totalSellingDays;
  const projectedPct = target > 0 ? (projectedEom / target) * 100 : 0;
  const varianceSign = paceStatus.variance >= 0 ? '+' : '';

  return (
    <div className="bi-pacing-bar">
      {/* Column 1: Time-Gone & Pace Progress */}
      <div style={{ gridColumn: 'span 1', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
            <CalendarClock size={14} color="#3b82f6" />
            <span>{pacing.monthLabel}</span>
            {!pacing.isHistorical && (
              <span
                className="bi-badge"
                style={{ fontSize: '10px', padding: '1px 6px', color: '#93c5fd', background: 'rgba(59, 130, 246, 0.14)', border: '1px solid rgba(59, 130, 246, 0.3)' }}
                title={pacing.rangesSummary}
              >
                W{pacing.currentWeek}
              </span>
            )}
            {cobDate && !pacing.isHistorical && (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>
                (COB {cobDate})
              </span>
            )}
          </div>
          <span
            className="bi-badge tabular-nums"
            style={{
              color: paceStatus.color,
              background: paceStatus.bg,
              border: `1px solid ${paceStatus.border}`
            }}
          >
            {paceStatus.label} ({varianceSign}{paceStatus.variance.toFixed(1)} pts)
          </span>
        </div>

        <div className="bi-progress-track" style={{ height: '7px' }}>
          <div
            className="bi-progress-fill"
            style={{
              width: `${Math.min(sttPct, 100)}%`,
              background: `linear-gradient(90deg, ${paceStatus.color}, #3b82f6)`
            }}
          />
          {pacing.timeGonePct > 0 && pacing.timeGonePct < 100 && (
            <div
              className="bi-pace-marker"
              style={{ left: `calc(${pacing.timeGonePct}% - 1px)` }}
              title={`Time Gone: ${pacing.timeGonePct.toFixed(1)}%`}
            />
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }} className="tabular-nums">
          <span title={pacing.rangesSummary}>
            Selling Days: <strong style={{ color: 'var(--text-main)' }}>{pacing.elapsedSellingDays}/{pacing.totalSellingDays}</strong> ({pacing.fromWeekConfig ? 'Week Config' : 'Mon–Sat'})
          </span>
          <span>
            Time Gone: <strong style={{ color: '#f8fafc' }}>{pacing.timeGonePct.toFixed(1)}%</strong> • {pacing.remainingSellingDays}d left
          </span>
        </div>
      </div>

      {/* Column 2: Current Daily Run-Rate */}
      <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
          <Gauge size={13} color="#38bdf8" />
          <span>Current Run-Rate</span>
        </div>
        <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }} title={formatPeso(currentDailyRate)}>
          {formatCompactPeso(currentDailyRate)}<span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>/day</span>
        </div>
        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
          Avg across {pacing.elapsedSellingDays} selling {pacing.elapsedSellingDays === 1 ? 'day' : 'days'}
        </div>
      </div>

      {/* Column 3: Required Daily Run-Rate */}
      <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
          <Flame size={13} color={requiredDailyRate > currentDailyRate * 1.15 && pacing.remainingSellingDays > 0 ? '#f59e0b' : '#10b981'} />
          <span>Required to Hit</span>
        </div>
        <div
          className="tabular-nums"
          style={{
            fontSize: '16px',
            fontWeight: 700,
            color: balance <= 0 ? '#10b981' : (requiredDailyRate > currentDailyRate * 1.25 ? '#f59e0b' : 'var(--text-main)')
          }}
          title={formatPeso(requiredDailyRate)}
        >
          {pacing.remainingSellingDays > 0
            ? <>{formatCompactPeso(requiredDailyRate)}<span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>/day</span></>
            : (balance <= 0 ? 'Achieved' : formatCompactPeso(balance))
          }
        </div>
        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
          {pacing.remainingSellingDays > 0 ? `Over ${pacing.remainingSellingDays} remaining days` : 'Month concluded'}
        </div>
      </div>

      {/* Column 4: Projected EOM Landing */}
      <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
          <TrendingUp size={13} color={projectedPct >= 100 ? '#10b981' : projectedPct >= 85 ? '#f59e0b' : '#ef4444'} />
          <span>{pacing.isHistorical ? 'Final Landing' : 'Projected EOM'}</span>
        </div>
        <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }} title={formatPeso(projectedEom)}>
          {formatCompactPeso(projectedEom)}
        </div>
        <div
          className="tabular-nums"
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: projectedPct >= 100 ? '#10b981' : projectedPct >= 85 ? '#f59e0b' : '#ef4444',
            marginTop: '2px'
          }}
        >
          {projectedPct.toFixed(1)}% of Target
        </div>
      </div>

      {/* Column 5: Target Gap */}
      <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '14px' }}>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
          Ideal MTD Target
        </div>
        <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }} title={formatPeso((target * pacing.timeGonePct) / 100)}>
          {formatCompactPeso((target * pacing.timeGonePct) / 100)}
        </div>
        <div
          className="tabular-nums"
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: mtdSales >= (target * pacing.timeGonePct) / 100 ? '#10b981' : '#ef4444',
            marginTop: '2px'
          }}
        >
          {mtdSales >= (target * pacing.timeGonePct) / 100 ? '+' : ''}
          {formatCompactPeso(mtdSales - (target * pacing.timeGonePct) / 100)} vs pace
        </div>
      </div>
    </div>
  );
};

