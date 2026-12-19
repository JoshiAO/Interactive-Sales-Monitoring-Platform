export const getCurrentWeek = (cobDateStr?: string, weekMapping?: Record<string, { start: string; end: string }>): number => {
  const d = cobDateStr ? new Date(cobDateStr) : new Date();
  const day = d.getDate();

  if (weekMapping) {
    // Check if the day falls into any mapped week
    for (let w = 1; w <= 5; w++) {
      const mapping = weekMapping[w.toString()];
      if (mapping && mapping.start && mapping.end) {
        const start = parseInt(mapping.start);
        const end = parseInt(mapping.end);
        if (day >= start && day <= end) {
          return w;
        }
      }
    }
  }

  // Fallback to strict math
  return Math.min(Math.ceil(day / 7), 5);
};

export const getActiveWeeksCount = (weekMapping?: Record<string, { start: string; end: string }>): number => {
  if (!weekMapping) return 5;
  let hasAny = false;
  let count = 0;
  for (let w = 1; w <= 5; w++) {
    if (weekMapping[w.toString()]?.start || weekMapping[w.toString()]?.end) {
      hasAny = true;
      count++;
    }
  }
  return hasAny ? count : 5; // fallback to 5 if entirely blank
};

export interface SellingDaysPacing {
  year: number;
  month: number;
  cobDay: number;
  totalSellingDays: number;
  elapsedSellingDays: number;
  remainingSellingDays: number;
  timeGonePct: number;
  isHistorical: boolean;
  monthLabel: string;
  fromWeekConfig: boolean;
  rangesSummary: string;
  currentWeek: number;
}

/**
 * Resolves the exact selling days (day-of-month numbers) for a given year/month
 * using the configured Week Date Configuration (weekMapping) when present,
 * excluding Sundays. Falls back to all Mon-Sat days in the month if unconfigured.
 */
export const getConfiguredSellingDays = (
  year: number,
  month: number,
  weekMapping?: Record<string, { start: string; end: string }>
): { days: number[]; fromWeekConfig: boolean; rangesSummary: string } => {
  const daysInMonth = new Date(year, month, 0).getDate();
  const ranges: Array<{ week: number; start: number; end: number }> = [];

  if (weekMapping) {
    for (let w = 1; w <= 5; w++) {
      const m = weekMapping[String(w)];
      const s = m?.start ? parseInt(String(m.start), 10) : NaN;
      const e = m?.end ? parseInt(String(m.end), 10) : NaN;
      if (!isNaN(s) && !isNaN(e) && s >= 1 && e >= s) {
        ranges.push({
          week: w,
          start: Math.max(1, Math.min(s, daysInMonth)),
          end: Math.max(1, Math.min(e, daysInMonth))
        });
      }
    }
  }

  const sellingDaysSet = new Set<number>();

  if (ranges.length > 0) {
    ranges.forEach(r => {
      for (let d = r.start; d <= r.end; d++) {
        if (new Date(year, month - 1, d).getDay() !== 0) {
          sellingDaysSet.add(d);
        }
      }
    });
    const days = Array.from(sellingDaysSet).sort((a, b) => a - b);
    const rangesSummary = ranges.map(r => `W${r.week}: ${r.start}–${r.end}`).join(', ');
    return { days, fromWeekConfig: true, rangesSummary };
  }

  // Fallback when Week Date Configuration is blank: all Mon-Sat days in the month
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(year, month - 1, d).getDay() !== 0) {
      sellingDaysSet.add(d);
    }
  }
  return {
    days: Array.from(sellingDaysSet).sort((a, b) => a - b),
    fromWeekConfig: false,
    rangesSummary: 'Mon–Sat (default)'
  };
};

export const countSellingDaysUpTo = (
  year: number,
  month: number,
  upToDay: number,
  weekMapping?: Record<string, { start: string; end: string }>
): number => {
  const { days } = getConfiguredSellingDays(year, month, weekMapping);
  return days.filter(d => d <= upToDay).length;
};

/**
 * Calculates selling days elapsed/total using Week Date Configuration (weekMapping)
 * when configured (excluding Sundays), falling back to Mon-Sat for the given COB date
 * or historical snapshot month (YYYY-MM).
 */
