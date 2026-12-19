export const formatPeso = (val: number, decimals: number = 2): string => {
  if (!Number.isFinite(val)) return '₱0.00';
  return `₱${val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
};

export const formatCompactPeso = (val: number): string => {
  if (!Number.isFinite(val)) return '₱0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}₱${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}₱${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}₱${(abs / 1_000).toFixed(1)}K`;
  return `${sign}₱${abs.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
};

export const formatCompactNum = (val: number): string => {
  if (!Number.isFinite(val)) return '0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString(undefined, { maximumFractionDigits: 1 })}`;
};

export const computeMomDelta = (current: number, previous?: number | null): number | null => {
  if (previous === undefined || previous === null || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
};

export const formatMonthShort = (monthKey: string): string => {
  const parts = monthKey.split('-').map(Number);
  if (parts.length < 2) return monthKey;
  return new Date(parts[0], parts[1] - 1, 1).toLocaleDateString('en-US', { month: 'short' });
};

