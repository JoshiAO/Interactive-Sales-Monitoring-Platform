import React, { useState, useEffect, useMemo } from 'react';
import { Trophy, Pause, Play, Truck, ClipboardList, Crown, Users } from 'lucide-react';
import { formatCompactPeso } from './biFormatters';

type MetricTab = 'STT' | 'UBA' | 'VD30';
const METRIC_ORDER: MetricTab[] = ['STT', 'UBA', 'VD30'];
const SLIDE_INTERVAL_MS = 6000;

interface TopSalesmenSlideshowProps {
  salesmen: any[];
  excludedSalesmen: string[];
  excludedVd30Salesmen: string[];
  role: string | null;
  salesmanId?: string | null;
  onSelectSalesman?: (salesman: any) => void;
}

const RANK_STYLES = [
  {
    rank: 1,
    ring: '#fbbf24',
    bg: 'linear-gradient(135deg, rgba(251, 191, 36, 0.16) 0%, rgba(251, 191, 36, 0.04) 100%)',
    border: 'rgba(251, 191, 36, 0.4)',
    badgeBg: 'linear-gradient(135deg, #fbbf24, #d97706)',
    text: '#fef3c7'
  },
  {
    rank: 2,
    ring: '#cbd5e1',
    bg: 'linear-gradient(135deg, rgba(203, 213, 225, 0.12) 0%, rgba(148, 163, 184, 0.03) 100%)',
    border: 'rgba(203, 213, 225, 0.3)',
    badgeBg: 'linear-gradient(135deg, #e2e8f0, #94a3b8)',
    text: '#0f172a'
  },
  {
    rank: 3,
    ring: '#d97706',
    bg: 'linear-gradient(135deg, rgba(217, 119, 6, 0.14) 0%, rgba(180, 83, 9, 0.03) 100%)',
    border: 'rgba(217, 119, 6, 0.35)',
    badgeBg: 'linear-gradient(135deg, #f59e0b, #b45309)',
    text: '#fffbeb'
  }
];

const METRIC_META: Record<MetricTab, { title: string; color: string; desc: string }> = {
  STT: { title: 'STT Achievement', color: '#3b82f6', desc: 'Net Invoiced % of Target' },
  UBA: { title: 'UBA Achievement', color: '#10b981', desc: 'Unique Buying Accounts %' },
  VD30: { title: 'VD30 Compliance', color: '#a855f7', desc: 'Items Hit vs Target' }
};