export const getSellingDaysPacing = (
  cobDateStr?: string,
  selectedMonth?: string,
  weekMapping?: Record<string, { start: string; end: string }>
): SellingDaysPacing => {
  const isHistorical = Boolean(selectedMonth && selectedMonth !== 'current');
  let year: number;
  let month: number; // 1-12
  let cobDay: number;

  if (isHistorical && selectedMonth) {
    const parts = selectedMonth.split('-').map(Number);
    year = parts[0] || new Date().getFullYear();
    month = parts[1] || (new Date().getMonth() + 1);
    cobDay = new Date(year, month, 0).getDate();
  } else {
    const fallback = new Date();
    const parts = (cobDateStr || '').split('-').map(Number);
    year = parts[0] || fallback.getFullYear();
    month = parts[1] || (fallback.getMonth() + 1);
    cobDay = parts[2] || fallback.getDate();
  }

  const daysInMonth = new Date(year, month, 0).getDate();
  const clampedCobDay = Math.min(Math.max(cobDay, 1), daysInMonth);

  const { days, fromWeekConfig, rangesSummary } = getConfiguredSellingDays(year, month, weekMapping);
  const totalSellingDays = days.length;
  const elapsedSellingDays = isHistorical
    ? totalSellingDays
    : days.filter(d => d <= clampedCobDay).length;

  const remainingSellingDays = Math.max(totalSellingDays - elapsedSellingDays, 0);
  const timeGonePct = totalSellingDays > 0 ? (elapsedSellingDays / totalSellingDays) * 100 : 0;
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  // Resolve active week number from weekMapping (or fallback)
  let currentWeek = Math.min(Math.ceil(clampedCobDay / 7), 5);
  if (weekMapping) {
    for (let w = 1; w <= 5; w++) {
      const m = weekMapping[String(w)];
      if (m?.start && m?.end) {
        const s = parseInt(String(m.start), 10);
        const e = parseInt(String(m.end), 10);
        if (!isNaN(s) && !isNaN(e) && clampedCobDay >= s && clampedCobDay <= e) {
          currentWeek = w;
          break;
        }
      }
    }
  }

  return {
    year,
    month,
    cobDay: clampedCobDay,
    totalSellingDays,
    elapsedSellingDays,
    remainingSellingDays,
    timeGonePct,
    isHistorical,
    monthLabel,
    fromWeekConfig,
    rangesSummary,
    currentWeek
  };
};

export type PaceStatusType = 'achieved' | 'on_pace' | 'watch' | 'at_risk';

export interface PaceStatus {
  status: PaceStatusType;
  label: string;
  color: string;
  bg: string;
  border: string;
  variance: number;
}

export const getPaceStatus = (actualPct: number, timeGonePct: number): PaceStatus => {
  const variance = actualPct - timeGonePct;
  if (actualPct >= 100) {
    return {
      status: 'achieved',
      label: 'Target Hit',
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.14)',
      border: 'rgba(16, 185, 129, 0.35)',
      variance
    };
  }
  if (actualPct >= timeGonePct - 2) {
    return {
      status: 'on_pace',
      label: 'On Pace',
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.14)',
      border: 'rgba(16, 185, 129, 0.35)',
      variance
    };
  }
  if (actualPct >= timeGonePct * 0.85) {
    return {
      status: 'watch',
      label: 'Watch',
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.14)',
      border: 'rgba(245, 158, 11, 0.35)',
      variance
    };
  }
  return {
    status: 'at_risk',
    label: 'Behind Pace',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.35)',
    variance
  };
};

export const getPreviousMonthKey = (cobDateStr?: string, selectedMonth?: string): string => {
  const base = selectedMonth && selectedMonth !== 'current'
    ? selectedMonth
    : (cobDateStr || new Date().toISOString().split('T')[0]).slice(0, 7);
  const parts = base.split('-').map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = parts[1] || (new Date().getMonth() + 1);
  const d = new Date(year, month - 2, 1); // previous month
  const prevY = d.getFullYear();
  const prevM = String(d.getMonth() + 1).padStart(2, '0');
  return `${prevY}-${prevM}`;
};
