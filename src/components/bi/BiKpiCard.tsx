import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';

export interface BiKpiCardProps {
  label: string;
  value: string | number;
  fullValueTitle?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  accentColor?: string;
  statusBadge?: {
    text: string;
    color: string;
    bg: string;
    border?: string;
  };
  progress?: {
    pct: number;
    paceMarkerPct?: number;
    barColor?: string;
  };
  momDelta?: {
    pct: number | null;
    prevLabel?: string;
    invertColors?: boolean; // e.g., lower BSR is good
  };
  footerRight?: React.ReactNode;
}

export const BiKpiCard: React.FC<BiKpiCardProps> = ({
  label,
  value,
  fullValueTitle,
  subtitle,
  icon,
  accentColor = '#3b82f6',
  statusBadge,
  progress,
  momDelta,
  footerRight
}) => {
  const clampedPct = progress ? Math.min(Math.max(progress.pct, 0), 100) : 0;
  const clampedPace = progress?.paceMarkerPct !== undefined
    ? Math.min(Math.max(progress.paceMarkerPct, 0), 100)
    : undefined;

  const hasMom = momDelta && momDelta.pct !== null && Number.isFinite(momDelta.pct);
  const momVal = hasMom ? (momDelta!.pct as number) : 0;
  const momPositiveGood = momDelta?.invertColors ? momVal <= 0 : momVal >= 0;

  return (
    <div
      className="bi-panel interactive"
      style={{
        padding: '16px',
        containerType: 'inline-size',
        minHeight: '126px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        overflow: 'hidden',
        borderTop: `2px solid ${accentColor}`
      }}
    >
      {/* Top Row: Label + Badge / Icon */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {label}
          </span>
          {statusBadge && (
            <span
              className="bi-badge tabular-nums"
              style={{
                color: statusBadge.color,
                background: statusBadge.bg,
                border: statusBadge.border ? `1px solid ${statusBadge.border}` : undefined
              }}
            >
              {statusBadge.text}
            </span>
          )}
        </div>
        {icon && (
          <div
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: `${accentColor}1a`,
              border: `1px solid ${accentColor}38`,
              color: accentColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            {icon}
          </div>
        )}
      </div>

      {/* Main Value */}
      <div
        className="tabular-nums"
        title={fullValueTitle || String(value)}
        style={{
          fontSize: 'clamp(16px, 10.5cqi, 26px)',
          fontWeight: 700,
          color: 'var(--text-main)',
          letterSpacing: '-0.02em',
          lineHeight: 1.15,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          marginBottom: progress ? '10px' : '8px'
        }}
      >
        {value}
      </div>

      {/* Optional Progress Bar with Time-Gone Marker */}
      {progress && (
        <div style={{ marginBottom: '8px' }}>
          <div
            className="bi-progress-track"
            title={
              clampedPace !== undefined
                ? `Actual: ${progress.pct.toFixed(1)}% | Time-Gone Pace: ${clampedPace.toFixed(1)}%`
                : `${progress.pct.toFixed(1)}%`
            }
          >
            <div
              className="bi-progress-fill"
              style={{
                width: `${clampedPct}%`,
                background: progress.barColor || accentColor
              }}
            />
            {clampedPace !== undefined && clampedPace > 0 && clampedPace < 100 && (
              <div
                className="bi-pace-marker"
                style={{ left: `calc(${clampedPace}% - 1px)` }}
              />
            )}
          </div>
        </div>
      )}

      {/* Footer Row: Subtitle + MoM Delta / Right Meta */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', marginTop: 'auto' }}>
        <span
          style={{
            color: 'var(--text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {subtitle || ''}
        </span>

        {hasMom ? (
          <span
            className="tabular-nums"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              fontWeight: 600,
              color: momPositiveGood ? '#10b981' : '#ef4444',
              flexShrink: 0
            }}
            title={`Change vs ${momDelta?.prevLabel || 'previous month'} snapshot`}
          >
            {momVal >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {momVal >= 0 ? '+' : ''}{momVal.toFixed(1)}%
            {momDelta?.prevLabel ? ` vs ${momDelta.prevLabel}` : ''}
          </span>
        ) : (
          footerRight || null
        )}
      </div>
    </div>
  );
};

