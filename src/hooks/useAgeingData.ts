import { useState, useEffect } from 'react';
import { collection, getDocs, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../contexts/AuthContext';
import { get, set } from 'idb-keyval';

export const DAYS_TO_GO_BUFFER = 5;

export const computeDaysToGo = (expiryDateStr: string, fallbackDays?: number | string): number | string => {
  let daysToGo: number | string = fallbackDays ?? 0;
  if (expiryDateStr) {
    const expiry = new Date(expiryDateStr);
    if (!isNaN(expiry.getTime())) {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      expiry.setHours(0, 0, 0, 0);
      const diffTime = expiry.getTime() - now.getTime();
      daysToGo = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) - DAYS_TO_GO_BUFFER;
    }
  } else if (typeof daysToGo === 'number') {
    daysToGo = daysToGo - DAYS_TO_GO_BUFFER;
  }
  if (typeof daysToGo === 'number' && daysToGo <= 0) {
    return 'Expired';
  }
  return daysToGo;
};

export interface AgeingStatusOption {
  label: string;
  color: string;
}

export interface AgeingOptionsConfig {
  sources: string[];
  statuses: AgeingStatusOption[];
}

// Compact tuple: [date (YYYY-MM-DD), qty, uom, origin ('S' = System upload, 'M' = Manual edit)]
export type QtyHistoryEntry = [string, number, string, 'S' | 'M'];

const MAX_QTY_HISTORY = 15;

export const normalizeQtyHistory = (rawHistory: QtyHistoryEntry[] | undefined): QtyHistoryEntry[] => {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];
  const merged: QtyHistoryEntry[] = [];
  rawHistory.forEach(e => {
    if (!Array.isArray(e) || e.length < 3) return;
    const entry: QtyHistoryEntry = [
      String(e[0] || '').trim(),
      Number(e[1]) || 0,
      String(e[2] || '').trim(),
      (e[3] === 'M' ? 'M' : 'S') as 'S' | 'M'
    ];
    // Treat same-date entries (Manual Edit or System Upload) as one snapshot — latest update for that date wins
    const existingIdx = merged.findIndex(m => m[0] === entry[0]);
    if (existingIdx !== -1) {
      merged[existingIdx] = entry;
    } else {
      merged.push(entry);
    }
  });
  return merged.length > MAX_QTY_HISTORY ? merged.slice(merged.length - MAX_QTY_HISTORY) : merged;
};

export const appendQtyHistory = (
  existingHistory: QtyHistoryEntry[] | undefined,
  prevSnapshot: { date?: string; qty?: number; uom?: string; source?: string } | null,
  newDate: string,
  newQty: number,
  newUom: string,
  origin: 'S' | 'M'
): QtyHistoryEntry[] => {
  const history: QtyHistoryEntry[] = normalizeQtyHistory(existingHistory);

  // Seed baseline from previous row if history wasn't tracked yet
  if (history.length === 0 && prevSnapshot && prevSnapshot.qty !== undefined) {
    const prevDate = String(prevSnapshot.date || '').trim() || 'Previous';
    const prevOrigin: 'S' | 'M' = prevSnapshot.source === 'Manual' ? 'M' : 'S';
    history.push([prevDate, Number(prevSnapshot.qty) || 0, String(prevSnapshot.uom || newUom || '').trim(), prevOrigin]);
  }

  const safeDate = (newDate || new Date().toISOString().split('T')[0]).trim();
  const nextEntry: QtyHistoryEntry = [safeDate, newQty, String(newUom || '').trim(), origin];
  // Merge same-date entries regardless of origin (Manual Edit or System Upload)
  const sameDateIdx = history.findIndex(e => e[0] === safeDate);
  if (sameDateIdx !== -1) {
    history[sameDateIdx] = nextEntry;
  } else {
    history.push(nextEntry);
  }

  return history.length > MAX_QTY_HISTORY ? history.slice(history.length - MAX_QTY_HISTORY) : history;
};

export const DEFAULT_AGEING_OPTIONS: AgeingOptionsConfig = {
  sources: [
    'Warehouse',
    'Trade Return',
    'Van Return',
    'Plant Delivery',
    'Branch Transfer'
  ],
  statuses: [
    { label: 'For Push', color: '#3b82f6' },
    { label: 'For Promo/Discount', color: '#f59e0b' },
    { label: 'For Pull-Out', color: '#fb923c' },
    { label: 'For Disposal/B.O.', color: '#ef4444' },
    { label: 'Sold/Cleared', color: '#10b981' }
  ]
};

export interface AgeingRow {
  branch: string;
  category: string;
  item_code: string;
  item_description: string;
  ads: number;
  production_date: string;
  expiry_date: string;
  qty: number;
  uom: string;
  days_to_go: number | string;
  idl: string | number;
  timestamp?: string;
  source?: string; // 'System' | 'Manual'
  stock_source?: string;
  status?: string;
  remarks?: string;
  qty_history?: QtyHistoryEntry[];
  pending_delete?: boolean;
  delete_requested_by?: string;
  delete_requested_at?: string;
  _is_new_or_edited?: boolean;
}

