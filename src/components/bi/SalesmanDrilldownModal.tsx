import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Target, Users, Box, AlertTriangle, Repeat, Layers, Store,
  Gauge, TrendingUp, Truck, ClipboardList, ShieldCheck, CheckCircle2
} from 'lucide-react';
import { getPaceStatus, type SellingDaysPacing } from '../../utils/dateUtils';
import { formatPeso, formatCompactPeso } from './biFormatters';

interface SalesmanDrilldownModalProps {
  salesman: any | null;
  vd30Catalog: any[];
  pacing: SellingDaysPacing;
  onClose: () => void;
}

const RadialGauge: React.FC<{
  label: string;
  pct: number;
  color: string;
  sublabel?: string;
}> = ({ label, pct, color, sublabel }) => {
  const size = 68;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(Math.max(pct, 0), 100);
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', minWidth: '72px' }}>
      <div style={{ position: 'relative', width: `${size}px`, height: `${size}px` }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: 'stroke-dashoffset 0.55s cubic-bezier(0.16, 1, 0.3, 1)',
              filter: `drop-shadow(0 0 6px ${color}66)`
            }}
          />
        </svg>
        <div
          className="tabular-nums"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: 800, color: '#f8fafc', lineHeight: 1 }}>
            {pct.toFixed(0)}%
          </span>
          {sublabel && (
            <span style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </span>
    </div>
  );
};

