import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, Eraser, Sparkles,
  Trash2, Save, CheckCircle2, AlertTriangle, Sun, RotateCcw
} from 'lucide-react';
import {
  expandWeekEntryDays,
  formatCompactDayRanges,
  getSellingDaysPacing,
  hasAnyConfiguredWeek,
  type WeekMapping
} from '../../utils/dateUtils';

interface WeekDateCalendarConfigProps {
  activeCobDate: string; // YYYY-MM-DD
  weekMappingsByMonth: Record<string, WeekMapping>;
  legacyWeekMapping: WeekMapping;
  saving: boolean;
  onSaveMonth: (monthKey: string, mapping: WeekMapping, isActiveCobMonth: boolean) => Promise<void>;
}

const WEEK_STYLES: Record<number, { label: string; short: string; color: string; bg: string; border: string; glow: string }> = {
  1: { label: 'Week 1', short: 'W1', color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.22)', border: 'rgba(59, 130, 246, 0.55)', glow: 'rgba(59, 130, 246, 0.25)' },
  2: { label: 'Week 2', short: 'W2', color: '#34d399', bg: 'rgba(16, 185, 129, 0.22)', border: 'rgba(16, 185, 129, 0.55)', glow: 'rgba(16, 185, 129, 0.25)' },
  3: { label: 'Week 3', short: 'W3', color: '#c084fc', bg: 'rgba(168, 85, 247, 0.22)', border: 'rgba(168, 85, 247, 0.55)', glow: 'rgba(168, 85, 247, 0.25)' },
  4: { label: 'Week 4', short: 'W4', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.22)', border: 'rgba(245, 158, 11, 0.55)', glow: 'rgba(245, 158, 11, 0.25)' },
  5: { label: 'Week 5', short: 'W5', color: '#fb7185', bg: 'rgba(244, 63, 94, 0.22)', border: 'rgba(244, 63, 94, 0.55)', glow: 'rgba(244, 63, 94, 0.25)' }
};