export const useAgeingOptions = () => {
  const { currentUser } = useAuth();
  const [options, setOptions] = useState<AgeingOptionsConfig>(DEFAULT_AGEING_OPTIONS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) return;
    const unsub = onSnapshot(
      doc(db, 'settings', 'ageing_options'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setOptions({
            sources: Array.isArray(d.sources) ? d.sources : DEFAULT_AGEING_OPTIONS.sources,
            statuses: Array.isArray(d.statuses) ? d.statuses : DEFAULT_AGEING_OPTIONS.statuses
          });
        } else {
          setOptions(DEFAULT_AGEING_OPTIONS);
        }
        setLoading(false);
      },
      (err) => {
        console.error('Error loading Ageing dropdown options:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [currentUser]);

  return { options, loading };
};

export const useAgeingData = () => {
  const { currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AgeingRow[]>([]);
  const [reportDate, setReportDate] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const globalDoc = await getDoc(doc(db, 'settings', 'global'));
      const globalData = globalDoc.exists() ? globalDoc.data() : null;
      const lastAgeingUpload = globalData?.lastAgeingUpload || 0;
      const ageingDate = globalData?.ageingReportDate || '';
      setReportDate(ageingDate);

      const cacheKey = 'ageing_data_cache_v8';
      const cachedData = await get(cacheKey);
      const cachedUpload = await get('ageing_lastUpload');
      const recalculateDaysToGo = (items: AgeingRow[]) => {
        return items
          .filter(item => Boolean(String(item.item_code || '').trim() || String(item.item_description || '').trim()))
          .map(item => ({
            ...item,
            days_to_go: item.expiry_date ? computeDaysToGo(item.expiry_date) : item.days_to_go,
            qty_history: item.qty_history ? normalizeQtyHistory(item.qty_history) : undefined
          }));
      };

      if (cachedData && cachedUpload === lastAgeingUpload) {
        setRows(recalculateDaysToGo(cachedData));
        setLoading(false);
        return;
      }

      const snap = await getDocs(collection(db, 'ageing_data'));
      const allRows: AgeingRow[] = [];
      snap.forEach(d => {
        const data = d.data();
        if (data.rows) {
          const parsed = JSON.parse(data.rows);
          parsed.forEach((r: any) => {
            const getValue = (possibleKeys: string[]) => {
              const keys = Object.keys(r);
              for (const pk of possibleKeys) {
                const normalizedPk = pk.toLowerCase().replace(/[^a-z0-9]/g, '');
                const match = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedPk);
                if (match && r[match] !== undefined && r[match] !== null) return r[match];
              }
              return '';
            };

            const formatExcelDate = (val: any) => {
              if (!val) return '';
              if (typeof val === 'number') {
                const date = new Date((val - 25569) * 86400 * 1000);
                return date.toISOString().split('T')[0];
              }
              return String(val);
            };

            const expiryDateStr = formatExcelDate(getValue(['expiry_date', 'expirydate', 'expdate']));
            const rawFallbackDays = parseFloat(getValue(['days_to_go', 'daystogo', 'days']) || 0);
            const daysToGo = computeDaysToGo(expiryDateStr, rawFallbackDays);

            const branchVal = String(getValue(['branch']) || '').trim();
            const itemCodeVal = String(getValue(['item_code', 'itemcode', 'productcode']) || '').trim();
            const itemDescVal = String(getValue(['item_description', 'itemdescription', 'description', 'productdescription']) || '').trim();
            // Skip blank trailing/formula rows from Excel
            if (!itemCodeVal && !itemDescVal) return;

            allRows.push({
              branch: branchVal,
              category: String(getValue(['category']) || '').trim(),
              item_code: itemCodeVal,
              item_description: itemDescVal,
              ads: parseFloat(getValue(['ads']) || 0),
              production_date: formatExcelDate(getValue(['production_date', 'productiondate', 'proddate', 'mfgdate'])),
              expiry_date: expiryDateStr,
              qty: parseFloat(getValue(['qty', 'quantity']) || 0),
              uom: getValue(['uom', 'unit']),
              days_to_go: daysToGo,
              idl: getValue(['idl']),
              timestamp: r.timestamp || '',
              source: r.source || '',
              stock_source: String(r.stock_source ?? getValue(['stock_source', 'stocksource']) ?? '').trim(),
              status: String(r.status ?? getValue(['status']) ?? '').trim(),
              remarks: String(r.remarks ?? getValue(['remarks', 'remark', 'notes']) ?? '').trim(),
              qty_history: Array.isArray(r.qty_history) ? normalizeQtyHistory(r.qty_history) : undefined,
              pending_delete: Boolean(r.pending_delete),
              delete_requested_by: String(r.delete_requested_by || ''),
              delete_requested_at: String(r.delete_requested_at || '')
            });
          });
        }
      });

      await set(cacheKey, allRows);
      await set('ageing_lastUpload', lastAgeingUpload);
      setRows(recalculateDaysToGo(allRows));
    } catch (err) {
      console.error('Error fetching Ageing data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser) return;
    fetchData();
  }, [currentUser]);

  return { loading, rows, reportDate, refresh: fetchData };
};
