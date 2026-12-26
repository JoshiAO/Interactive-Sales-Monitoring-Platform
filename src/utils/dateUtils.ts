export interface WeekMappingEntry {
  start: string;
  end: string;
  days?: number[];
}

export type WeekMapping = Record<string, WeekMappingEntry>;

export const formatCompactDayRanges = (days: number[]): string => {
  if (!days || days.length === 0) return '—';
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  const parts: string[] = [];
  let rangeStart = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      parts.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}–${prev}`);
      rangeStart = curr;
      prev = curr;
    }
  }
  parts.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}–${prev}`);
  return parts.join(', ');
};

/**
 * Expands a single WeekMappingEntry into explicit day-of-month numbers.
 * - If `days` array is explicitly stored (new interactive calendar), returns those exact days
 *   (WYSIWYG: includes painted Sundays and respects mid-week holiday gaps).
 * - If only legacy `start`/`end` are stored, expands [start..end], keeping Sundays if they
 *   are explicit endpoints (e.g. start=27) and excluding interior Sundays.
 */
export const expandWeekEntryDays = (
  entry: WeekMappingEntry | undefined,
  year: number,
  month: number
): number[] => {
  if (!entry) return [];
  const daysInMonth = new Date(year, month, 0).getDate();

  if (Array.isArray(entry.days)) {
    return Array.from(
      new Set(
        entry.days
          .map(d => parseInt(String(d), 10))
          .filter(d => !isNaN(d) && d >= 1 && d <= daysInMonth)
      )
    ).sort((a, b) => a - b);
  }

  const s = entry.start ? parseInt(String(entry.start), 10) : NaN;
  const e = entry.end ? parseInt(String(entry.end), 10) : NaN;
  if (isNaN(s) || isNaN(e) || s < 1 || e < s) return [];

  const clampedStart = Math.max(1, Math.min(s, daysInMonth));
  const clampedEnd = Math.max(1, Math.min(e, daysInMonth));
  const result: number[] = [];
  for (let d = clampedStart; d <= clampedEnd; d++) {
    const isSunday = new Date(year, month - 1, d).getDay() === 0;
    if (!isSunday || d === clampedStart || d === clampedEnd) {
      result.push(d);
    }
  }
  return result;
};

/**
 * Resolves the appropriate WeekMapping for a target YYYY-MM month key from
 * per-month storage (`weekMappingsByMonth`), falling back to legacy `weekMapping`.
 */
export const resolveWeekMappingForMonth = (
  monthKey: string,
  weekMappingsByMonth?: Record<string, WeekMapping>,
  legacyWeekMapping?: WeekMapping
): WeekMapping => {
  const perMonth = weekMappingsByMonth?.[monthKey];
  if (perMonth && hasAnyConfiguredWeek(perMonth)) {
    return perMonth;
  }
  return legacyWeekMapping || {};
};

export const hasAnyConfiguredWeek = (weekMapping?: WeekMapping): boolean => {
  if (!weekMapping) return false;
  for (let w = 1; w <= 5; w++) {
    const m = weekMapping[String(w)];
    if (!m) continue;
    if (Array.isArray(m.days) && m.days.length > 0) return true;
    if (!Array.isArray(m.days) && (m.start || m.end)) return true;
  }
  return false;
};

const parseCobParts = (cobDateStr?: string): { year: number; month: number; day: number } => {
  const fallback = new Date();
  if (!cobDateStr) {
    return { year: fallback.getFullYear(), month: fallback.getMonth() + 1, day: fallback.getDate() };
  }
  const parts = cobDateStr.split('-').map(Number);
  if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
    return { year: parts[0], month: parts[1], day: parts[2] };
  }
  const d = new Date(cobDateStr);
  if (!isNaN(d.getTime())) {
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }
  return { year: fallback.getFullYear(), month: fallback.getMonth() + 1, day: fallback.getDate() };
};