const DAY_HEADERS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const shiftMonthKey = (monthKey: string, delta: number): string => {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y || new Date().getFullYear(), (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const buildDayToWeekMap = (
  mapping: WeekMapping | undefined,
  year: number,
  month: number
): Record<number, number> => {
  const map: Record<number, number> = {};
  if (!mapping) return map;
  for (let w = 1; w <= 5; w++) {
    const days = expandWeekEntryDays(mapping[String(w)], year, month);
    days.forEach(d => {
      map[d] = w;
    });
  }
  return map;
};

const dayMapToWeekMapping = (dayToWeek: Record<number, number>): WeekMapping => {
  const buckets: Record<number, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  Object.entries(dayToWeek).forEach(([dayStr, w]) => {
    const d = parseInt(dayStr, 10);
    if (!isNaN(d) && buckets[w]) {
      buckets[w].push(d);
    }
  });

  const out: WeekMapping = {};
  for (let w = 1; w <= 5; w++) {
    const sorted = buckets[w].sort((a, b) => a - b);
    out[String(w)] = {
      start: sorted.length > 0 ? String(sorted[0]) : '',
      end: sorted.length > 0 ? String(sorted[sorted.length - 1]) : '',
      days: sorted
    };
  }
  return out;
};

export const WeekDateCalendarConfig: React.FC<WeekDateCalendarConfigProps> = ({
  activeCobDate,
  weekMappingsByMonth,
  legacyWeekMapping,
  saving,
  onSaveMonth
}) => {
  const activeCobMonthKey = (activeCobDate || new Date().toISOString().split('T')[0]).slice(0, 7);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(activeCobMonthKey);
  const [activeBrush, setActiveBrush] = useState<number>(1); // 1-5 = Week, 0 = Eraser
  const [dayToWeek, setDayToWeek] = useState<Record<number, number>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  // Drag painting refs
  const isDraggingRef = useRef(false);
  const dragActionRef = useRef<'paint' | 'erase'>('paint');
  const lastTouchedDayRef = useRef<number | null>(null);

  const { year, month, daysInMonth, firstDow, monthTitle } = useMemo(() => {
    const [y, m] = selectedMonthKey.split('-').map(Number);
    const yr = y || new Date().getFullYear();
    const mo = m || (new Date().getMonth() + 1);
    const dim = new Date(yr, mo, 0).getDate();
    const fdow = new Date(yr, mo - 1, 1).getDay(); // 0 = Sun
    const title = new Date(yr, mo - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    return { year: yr, month: mo, daysInMonth: dim, firstDow: fdow, monthTitle: title };
  }, [selectedMonthKey]);

  const isActiveCobMonth = selectedMonthKey === activeCobMonthKey;
  const cobDayOfMonth = useMemo(() => {
    if (!isActiveCobMonth || !activeCobDate) return null;
    const parts = activeCobDate.split('-').map(Number);
    return parts[2] || null;
  }, [isActiveCobMonth, activeCobDate]);

  // Sync draft calendar whenever selected month or Firestore loaded configs change
  const loadMonthSchedule = useCallback(
    (mKey: string) => {
      const [y, m] = mKey.split('-').map(Number);
      const yr = y || new Date().getFullYear();
      const mo = m || 1;
      const savedForMonth = weekMappingsByMonth[mKey];
      const source = savedForMonth && hasAnyConfiguredWeek(savedForMonth)
        ? savedForMonth
        : (mKey === activeCobMonthKey ? legacyWeekMapping : undefined);
      setDayToWeek(buildDayToWeekMap(source, yr, mo));
      setIsDirty(false);
      setSaveSuccessMsg('');
    },
    [weekMappingsByMonth, legacyWeekMapping, activeCobMonthKey]
  );

  useEffect(() => {
    loadMonthSchedule(selectedMonthKey);
  }, [selectedMonthKey, loadMonthSchedule]);

  // Keep selectedMonthKey aligned when activeCobDate first loads from Firestore
  const initializedCobRef = useRef(false);
  useEffect(() => {
    if (!initializedCobRef.current && activeCobDate) {
      initializedCobRef.current = true;
      setSelectedMonthKey(activeCobDate.slice(0, 7));
    }
  }, [activeCobDate]);

  // Global pointer release listener to cleanly end drag painting
  useEffect(() => {
    const stopDrag = () => {
      isDraggingRef.current = false;
      lastTouchedDayRef.current = null;
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    window.addEventListener('touchend', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      window.removeEventListener('touchend', stopDrag);
    };
  }, []);

  const applyActionToDay = useCallback((day: number, action: 'paint' | 'erase', brush: number) => {
    setDayToWeek(prev => {
      const curr = prev[day];
      if (action === 'erase' || brush === 0) {
        if (curr === undefined) return prev;
        const next = { ...prev };
        delete next[day];
        return next;
      }
      if (curr === brush) return prev;
      return { ...prev, [day]: brush };
    });
    setIsDirty(true);
    setSaveSuccessMsg('');
  }, []);

  const handleCellPointerDown = (day: number, e: React.PointerEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    lastTouchedDayRef.current = day;

    if (activeBrush === 0) {
      dragActionRef.current = 'erase';
      applyActionToDay(day, 'erase', 0);
    } else if (dayToWeek[day] === activeBrush) {
      // Clicking a cell already painted with the active week toggles it off (and drags erase)
      dragActionRef.current = 'erase';
      applyActionToDay(day, 'erase', activeBrush);
    } else {
      dragActionRef.current = 'paint';
      applyActionToDay(day, 'paint', activeBrush);
    }
  };

  const handleCellPointerEnter = (day: number) => {
    if (!isDraggingRef.current) return;
    if (lastTouchedDayRef.current === day) return;
    lastTouchedDayRef.current = day;
    applyActionToDay(day, dragActionRef.current, activeBrush);
  };

  const handleGridTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
    const cell = el?.closest('[data-cal-day]') as HTMLElement | null;
    if (!cell) return;
    const dayNum = parseInt(cell.getAttribute('data-cal-day') || '', 10);
    if (!isNaN(dayNum) && dayNum !== lastTouchedDayRef.current) {
      lastTouchedDayRef.current = dayNum;
      applyActionToDay(dayNum, dragActionRef.current, activeBrush);
    }
  };

  // Quick Presets
  const handleAutoFillMonSat = () => {
    const next: Record<number, number> = {};
    let weekIdx = 1;
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = new Date(year, month - 1, d).getDay(); // 0=Sun..6=Sat
      if (dow === 0) {
        // Sunday starts a new week boundary for the following Monday (if any days already assigned to current week)
        if (Object.values(next).includes(weekIdx) && weekIdx < 5) {
          weekIdx++;
        }
        continue;
      }
      next[d] = Math.min(weekIdx, 5);
    }
    setDayToWeek(next);
    setIsDirty(true);
    setSaveSuccessMsg('');
  };

  const handleClearWeek = (w: number) => {
    setDayToWeek(prev => {
      const next: Record<number, number> = {};
      Object.entries(prev).forEach(([k, val]) => {
        if (val !== w) next[Number(k)] = val;
      });
      return next;
    });
    setIsDirty(true);
    setSaveSuccessMsg('');
  };

  const handleClearAll = () => {
    setDayToWeek({});
    setIsDirty(true);
    setSaveSuccessMsg('');
  };

  // Derived draft mapping, live summary, soft chronological warnings & COB pacing preview
  const draftMapping = useMemo(() => dayMapToWeekMapping(dayToWeek), [dayToWeek]);

  const { weekRows, totalSellingDays, workingSundays, offDays, chronoWarnings } = useMemo(() => {
    const rows: Array<{ week: number; days: number[]; summary: string; workingSundays: number }> = [];
    let total = 0;
    let sunCount = 0;

    for (let w = 1; w <= 5; w++) {
      const days = draftMapping[String(w)]?.days || [];
      const wSundays = days.filter(d => new Date(year, month - 1, d).getDay() === 0).length;
      total += days.length;
      sunCount += wSundays;
      rows.push({
        week: w,
        days,
        summary: formatCompactDayRanges(days),
        workingSundays: wSundays
      });
    }

    // Soft chronological check (non-blocking warnings)
    const warnings: string[] = [];
    let prevMax = -1;
    let prevWeekNum = 0;
    rows.forEach(r => {
      if (r.days.length === 0) return;
      const minD = r.days[0];
      const maxD = r.days[r.days.length - 1];
      if (prevMax !== -1 && minD <= prevMax) {
        warnings.push(`Week ${r.week} (starts day ${minD}) overlaps or precedes Week ${prevWeekNum} (ends day ${prevMax}).`);
      }
      prevMax = Math.max(prevMax, maxD);
      prevWeekNum = r.week;
    });

    return {
      weekRows: rows,
      totalSellingDays: total,
      workingSundays: sunCount,
      offDays: Math.max(daysInMonth - total, 0),
      chronoWarnings: warnings
    };
  }, [draftMapping, year, month, daysInMonth]);

  const livePacingPreview = useMemo(() => {
    const previewDate = isActiveCobMonth
      ? activeCobDate
      : `${selectedMonthKey}-${String(daysInMonth).padStart(2, '0')}`;
    return getSellingDaysPacing(previewDate, isActiveCobMonth ? 'current' : selectedMonthKey, draftMapping);
  }, [isActiveCobMonth, activeCobDate, selectedMonthKey, daysInMonth, draftMapping]);

  const hasSavedScheduleForMonth = Boolean(
    (weekMappingsByMonth[selectedMonthKey] && hasAnyConfiguredWeek(weekMappingsByMonth[selectedMonthKey])) ||
    (isActiveCobMonth && hasAnyConfiguredWeek(legacyWeekMapping))
  );

  const handleSave = async () => {
    await onSaveMonth(selectedMonthKey, draftMapping, isActiveCobMonth);
    setIsDirty(false);
    setSaveSuccessMsg(`Saved ${monthTitle} schedule (${totalSellingDays} selling days)`);
  };

  // Calendar grid leading blanks + day cells
  const leadingBlanks = Array.from({ length: firstDow }, (_, i) => i);
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  return (
    <div className="bi-panel" style={{ padding: '22px' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
            <CalendarIcon size={18} color="#3b82f6" />
            <h3 style={{ margin: 0, fontSize: '17px', color: '#f8fafc' }}>Week Date Configuration Studio</h3>
            {isActiveCobMonth ? (
              <span className="bi-badge" style={{ color: '#34d399', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                Active COB Month
              </span>
            ) : hasSavedScheduleForMonth ? (
              <span className="bi-badge" style={{ color: '#60a5fa', background: 'rgba(59, 130, 246, 0.14)', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
                Saved Schedule
              </span>
            ) : (
              <span className="bi-badge" style={{ color: '#fbbf24', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
                Not Configured Yet
              </span>
            )}
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}>
            Pick a week brush below, then <strong>click or drag</strong> across the calendar to assign exact selling days (including working Sundays). Leave holidays &amp; rest days unpainted.
          </p>
        </div>

        {/* Month Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setSelectedMonthKey(prev => shiftMonthKey(prev, -1))}
            title="Previous Month"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              border: '1px solid rgba(148,163,184,0.2)',
              background: 'rgba(15, 23, 42, 0.7)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            <ChevronLeft size={16} />
          </button>

          <input
            type="month"
            value={selectedMonthKey}
            onChange={e => {
              if (e.target.value) setSelectedMonthKey(e.target.value);
            }}
            style={{
              width: '158px',
              minHeight: '34px',
              padding: '5px 10px',
              fontSize: '13px',
              fontWeight: 600,
              textAlign: 'center',
              borderRadius: '8px'
            }}
          />

          <button
            type="button"
            onClick={() => setSelectedMonthKey(prev => shiftMonthKey(prev, 1))}
            title="Next Month"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              border: '1px solid rgba(148,163,184,0.2)',
              background: 'rgba(15, 23, 42, 0.7)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            <ChevronRight size={16} />
          </button>

          {!isActiveCobMonth && (
            <button
              type="button"
              onClick={() => setSelectedMonthKey(activeCobMonthKey)}
              style={{
                minHeight: '34px',
                padding: '5px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                background: 'rgba(59, 130, 246, 0.14)',
                color: '#60a5fa',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              COB Month
            </button>
          )}
        </div>
      </div>

      {/* 2-Column Studio */}
      <div className="week-cal-studio">
        {/* LEFT COLUMN: Brush Toolbar + Sun-Sat Calendar Grid */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
          {/* Brush Selector Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              padding: '10px 12px',
              borderRadius: '11px',
              background: 'rgba(15, 23, 42, 0.65)',
              border: '1px solid rgba(148, 163, 184, 0.12)'
            }}
          >
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {[1, 2, 3, 4, 5].map(w => {
                const st = WEEK_STYLES[w];
                const isSelected = activeBrush === w;
                const count = weekRows[w - 1]?.days.length || 0;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setActiveBrush(w)}
                    style={{
                      padding: '6px 11px',
                      borderRadius: '9px',
                      border: `1.5px solid ${isSelected ? st.color : 'rgba(148,163,184,0.18)'}`,
                      background: isSelected ? st.bg : 'rgba(30, 41, 59, 0.5)',
                      color: isSelected ? '#ffffff' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: isSelected ? `0 0 12px ${st.glow}` : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: st.color }} />
                    <span>{st.short}</span>
                    <span className="tabular-nums" style={{ fontSize: '10px', opacity: 0.85 }}>({count})</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setActiveBrush(0)}
                style={{
                  padding: '6px 11px',
                  borderRadius: '9px',
                  border: `1.5px solid ${activeBrush === 0 ? '#94a3b8' : 'rgba(148,163,184,0.18)'}`,
                  background: activeBrush === 0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(30, 41, 59, 0.5)',
                  color: activeBrush === 0 ? '#ffffff' : 'var(--text-muted)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
                title="Erase dates to mark them as Off-Days / Holidays"
              >
                <Eraser size={13} /> Off-Day
              </button>
            </div>

            {/* Quick Presets */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleAutoFillMonSat}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  background: 'rgba(59, 130, 246, 0.12)',
                  color: '#60a5fa',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
                title="Auto-assign all Mon–Sat dates into Weeks 1–5"
              >
                <Sparkles size={12} /> Auto-Fill Mon–Sat
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#f87171',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
                title="Clear all dates in this month"
              >
                <Trash2 size={12} /> Clear
              </button>
            </div>
          </div>

          {/* Calendar Table */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.55)',
              border: '1px solid rgba(148, 163, 184, 0.14)',
              borderRadius: '12px',
              padding: '12px'
            }}
          >
            {/* Weekday Column Headers */}
            <div className="week-cal-grid" style={{ marginBottom: '8px', touchAction: 'auto' }}>
              {DAY_HEADERS.map((label, idx) => (
                <div
                  key={label}
                  style={{
                    textAlign: 'center',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    padding: '4px 0',
                    color: idx === 0 ? '#f87171' : 'var(--text-muted)'
                  }}
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Interactive Date Cells */}
            <div className="week-cal-grid" onTouchMove={handleGridTouchMove}>
              {leadingBlanks.map(b => (
                <div
                  key={`blank-${b}`}
                  style={{
                    minHeight: '48px',
                    borderRadius: '10px',
                    background: 'rgba(15, 23, 42, 0.2)',
                    border: '1px dashed rgba(148, 163, 184, 0.06)'
                  }}
                />
              ))}

              {monthDays.map(day => {
                const dow = new Date(year, month - 1, day).getDay();
                const isSunday = dow === 0;
                const assignedWeek = dayToWeek[day];
                const st = assignedWeek ? WEEK_STYLES[assignedWeek] : null;
                const isCob = cobDayOfMonth === day;

                return (
                  <div
                    key={day}
                    data-cal-day={day}
                    className="week-cal-cell"
                    onPointerDown={e => handleCellPointerDown(day, e)}
                    onPointerEnter={() => handleCellPointerEnter(day)}
                    title={
                      assignedWeek
                        ? `${monthTitle.split(' ')[0]} ${day} (${DAY_HEADERS[dow]}) → Week ${assignedWeek}${isSunday ? ' • Working Sunday' : ''}`
                        : `${monthTitle.split(' ')[0]} ${day} (${DAY_HEADERS[dow]}) → Off-Day / Non-Selling`
                    }
                    style={{
                      background: st
                        ? st.bg
                        : isSunday
                          ? 'rgba(239, 68, 68, 0.06)'
                          : 'rgba(30, 41, 59, 0.4)',
                      border: isCob
                        ? '2px solid #f8fafc'
                        : `1px solid ${st ? st.border : isSunday ? 'rgba(239, 68, 68, 0.16)' : 'rgba(148, 163, 184, 0.1)'}`,
                      boxShadow: isCob
                        ? '0 0 12px rgba(248, 250, 252, 0.35)'
                        : st
                          ? `inset 0 0 12px ${st.glow}`
                          : 'none'
                    }}
                  >
                    {/* Top row: Day number + Working Sunday / COB indicator */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '2px' }}>
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '13px',
                          fontWeight: st || isCob ? 700 : 500,
                          color: st ? '#f8fafc' : isSunday ? '#fca5a5' : 'var(--text-muted)'
                        }}
                      >
                        {day}
                      </span>

                      {isSunday && st ? (
                        <span
                          title="Working Sunday"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '2px',
                            fontSize: '8px',
                            fontWeight: 800,
                            padding: '1px 4px',
                            borderRadius: '4px',
                            background: 'rgba(251, 191, 36, 0.25)',
                            color: '#fde68a',
                            border: '1px solid rgba(251, 191, 36, 0.45)'
                          }}
                        >
                          <Sun size={8} />
                        </span>
                      ) : isCob ? (
                        <span
                          style={{
                            fontSize: '8px',
                            fontWeight: 800,
                            padding: '1px 4px',
                            borderRadius: '4px',
                            background: '#f8fafc',
                            color: '#0f172a'
                          }}
                        >
                          COB
                        </span>
                      ) : null}
                    </div>

                    {/* Bottom row: Week tag */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                      {st ? (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            color: st.color,
                            letterSpacing: '0.02em'
                          }}
                        >
                          {st.short}
                        </span>
                      ) : (
                        <span style={{ fontSize: '9px', color: 'rgba(148, 163, 184, 0.35)' }}>
                          {isSunday ? 'OFF' : '—'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Pacing Preview + Week Breakdown + Save */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
          {/* Live Pacing Preview Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.14) 0%, rgba(15, 23, 42, 0.7) 100%)',
              border: '1px solid rgba(59, 130, 246, 0.28)',
              borderRadius: '12px',
              padding: '14px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#93c5fd', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {isActiveCobMonth ? `Live COB Preview (${activeCobDate})` : `${monthTitle} Preview`}
              </span>
              <span className="bi-badge tabular-nums" style={{ color: '#f8fafc', background: 'rgba(59, 130, 246, 0.3)', border: '1px solid rgba(59, 130, 246, 0.5)' }}>
                {isActiveCobMonth ? `W${livePacingPreview.currentWeek} • ${livePacingPreview.timeGonePct.toFixed(1)}%` : `${totalSellingDays} Selling Days`}
              </span>
            </div>

            <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
              <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '8px 6px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Selling Days</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#34d399' }}>
                  {isActiveCobMonth ? `${livePacingPreview.elapsedSellingDays}/${totalSellingDays}` : totalSellingDays}
                </div>
              </div>
              <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '8px 6px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Off / Holidays</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#94a3b8' }}>{offDays}</div>
              </div>
              <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '8px 6px', borderRadius: '8px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Work Sundays</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: workingSundays > 0 ? '#fbbf24' : 'var(--text-muted)' }}>
                  {workingSundays}
                </div>
              </div>
            </div>
          </div>

          {/* W1-W5 Summary Breakdown */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.55)',
              border: '1px solid rgba(148, 163, 184, 0.12)',
              borderRadius: '12px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '7px'
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>
              Week Assignments (click row to select brush)
            </div>

            {weekRows.map(row => {
              const st = WEEK_STYLES[row.week];
              const isSelected = activeBrush === row.week;
              return (
                <div
                  key={row.week}
                  onClick={() => setActiveBrush(row.week)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '8px 10px',
                    borderRadius: '9px',
                    background: isSelected ? st.bg : 'rgba(30, 41, 59, 0.45)',
                    border: `1px solid ${isSelected ? st.border : 'rgba(148,163,184,0.1)'}`,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: st.color, flexShrink: 0 }} />
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#f8fafc', flexShrink: 0 }}>{st.label}</span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '11.5px',
                        color: row.days.length > 0 ? '#cbd5e1' : 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={row.summary}
                    >
                      {row.summary}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    {row.workingSundays > 0 && (
                      <span
                        title={`${row.workingSundays} working Sunday`}
                        style={{
                          fontSize: '9px',
                          fontWeight: 700,
                          color: '#fde68a',
                          background: 'rgba(251, 191, 36, 0.18)',
                          border: '1px solid rgba(251, 191, 36, 0.35)',
                          padding: '1px 5px',
                          borderRadius: '5px'
                        }}
                      >
                        +SUN
                      </span>
                    )}
                    <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: st.color, minWidth: '24px', textAlign: 'right' }}>
                      {row.days.length}d
                    </span>
                    {row.days.length > 0 && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleClearWeek(row.week);
                        }}
                        title={`Clear Week ${row.week}`}
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '5px',
                          border: 'none',
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#f87171',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Soft Chronological Warning (non-blocking) */}
          {chronoWarnings.length > 0 && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fcd34d',
                fontSize: '11.5px',
                lineHeight: 1.45,
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
              <div>
                <div style={{ fontWeight: 700, marginBottom: '2px' }}>Chronological Notice</div>
                {chronoWarnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            </div>
          )}

          {/* Save & Reset Actions */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn btn-primary"
              style={{ flex: 1, minHeight: '42px', fontSize: '13px', fontWeight: 600 }}
            >
              <Save size={15} />
              {saving ? 'Saving...' : `Save ${monthTitle} Schedule`}
            </button>

            {isDirty && (
              <button
                type="button"
                onClick={() => loadMonthSchedule(selectedMonthKey)}
                disabled={saving}
                title="Revert unsaved edits"
                style={{
                  minHeight: '42px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: 'rgba(15, 23, 42, 0.7)',
                  color: 'var(--text-muted)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <RotateCcw size={13} /> Revert
              </button>
            )}
          </div>

          {saveSuccessMsg && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#34d399', fontWeight: 600 }}>
              <CheckCircle2 size={14} /> {saveSuccessMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