export const TopSalesmenSlideshow: React.FC<TopSalesmenSlideshowProps> = ({
  salesmen,
  excludedSalesmen,
  excludedVd30Salesmen,
  role,
  salesmanId,
  onSelectSalesman
}) => {
  const [activeMetric, setActiveMetric] = useState<MetricTab>('STT');
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [progress, setProgress] = useState(0);

  // Auto-advance timer with smooth progress bar
  useEffect(() => {
    if (isPaused || isHovered) return;
    const tickMs = 100;
    const step = (tickMs / SLIDE_INTERVAL_MS) * 100;

    const timer = window.setInterval(() => {
      setProgress(prev => {
        if (prev + step >= 100) {
          setActiveMetric(curr => {
            const idx = METRIC_ORDER.indexOf(curr);
            return METRIC_ORDER[(idx + 1) % METRIC_ORDER.length];
          });
          return 0;
        }
        return prev + step;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [isPaused, isHovered]);

  const handleManualSwitch = (m: MetricTab) => {
    setActiveMetric(m);
    setProgress(0);
  };

  const getMetricStats = (s: any, metric: MetricTab) => {
    if (metric === 'STT') {
      const pct = s.target > 0 ? (s.mtdSales / s.target) * 100 : 0;
      return {
        pct,
        actualStr: formatCompactPeso(s.mtdSales || 0),
        targetStr: formatCompactPeso(s.target || 0)
      };
    }
    if (metric === 'UBA') {
      const pct = s.ubaTarget > 0 ? (s.uba / s.ubaTarget) * 100 : 0;
      return {
        pct,
        actualStr: `${(s.uba || 0).toLocaleString()} accts`,
        targetStr: `${(s.ubaTarget || 0).toLocaleString()}`
      };
    }
    const pct = s.vd30Target > 0 ? (s.vd30 / s.vd30Target) * 100 : 0;
    return {
      pct,
      actualStr: `${s.vd30 || 0}/${s.vd30Target || 0} items`,
      targetStr: `${s.vd30Target || 0}`
    };
  };

  const { groups, myRankInfo } = useMemo(() => {
    const eligible = salesmen
      .filter(s => {
        if (activeMetric === 'VD30') {
          if (!s.vd30 || s.vd30 <= 0) return false;
          if (excludedVd30Salesmen.includes(s.id)) return false;
          return true;
        }
        if (activeMetric === 'STT' && (!s.mtdSales || s.mtdSales <= 0)) return false;
        if (activeMetric === 'UBA' && (!s.uba || s.uba <= 0)) return false;
        if (excludedSalesmen.includes(s.id)) return false;
        return true;
      })
      .sort((a, b) => getMetricStats(b, activeMetric).pct - getMetricStats(a, activeMetric).pct);

    const exTruckAll = eligible.filter(s => s.type === 'Ex-Truck');
    const bookingAll = eligible.filter(s => s.type === 'Booking');

    let computedGroups: Array<{ key: string; label: string; icon: React.ReactNode; color: string; list: any[] }> = [];
    let rankInfo: { rank: number; total: number; type: string; salesman: any } | null = null;

    if (role === 'salesman') {
      const me = salesmen.find(s => s.id === salesmanId);
      const myType = me?.type || 'Ex-Truck';
      const peers = eligible.filter(s => s.type === myType);
      const myIdx = peers.findIndex(s => s.id === salesmanId);
      if (myIdx >= 0) {
        rankInfo = { rank: myIdx + 1, total: peers.length, type: myType, salesman: peers[myIdx] };
      }
      computedGroups = [
        {
          key: myType,
          label: `${myType} Top 3 Peers`,
          icon: myType === 'Ex-Truck' ? <Truck size={14} /> : <ClipboardList size={14} />,
          color: myType === 'Ex-Truck' ? '#38bdf8' : '#34d399',
          list: peers.slice(0, 3)
        }
      ];
    } else if (role === 'supervisor') {
      const hasEx = exTruckAll.length > 0;
      const hasBk = bookingAll.length > 0;
      if (hasEx && hasBk) {
        computedGroups = [
          { key: 'Ex-Truck', label: 'Team Ex-Truck Top 3', icon: <Truck size={14} />, color: '#38bdf8', list: exTruckAll.slice(0, 3) },
          { key: 'Booking', label: 'Team Booking Top 3', icon: <ClipboardList size={14} />, color: '#34d399', list: bookingAll.slice(0, 3) }
        ];
      } else {
        computedGroups = [
          { key: 'team', label: 'Team Top 3 Performers', icon: <Users size={14} />, color: '#3b82f6', list: eligible.slice(0, 3) }
        ];
      }
    } else {
      computedGroups = [
        { key: 'Ex-Truck', label: 'Ex-Truck Top 3', icon: <Truck size={14} />, color: '#38bdf8', list: exTruckAll.slice(0, 3) },
        { key: 'Booking', label: 'Booking Top 3', icon: <ClipboardList size={14} />, color: '#34d399', list: bookingAll.slice(0, 3) }
      ];
    }

    return { groups: computedGroups, myRankInfo: rankInfo };
  }, [salesmen, excludedSalesmen, excludedVd30Salesmen, activeMetric, role, salesmanId]);

  const metricMeta = METRIC_META[activeMetric];

  return (
    <div
      className="bi-panel"
      style={{ marginBottom: '20px', position: 'relative', overflow: 'hidden' }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Top thin progress track for auto-slideshow */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '3px',
          background: 'rgba(148, 163, 184, 0.1)'
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progress}%`,
            background: metricMeta.color,
            transition: 'width 100ms linear'
          }}
        />
      </div>

      {/* Header */}
      <div className="bi-panel-header" style={{ marginBottom: '14px' }}>
        <div>
          <div className="bi-panel-title">
            <Trophy size={16} color="#fbbf24" />
            <span>Top 3 Salesmen Spotlight</span>
            <span
              className="bi-badge"
              style={{
                color: metricMeta.color,
                background: `${metricMeta.color}1f`,
                border: `1px solid ${metricMeta.color}44`
              }}
            >
              {metricMeta.title}
            </span>
          </div>
          <div className="bi-panel-subtitle">
            {metricMeta.desc} • Auto-cycles every 6s {isHovered && !isPaused ? '(paused on hover)' : ''}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className="bi-segment-group">
            {METRIC_ORDER.map(m => (
              <button
                key={m}
                type="button"
                onClick={() => handleManualSwitch(m)}
                className={`bi-segment-btn ${activeMetric === m ? 'active' : ''}`}
                style={activeMetric === m ? { background: METRIC_META[m].color } : undefined}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setIsPaused(p => !p)}
            title={isPaused ? 'Resume Slideshow' : 'Pause Slideshow'}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              background: 'rgba(15, 23, 42, 0.7)',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
          </button>
        </div>
      </div>

      {/* Podium Columns */}
      <div
        key={activeMetric}
        className={`bi-podium-grid bi-slide-enter ${groups.length > 1 ? 'two-col' : ''}`}
      >
        {groups.map(group => (
          <div
            key={group.key}
            style={{
              background: 'rgba(15, 23, 42, 0.5)',
              border: '1px solid rgba(148, 163, 184, 0.1)',
              borderRadius: '12px',
              padding: '14px'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', fontWeight: 700, color: group.color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {group.icon}
                <span>{group.label}</span>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ranked by %</span>
            </div>

            {group.list.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                No eligible {group.key} salesmen for {activeMetric}.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                {group.list.map((s, idx) => {
                  const style = RANK_STYLES[idx] || RANK_STYLES[2];
                  const stats = getMetricStats(s, activeMetric);
                  const isMe = role === 'salesman' && s.id === salesmanId;

                  return (
                    <div
                      key={s.id}
                      className="bi-stage-card"
                      onClick={() => onSelectSalesman && onSelectSalesman(s)}
                      style={{
                        background: style.bg,
                        border: `1px solid ${isMe ? '#3b82f6' : style.border}`,
                        borderRadius: '11px',
                        padding: '12px 10px',
                        cursor: onSelectSalesman ? 'pointer' : 'default'
                      }}
                    >
                      {/* NBA Poster Zoomed Watermark Backdrop (25% opacity, panned left) */}
                      {s.photoURL && (
                        <div className="bi-stage-poster-bg" aria-hidden="true">
                          <img
                            src={s.photoURL}
                            alt=""
                            className="bi-stage-poster-img"
                          />
                        </div>
                      )}

                      {/* Subtle Rank Color Gradient Overlay for legibility & sports poster glow */}
                      <div
                        className="bi-stage-poster-tint"
                        aria-hidden="true"
                        style={{
                          background: `linear-gradient(125deg, ${style.ring}22 0%, rgba(15, 23, 42, 0.35) 50%, rgba(15, 23, 42, 0.72) 100%)`
                        }}
                      />

                      <div className="bi-stage-card-content">
                        {/* Rank Badge */}
                        <div
                          style={{
                            position: 'absolute',
                            top: '-4px',
                            left: '-2px',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: style.badgeBg,
                            color: style.text,
                            fontSize: '10px',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.35)'
                          }}
                        >
                          {idx === 0 && <Crown size={10} />}
                          #{idx + 1}
                        </div>

                        {isMe && (
                          <span
                            style={{
                              position: 'absolute',
                              top: '-4px',
                              right: '-2px',
                              fontSize: '9px',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '6px',
                              background: '#3b82f6',
                              color: '#fff'
                            }}
                          >
                            YOU
                          </span>
                        )}

                        {/* Profile Photo */}
                        <div
                          style={{
                            width: idx === 0 ? '56px' : '50px',
                            height: idx === 0 ? '56px' : '50px',
                            borderRadius: '50%',
                            padding: '2px',
                            background: style.badgeBg,
                            marginTop: '6px',
                            marginBottom: '8px',
                            boxShadow: `0 0 16px ${style.ring}55`
                          }}
                        >
                          {s.photoURL ? (
                            <img
                              src={s.photoURL}
                              alt={s.name}
                              style={{
                                width: '100%',
                                height: '100%',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                display: 'block',
                                background: '#0f172a'
                              }}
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
                                fontWeight: 700,
                                fontSize: '18px',
                                color: style.ring
                              }}
                            >
                              {(s.name || '?').charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>

                        {/* Name & Team */}
                        <div
                          title={s.name}
                          style={{
                            fontSize: '13px',
                            fontWeight: 700,
                            color: '#f8fafc',
                            textShadow: '0 1px 4px rgba(0,0,0,0.65)',
                            width: '100%',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            marginBottom: '2px'
                          }}
                        >
                          {s.name}
                        </div>
                        <div style={{ fontSize: '10px', color: '#cbd5e1', textShadow: '0 1px 3px rgba(0,0,0,0.6)', marginBottom: '8px' }}>
                          {s.team || s.id}
                        </div>

                        {/* Metric Value */}
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: '20px',
                            fontWeight: 800,
                            color: metricMeta.color,
                            textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                            lineHeight: 1.1
                          }}
                        >
                          {stats.pct.toFixed(1)}%
                        </div>
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: '11px',
                            color: '#cbd5e1',
                            textShadow: '0 1px 3px rgba(0,0,0,0.6)',
                            marginTop: '3px'
                          }}
                        >
                          {stats.actualStr}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Salesman self rank highlight if outside top 3 */}
      {role === 'salesman' && myRankInfo && myRankInfo.rank > 3 && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'rgba(59, 130, 246, 0.12)',
            border: '1px solid rgba(59, 130, 246, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '12px'
          }}
        >
          <span>
            Your current <strong>{activeMetric}</strong> standing among <strong>{myRankInfo.type}</strong> peers:
          </span>
          <span className="tabular-nums" style={{ fontWeight: 700, color: '#60a5fa' }}>
            Rank #{myRankInfo.rank} of {myRankInfo.total} ({getMetricStats(myRankInfo.salesman, activeMetric).pct.toFixed(1)}%)
          </span>
        </div>
      )}
    </div>
  );
};