export const getCurrentWeek = (cobDateStr?: string, weekMapping?: WeekMapping): number => {
  const { year, month, day } = parseCobParts(cobDateStr);

  if (weekMapping && hasAnyConfiguredWeek(weekMapping)) {
    // 1. Exact membership check in explicit days[]
    for (let w = 1; w <= 5; w++) {
      const m = weekMapping[String(w)];
      if (Array.isArray(m?.days) && m.days.includes(day)) {
        return w;
      }
    }
    // 2. Span check [min..max] (handles mid-week holiday or legacy start/end)
    for (let w = 1; w <= 5; w++) {
      const days = expandWeekEntryDays(weekMapping[String(w)], year, month);
      if (days.length > 0 && day >= days[0] && day <= days[days.length - 1]) {
        return w;
      }
    }
    // 3. If COB falls on an off-day between weeks, snap to the latest week started <= day
    let nearestWeek = 0;
    let nearestEnd = -1;
    for (let w = 1; w <= 5; w++) {
      const days = expandWeekEntryDays(weekMapping[String(w)], year, month);
      if (days.length > 0 && days[0] <= day && days[days.length - 1] > nearestEnd) {
        nearestEnd = days[days.length - 1];
        nearestWeek = w;
      }
    }
    if (nearestWeek > 0) return nearestWeek;
  }

  // Fallback to strict math
  return Math.min(Math.ceil(day / 7), 5);
};

export const getActiveWeeksCount = (weekMapping?: WeekMapping): number => {
  if (!weekMapping) return 5;
  let count = 0;
  for (let w = 1; w <= 5; w++) {
    const m = weekMapping[String(w)];
    if (!m) continue;
    if (Array.isArray(m.days)) {
      if (m.days.length > 0) count++;
    } else if (m.start || m.end) {
      count++;
    }
  }
  return count > 0 ? count : 5;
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
 * using the configured Week Date Configuration (weekMapping) when present.
 * Falls back to all Mon-Sat days in the month if unconfigured.
 */
export const getConfiguredSellingDays = (
  year: number,
  month: number,
  weekMapping?: WeekMapping
): { days: number[]; fromWeekConfig: boolean; rangesSummary: string } => {
  const daysInMonth = new Date(year, month, 0).getDate();
  const sellingDaysSet = new Set<number>();
  const summaryParts: string[] = [];

  if (weekMapping && hasAnyConfiguredWeek(weekMapping)) {
    for (let w = 1; w <= 5; w++) {
      const wDays = expandWeekEntryDays(weekMapping[String(w)], year, month);
      if (wDays.length > 0) {
        wDays.forEach(d => sellingDaysSet.add(d));
        summaryParts.push(`W${w}: ${formatCompactDayRanges(wDays)}`);
      }
    }
    if (sellingDaysSet.size > 0) {
      return {
        days: Array.from(sellingDaysSet).sort((a, b) => a - b),
        fromWeekConfig: true,
        rangesSummary: summaryParts.join(' | ')
      };
    }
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
  weekMapping?: WeekMapping
): number => {
  const { days } = getConfiguredSellingDays(year, month, weekMapping);
  return days.filter(d => d <= upToDay).length;
};

/**
 * Calculates selling days elapsed/total using Week Date Configuration (weekMapping)
 * when configured (WYSIWYG painted dates, including working Sundays), falling back
 * to Mon-Sat for the given COB date or historical snapshot month (YYYY-MM).
 */
export const getSellingDaysPacing = (
  cobDateStr?: string,
  selectedMonth?: string,
  weekMapping?: WeekMapping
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
    const parsed = parseCobParts(cobDateStr);
    year = parsed.year;
    month = parsed.month;
    cobDay = parsed.day;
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

  const cobStrForWeek = `${year}-${String(month).padStart(2, '0')}-${String(clampedCobDay).padStart(2, '0')}`;
  const currentWeek = getCurrentWeek(cobStrForWeek, weekMapping);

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
