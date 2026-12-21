import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';

export interface BiKpiCardProps {
  label: string;
  value: string | number;
  compactValue?: string | number;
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
  compactValue,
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
        padding: '14px',
        containerType: 'inline-size',
        minHeight: '126px',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        overflow: 'hidden',
        borderTop: `2px solid ${accentColor}`
      }}
    >
      {/* Top Row: Label + Icon (never collides with status badge on narrow phones) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px', marginBottom: '6px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0, flex: 1 }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              lineHeight: 1.25,
              wordBreak: 'break-word'
            }}
          >
            {label}
          </span>
          {statusBadge && (
            <div>
              <span
                className="bi-badge tabular-nums"
                style={{
                  color: statusBadge.color,
                  background: statusBadge.bg,
                  border: statusBadge.border ? `1px solid ${statusBadge.border}` : undefined,
                  fontSize: '10px',
                  padding: '1px 7px'
                }}
              >
                {statusBadge.text}
              </span>
            </div>
          )}
        </div>
        {icon && (
          <div
            style={{
              width: '28px',
              height: '28px',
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

      {/* Main Value (uses compactValue on <520px mobile when provided so zero ellipsis!) */}
      <div
        className="tabular-nums"
        title={fullValueTitle || String(value)}
        style={{
          fontSize: 'clamp(16px, 11.5cqi, 25px)',
          fontWeight: 700,
          color: 'var(--text-main)',
          letterSpacing: '-0.02em',
          lineHeight: 1.15,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          marginBottom: progress ? '9px' : '8px'
        }}
      >
        {compactValue !== undefined ? (
          <>
            <span className="bi-val-desktop">{value}</span>
            <span className="bi-val-mobile">{compactValue}</span>
          </>
        ) : (
          value
        )}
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

      {/* Footer Row: Wraps cleanly on narrow screens so subtitle & MoM never crush each other */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 8px', fontSize: '11px', marginTop: 'auto' }}>
        {subtitle && (
          <span
            style={{
              color: 'var(--text-muted)',
              lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%'
            }}
          >
            {subtitle}
          </span>
        )}

        {hasMom ? (
          <span
            className="tabular-nums"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              fontWeight: 600,
              fontSize: '10.5px',
              color: momPositiveGood ? '#10b981' : '#ef4444',
              flexShrink: 0
            }}
            title={`Change vs ${momDelta?.prevLabel || 'previous month'} snapshot`}
          >
            {momVal >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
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