export const SalesmanDrilldownModal: React.FC<SalesmanDrilldownModalProps> = ({
  salesman,
  vd30Catalog,
  pacing,
  onClose
}) => {
  const [rightPanelTab, setRightPanelTab] = useState<'vd30' | 'channels'>('vd30');
  const [vd30Filter, setVd30Filter] = useState<'all' | 'behind' | 'hit'>('all');

  useEffect(() => {
    if (!salesman) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [salesman, onClose]);

  const timeGonePct = pacing.timeGonePct;

  const vd30Rows = useMemo(() => {
    if (!salesman?.vd30TargetMap) return [];
    return Object.keys(salesman.vd30TargetMap)
      .map(k => {
        const itemName = k.split('_')[0];
        const target = salesman.vd30TargetMap[k] || 0;
        const actual = salesman.vd30ActualMap?.[itemName] ?? salesman.vd30ActualMap?.[k] ?? 0;
        const pct = target > 0 ? (actual / target) * 100 : 0;
        return {
          name: itemName,
          description: vd30Catalog.find(v => v.name === itemName)?.description || '',
          target,
          actual,
          pct
        };
      })
      .filter(r => r.target > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [salesman, vd30Catalog]);

  const filteredVd30Rows = useMemo(() => {
    if (vd30Filter === 'hit') return vd30Rows.filter(r => r.pct >= 100);
    if (vd30Filter === 'behind') return vd30Rows.filter(r => r.pct < timeGonePct);
    return vd30Rows;
  }, [vd30Rows, vd30Filter, timeGonePct]);

  const vd30Stats = useMemo(() => {
    const total = vd30Rows.length;
    const hit = vd30Rows.filter(r => r.pct >= 100).length;
    const onPace = vd30Rows.filter(r => r.pct >= timeGonePct && r.pct < 100).length;
    const behind = vd30Rows.filter(r => r.pct < timeGonePct).length;
    const avgPct = total > 0 ? vd30Rows.reduce((s, r) => s + r.pct, 0) / total : 0;
    return { total, hit, onPace, behind, avgPct };
  }, [vd30Rows, timeGonePct]);

  const topCategories = useMemo(() => {
    if (!salesman?.categories) return [];
    const total = Object.values(salesman.categories).reduce((sum: number, v: any) => sum + (Number(v) || 0), 0) as number;
    return Object.entries(salesman.categories)
      .map(([name, val]) => ({
        name,
        value: Number(val) || 0,
        share: total > 0 ? ((Number(val) || 0) / total) * 100 : 0
      }))
      .filter(c => c.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [salesman]);

  const topChannels = useMemo(() => {
    if (!salesman?.channels) return [];
    const total = Object.values(salesman.channels).reduce((sum: number, v: any) => sum + (Number(v) || 0), 0) as number;
    return Object.entries(salesman.channels)
      .map(([name, val]) => ({
        name,
        value: Number(val) || 0,
        share: total > 0 ? ((Number(val) || 0) / total) * 100 : 0
      }))
      .filter(c => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [salesman]);

  if (!salesman) return null;

  const sttPct = salesman.target > 0 ? (salesman.mtdSales / salesman.target) * 100 : 0;
  const ubaPct = salesman.ubaTarget > 0 ? (salesman.uba / salesman.ubaTarget) * 100 : 0;
  const vd30Pct = salesman.vd30Target > 0 ? (salesman.vd30 / salesman.vd30Target) * 100 : 0;
  const sttPace = getPaceStatus(sttPct, timeGonePct);
  const ubaPace = getPaceStatus(ubaPct, timeGonePct);
  const vd30Color = vd30Pct >= 80 ? '#10b981' : vd30Pct >= 50 ? '#a855f7' : '#f59e0b';

  const balance = Math.max((salesman.target || 0) - (salesman.mtdSales || 0), 0);
  const strikeRate = salesman.cml > 0 ? (salesman.uba / salesman.cml) * 100 : 0;

  const freq = salesman.frequency || { f1: 0, f2: 0, f3: 0, f4: 0 };
  const freqTotal = freq.f1 + freq.f2 + freq.f3 + freq.f4;
  const repeatBuyers = freq.f2 + freq.f3 + freq.f4;
  const buyingFreqRate = freqTotal > 0 ? (repeatBuyers / freqTotal) * 100 : 0;

  const effectiveDrops = salesman.dropCount > 0 ? salesman.dropCount : (freqTotal > 0 ? (freq.f1 + freq.f2 * 2 + freq.f3 * 3 + freq.f4 * 4) : (salesman.uba || 0));
  const dropSize = effectiveDrops > 0 ? (salesman.mtdSales || 0) / effectiveDrops : 0;
  const casesPerDrop = effectiveDrops > 0 ? (salesman.mtdVolume || 0) / effectiveDrops : 0;

  const bsrPct = (salesman.mtdSales + (salesman.bsr || 0)) > 0
    ? ((salesman.bsr || 0) / (salesman.mtdSales + (salesman.bsr || 0))) * 100
    : 0;
  const bsrColor = bsrPct <= 1.5 ? '#10b981' : bsrPct <= 3 ? '#f59e0b' : '#ef4444';

  const dailyRunRate = pacing.elapsedSellingDays > 0 ? (salesman.mtdSales || 0) / pacing.elapsedSellingDays : 0;
  const reqDailyRate = pacing.remainingSellingDays > 0 ? balance / pacing.remainingSellingDays : balance;
  const projectedEom = dailyRunRate * pacing.totalSellingDays;
  const projectedPct = salesman.target > 0 ? (projectedEom / salesman.target) * 100 : 0;

  const isExTruck = salesman.type === 'Ex-Truck';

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
          boxShadow: `0 25px 70px rgba(0, 0, 0, 0.65), 0 0 40px ${sttPace.color}18`
        }}
      >
        {/* ─── Executive Gradient Hero Header ─── */}
        <div
          style={{
            position: 'relative',
            padding: '20px 24px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
            background: `radial-gradient(circle at 12% 20%, ${sttPace.color}24 0%, transparent 45%), radial-gradient(circle at 88% 15%, rgba(59, 130, 246, 0.16) 0%, transparent 45%), rgba(15, 23, 42, 0.9)`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '18px',
            flexWrap: 'wrap',
            flexShrink: 0
          }}
        >
          {/* Left Identity */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0, flex: '1 1 320px' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                padding: '3px',
                background: `linear-gradient(135deg, ${sttPace.color}, #3b82f6)`,
                boxShadow: `0 0 22px ${sttPace.color}44`,
                flexShrink: 0
              }}
            >
              {salesman.photoURL ? (
                <img
                  src={salesman.photoURL}
                  alt={salesman.name}
                  style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', display: 'block', background: '#0f172a' }}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: '#0f172a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '24px',
                    fontWeight: 800,
                    color: '#60a5fa'
                  }}
                >
                  {(salesman.name || '?').charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#f8fafc', letterSpacing: '-0.02em' }}>
                  {salesman.name}
                </h2>
                <span
                  className="bi-badge tabular-nums"
                  style={{ color: sttPace.color, background: sttPace.bg, border: `1px solid ${sttPace.border}` }}
                >
                  {sttPace.label} ({sttPace.variance >= 0 ? '+' : ''}{sttPace.variance.toFixed(1)} pts)
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
                <span className="bi-badge" style={{ color: '#cbd5e1', background: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.2)' }}>
                  {salesman.id}
                </span>
                {salesman.team && (
                  <span className="bi-badge" style={{ color: '#93c5fd', background: 'rgba(59,130,246,0.14)', border: '1px solid rgba(59,130,246,0.3)' }}>
                    {salesman.team}
                  </span>
                )}
                <span
                  className="bi-badge"
                  style={{
                    color: isExTruck ? '#38bdf8' : '#34d399',
                    background: isExTruck ? 'rgba(56,189,248,0.12)' : 'rgba(52,211,153,0.12)',
                    border: `1px solid ${isExTruck ? 'rgba(56,189,248,0.3)' : 'rgba(52,211,153,0.3)'}`
                  }}
                >
                  {isExTruck ? <Truck size={11} /> : <ClipboardList size={11} />}
                  {salesman.type || 'Unknown'}
                </span>
                {salesman.supervisor && salesman.supervisor !== 'Unknown' && (
                  <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                    Sup: <strong style={{ color: '#e2e8f0', fontWeight: 600 }}>{salesman.supervisor}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Radial Gauges + Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <RadialGauge label="STT" pct={sttPct} color={sttPace.color} />
              <RadialGauge label="UBA" pct={ubaPct} color={ubaPace.color} />
              <RadialGauge label="VD30" pct={vd30Pct} color={vd30Color} sublabel={`${salesman.vd30 || 0}/${salesman.vd30Target || 0}`} />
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
                cursor: 'pointer',
                marginLeft: '4px'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ─── Scrollable 2-Column BI Workspace ─── */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
          <div className="bi-modal-split">
            {/* LEFT COLUMN: KPI Grid + Personal Pacing + Buying Frequency + Top Categories */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
              {/* 2x2 Executive KPI Tiles */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                {/* STT */}
                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: `2px solid ${sttPace.color}`, borderRadius: '12px', padding: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>STT Net Value</span>
                    <Target size={14} color={sttPace.color} />
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: '#f8fafc', marginBottom: '6px' }} title={formatPeso(salesman.mtdSales || 0)}>
                    {formatCompactPeso(salesman.mtdSales || 0)}
                  </div>
                  <div className="bi-progress-track" style={{ height: '5px', marginBottom: '6px' }}>
                    <div className="bi-progress-fill" style={{ width: `${Math.min(sttPct, 100)}%`, background: sttPace.color }} />
                    {timeGonePct > 0 && timeGonePct < 100 && (
                      <div className="bi-pace-marker" style={{ left: `calc(${timeGonePct}% - 1px)` }} />
                    )}
                  </div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>Tgt: {formatCompactPeso(salesman.target || 0)}</span>
                    <span>Bal: {formatCompactPeso(balance)}</span>
                  </div>
                </div>

                {/* UBA */}
                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: `2px solid ${ubaPace.color}`, borderRadius: '12px', padding: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>UBA Coverage</span>
                    <Users size={14} color={ubaPace.color} />
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: '#f8fafc', marginBottom: '6px' }}>
                    {(salesman.uba || 0).toLocaleString()} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>/ {(salesman.ubaTarget || 0).toLocaleString()}</span>
                  </div>
                  <div className="bi-progress-track" style={{ height: '5px', marginBottom: '6px' }}>
                    <div className="bi-progress-fill" style={{ width: `${Math.min(ubaPct, 100)}%`, background: ubaPace.color }} />
                    {timeGonePct > 0 && timeGonePct < 100 && (
                      <div className="bi-pace-marker" style={{ left: `calc(${timeGonePct}% - 1px)` }} />
                    )}
                  </div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>CML: {(salesman.cml || 0).toLocaleString()}</span>
                    <span>Strike: <strong style={{ color: '#e2e8f0' }}>{strikeRate.toFixed(1)}%</strong></span>
                  </div>
                </div>

                {/* Volume & Drop Size */}
                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: '2px solid #8b5cf6', borderRadius: '12px', padding: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Drop Size ({salesman.isExactDrops ? 'Exact' : 'Est.'})</span>
                    <Box size={14} color="#a78bfa" />
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: '#f8fafc', marginBottom: '4px' }} title={`${formatPeso(dropSize)} across ${effectiveDrops.toLocaleString()} drops`}>
                    {formatCompactPeso(dropSize)}<span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>/drop</span>
                  </div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>Vol: {(salesman.mtdVolume || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })} CS</span>
                    <span>{casesPerDrop.toFixed(1)} CS/drop</span>
                  </div>
                </div>

                {/* Returns Health */}
                <div style={{ background: 'rgba(30, 41, 59, 0.55)', border: '1px solid rgba(148,163,184,0.12)', borderTop: `2px solid ${bsrColor}`, borderRadius: '12px', padding: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Returns Health</span>
                    <AlertTriangle size={14} color={bsrColor} />
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: bsrColor, marginBottom: '4px' }}>
                    BSR {bsrPct.toFixed(2)}%
                  </div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>BSR: {formatCompactPeso(salesman.bsr || 0)}</span>
                    <span>GSR: {formatCompactPeso(salesman.gsr || 0)}</span>
                  </div>
                </div>
              </div>

              {/* Personal Selling-Day Run-Rate & EOM Projection */}
              <div
                style={{
                  background: 'linear-gradient(90deg, rgba(30, 41, 59, 0.65) 0%, rgba(15, 23, 42, 0.75) 100%)',
                  border: '1px solid rgba(59, 130, 246, 0.22)',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '10px'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                    <Gauge size={12} color="#38bdf8" /> Run-Rate
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', marginTop: '3px' }}>
                    {formatCompactPeso(dailyRunRate)}<span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 400 }}>/d</span>
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{pacing.elapsedSellingDays}/{pacing.totalSellingDays}d elapsed</div>
                </div>

                <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '10px' }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Required / Day</div>
                  <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700, color: balance <= 0 ? '#10b981' : '#f59e0b', marginTop: '3px' }}>
                    {balance <= 0 ? 'Achieved' : `${formatCompactPeso(reqDailyRate)}/d`}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{pacing.remainingSellingDays}d remaining</div>
                </div>

                <div style={{ borderLeft: '1px solid rgba(148,163,184,0.12)', paddingLeft: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                    <TrendingUp size={12} color={projectedPct >= 100 ? '#10b981' : '#f59e0b'} /> Proj. EOM
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700, color: projectedPct >= 100 ? '#10b981' : projectedPct >= 85 ? '#f59e0b' : '#ef4444', marginTop: '3px' }}>
                    {formatCompactPeso(projectedEom)}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{projectedPct.toFixed(1)}% of tgt</div>
                </div>
              </div>

              {/* Buying Frequency Panel (F1-F4) */}
              <div style={{ background: 'rgba(30, 41, 59, 0.45)', border: '1px solid rgba(148,163,184,0.12)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#f8fafc' }}>
                    <Repeat size={14} color="#a855f7" />
                    <span>Buying Frequency Breakdown</span>
                  </div>
                  <span className="bi-badge tabular-nums" style={{ color: '#c084fc', background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.35)' }}>
                    Rate: {buyingFreqRate.toFixed(1)}%
                  </span>
                </div>

                {/* Proportional Stacked Bar */}
                <div style={{ display: 'flex', height: '8px', borderRadius: '999px', overflow: 'hidden', background: 'rgba(148,163,184,0.14)', marginBottom: '10px' }}>
                  {([
                    { val: freq.f1, color: '#64748b' },
                    { val: freq.f2, color: '#3b82f6' },
                    { val: freq.f3, color: '#10b981' },
                    { val: freq.f4, color: '#a855f7' }
                  ]).map((seg, i) => (
                    <div
                      key={i}
                      style={{
                        width: `${freqTotal > 0 ? (seg.val / freqTotal) * 100 : 0}%`,
                        background: seg.color,
                        transition: 'width 0.4s ease'
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                  {([
                    { key: 'F1', label: '1 wk', val: freq.f1, color: '#94a3b8' },
                    { key: 'F2', label: '2 wks', val: freq.f2, color: '#60a5fa' },
                    { key: 'F3', label: '3 wks', val: freq.f3, color: '#34d399' },
                    { key: 'F4', label: '4+ wks', val: freq.f4, color: '#c084fc' }
                  ]).map(f => {
                    const share = freqTotal > 0 ? (f.val / freqTotal) * 100 : 0;
                    return (
                      <div key={f.key} style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(148,163,184,0.08)', padding: '8px 6px', borderRadius: '8px', textAlign: 'center' }}>
                        <div style={{ fontSize: '10px', color: f.color, fontWeight: 700 }}>{f.key} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({f.label})</span></div>
                        <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc', margin: '2px 0' }}>{f.val.toLocaleString()}</div>
                        <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{share.toFixed(1)}%</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Product Categories */}
              <div style={{ background: 'rgba(30, 41, 59, 0.45)', border: '1px solid rgba(148,163,184,0.12)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#f8fafc' }}>
                    <Layers size={14} color="#3b82f6" />
                    <span>Top Product Categories</span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Share of STT</span>
                </div>

                {topCategories.length === 0 ? (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>No category sales recorded.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                    {topCategories.map((cat, idx) => {
                      const barColors = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#06b6d4', '#ec4899', '#64748b'];
                      const cColor = barColors[idx % barColors.length];
                      return (
                        <div key={cat.name}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px', gap: '8px' }}>
                            <span style={{ color: '#e2e8f0', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.name}</span>
                            <span className="tabular-nums" style={{ color: 'var(--text-muted)', flexShrink: 0, fontSize: '11px' }}>
                              <strong style={{ color: '#f8fafc' }}>{formatPeso(cat.value, 0)}</strong> ({cat.share.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="bi-progress-track" style={{ height: '5px' }}>
                            <div className="bi-progress-fill" style={{ width: `${Math.min(cat.share, 100)}%`, background: cColor }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Live VD30 Compliance & Customer Channels */}
            <div className="bi-modal-right-col">
              <div className="bi-modal-right-panel">
                {/* Right Panel Switcher */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px', flexShrink: 0 }}>
                <div className="bi-segment-group">
                  <button
                    type="button"
                    onClick={() => setRightPanelTab('vd30')}
                    className={`bi-segment-btn ${rightPanelTab === 'vd30' ? 'active' : ''}`}
                  >
                    <ShieldCheck size={13} /> VD30 ({vd30Stats.hit}/{vd30Stats.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightPanelTab('channels')}
                    className={`bi-segment-btn ${rightPanelTab === 'channels' ? 'active' : ''}`}
                  >
                    <Store size={13} /> Channels ({topChannels.length})
                  </button>
                </div>

                {rightPanelTab === 'vd30' && vd30Stats.total > 0 && (
                  <div className="bi-segment-group">
                    {([
                      { key: 'all', label: `All (${vd30Stats.total})` },
                      { key: 'behind', label: `Behind (${vd30Stats.behind})` },
                      { key: 'hit', label: `Hit (${vd30Stats.hit})` }
                    ] as const).map(f => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setVd30Filter(f.key)}
                        className={`bi-segment-btn ${vd30Filter === f.key ? 'active' : ''}`}
                        style={{ padding: '4px 8px', fontSize: '11px' }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {rightPanelTab === 'vd30' ? (
                <>
                  {/* VD30 Summary Strip */}
                  <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '12px', flexShrink: 0 }}>
                    <div style={{ background: 'rgba(15, 23, 42, 0.65)', padding: '8px 10px', borderRadius: '9px', border: '1px solid rgba(148,163,184,0.1)', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Avg Index</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#60a5fa' }}>{vd30Stats.avgPct.toFixed(1)}%</div>
                    </div>
                    <div style={{ background: 'rgba(16, 185, 129, 0.1)', padding: '8px 10px', borderRadius: '9px', border: '1px solid rgba(16, 185, 129, 0.25)', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#6ee7b7' }}>Hit ≥100%</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#10b981' }}>{vd30Stats.hit}</div>
                    </div>
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '8px 10px', borderRadius: '9px', border: '1px solid rgba(239, 68, 68, 0.25)', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#fca5a5' }}>Behind Pace</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#ef4444' }}>{vd30Stats.behind}</div>
                    </div>
                  </div>

                  {/* Itemized VD30 Compliance List */}
                  <div className="bi-modal-right-scroll" style={{ gap: '8px' }}>
                    {filteredVd30Rows.length === 0 ? (
                      <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                        {vd30Rows.length === 0 ? 'No VD30 targets configured for this salesman.' : 'No VD30 items match this filter.'}
                      </div>
                    ) : (
                      filteredVd30Rows.map(item => {
                        const color = item.pct >= 100
                          ? '#10b981'
                          : item.pct >= timeGonePct
                            ? '#3b82f6'
                            : item.pct >= timeGonePct * 0.8
                              ? '#f59e0b'
                              : '#ef4444';

                        return (
                          <div
                            key={item.name}
                            style={{
                              background: 'rgba(15, 23, 42, 0.58)',
                              border: '1px solid rgba(148,163,184,0.1)',
                              borderRadius: '10px',
                              padding: '9px 11px'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    color,
                                    background: `${color}1f`,
                                    border: `1px solid ${color}44`,
                                    padding: '1px 6px',
                                    borderRadius: '6px',
                                    flexShrink: 0
                                  }}
                                >
                                  {item.name}
                                </span>
                                <span
                                  title={item.description || item.name}
                                  style={{
                                    fontSize: '12px',
                                    color: '#e2e8f0',
                                    fontWeight: 500,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis'
                                  }}
                                >
                                  {item.description || 'VD30 Item'}
                                </span>
                              </div>

                              <div className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, fontSize: '11px' }}>
                                <span style={{ color: 'var(--text-muted)' }}>
                                  <strong style={{ color: '#f8fafc' }}>{item.actual}</strong>/{item.target}
                                </span>
                                <span style={{ fontWeight: 700, color, minWidth: '40px', textAlign: 'right' }}>
                                  {item.pct >= 100 && <CheckCircle2 size={11} style={{ verticalAlign: '-1px', marginRight: '2px' }} />}
                                  {item.pct.toFixed(0)}%
                                </span>
                              </div>
                            </div>

                            <div className="bi-progress-track" style={{ height: '5px' }}>
                              <div className="bi-progress-fill" style={{ width: `${Math.min(item.pct, 100)}%`, background: color }} />
                              {timeGonePct > 0 && timeGonePct < 100 && (
                                <div className="bi-pace-marker" style={{ left: `calc(${timeGonePct}% - 1px)` }} />
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                /* Customer Channels Breakdown */
                <div className="bi-modal-right-scroll" style={{ gap: '10px' }}>
                  {topChannels.length === 0 ? (
                    <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                      No channel data available for this salesman.
                    </div>
                  ) : (
                    topChannels.map(ch => (
                      <div key={ch.name} style={{ background: 'rgba(15, 23, 42, 0.58)', border: '1px solid rgba(148,163,184,0.1)', borderRadius: '10px', padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', marginBottom: '5px', gap: '8px' }}>
                          <span style={{ color: '#f8fafc', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.name}</span>
                          <span className="tabular-nums" style={{ color: 'var(--text-muted)', flexShrink: 0, fontSize: '11px' }}>
                            <strong style={{ color: '#34d399' }}>{formatPeso(ch.value, 0)}</strong> ({ch.share.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="bi-progress-track" style={{ height: '5px' }}>
                          <div className="bi-progress-fill" style={{ width: `${Math.min(ch.share, 100)}%`, background: '#10b981' }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
