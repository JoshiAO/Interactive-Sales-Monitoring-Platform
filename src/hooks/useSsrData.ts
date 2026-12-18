import { useState, useEffect, useMemo } from 'react';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../contexts/AuthContext';
import { get, set } from 'idb-keyval';
import { usePricelist } from './usePricelist';
import { useProductAds } from './useProductAds';
import { useAgeingData } from './useAgeingData';
import {
  computeSsrValuation,
  normalizeTmoType,
  extractParentSku,
  type SsrCompactTuple,
  type SsrMonthlySkuTuple,
  type SsrDailyTrendTuple,
  type TmoPillarDailyTuple,
  type SsrUploadTag,
  type TmoPillarType
} from '../utils/tmoParsers';

export interface SsrEnrichedRow {
  key: string; // "BRANCH:CODE"
  branch: string;
  product_code: string;
  product_description: string;
  category: string;
  tmo_type: TmoPillarType | 'REGULAR';
  parent_sku: string;
  on_hand_cs: number;
  on_hand_scs: number;
  on_hand_pc: number;
  alloc_cs: number;
  alloc_scs: number;
  alloc_pc: number;
  total_cs: number; // on_hand_cs + alloc_cs
  total_inv_amount: number;
  total_value: number;
  on_hand_value: number;
  alloc_value: number;
  price_cs: number;
  is_estimated_value: boolean;
  branch_ads: number;
  doi: number | null; // Days of Inventory = on_hand_cs / branch_ads
  bom_oh_cs: number | null;
  bom_al_cs: number | null;
  bom_total_cs: number | null;
  bom_value: number | null;
  eom_oh_cs: number | null;
  eom_al_cs: number | null;
  eom_total_cs: number | null;
  eom_value: number | null;
  avail_days_in_stock: number;
  avail_total_days: number;
  avail_pct: number | null;
  min_days_to_go: number | null; // Nearest expiry from Ageing Report
}

export interface SsrDailyPoint {
  date: string;
  label: string;
  totalCs: number;
  totalVal: number;
  kneCs: number;
  kneVal: number;
  keaCs: number;
  keaVal: number;
  promoCs: number;
  promoVal: number;
  npdCs: number;
  npdVal: number;
  tdCs: number;
  tdVal: number;
  priceOffCs: number;
  priceOffVal: number;
}

interface RawSsrBundle {
  date: string;
  tag: SsrUploadTag | '';
  tuples: SsrCompactTuple[];
  bomDate: string;
  eomDate: string;
  bomMap: Record<string, SsrMonthlySkuTuple>;
  eomMap: Record<string, SsrMonthlySkuTuple>;
  dailyMap: Record<string, SsrDailyTrendTuple>;
  dailyByBranch: Record<string, Record<string, TmoPillarDailyTuple>>;
  availDays: string[];
  availHits: Record<string, number>;
  masterMap: Record<string, [string, string]>;
  tmoItems: Record<string, { desc: string; category: string; type: TmoPillarType; parent_sku: string }>;
}

const emptyBundle: RawSsrBundle = {
  date: '',
  tag: '',
  tuples: [],
  bomDate: '',
  eomDate: '',
  bomMap: {},
  eomMap: {},
  dailyMap: {},
  dailyByBranch: {},
  availDays: [],
  availHits: {},
  masterMap: {},
  tmoItems: {}
};

export const useSsrData = (monthKey: string) => {
  const { currentUser, role, branch: userBranch, salesmanId, selectedMonth } = useAuth();
  const { priceMap, loading: priceLoading } = usePricelist();
  const { adsMap, loading: adsLoading } = useProductAds();
  const { rows: ageingRows, loading: ageingLoading } = useAgeingData();
  const [rawLoading, setRawLoading] = useState(true);
  const [bundle, setBundle] = useState<RawSsrBundle>(emptyBundle);

  // Determine forced branch for Supervisor / Salesman
  const lockedBranch = useMemo(() => {
    if (role === 'supervisor' || role === 'salesman') {
      const b = String(userBranch || '').trim().toUpperCase();
      if (b === 'KNE' || b === 'KEA') return b;
      const sid = String(salesmanId || '').trim().toUpperCase();
      if (sid.startsWith('KNE')) return 'KNE';
      if (sid.startsWith('KEA')) return 'KEA';
    }
    return null;
  }, [role, userBranch, salesmanId]);

  useEffect(() => {
    if (!currentUser || !monthKey) return;
    const fetchSsr = async () => {
      setRawLoading(true);
      try {
        const globalDoc = await getDoc(doc(db, 'settings', 'global'));
        const globalData = globalDoc.exists() ? globalDoc.data() : null;
        const lastSsrUpload = globalData?.lastSsrUpload || 0;
        const lastRefUpload = globalData?.lastReferenceUpload || 0;
        const stamp = `${lastSsrUpload}_${lastRefUpload}_${selectedMonth || 'current'}`;

        const cacheKey = `ssr_bundle_v2_${monthKey}`;
        const cachedData = await get(cacheKey);
        const cachedStamp = await get(`ssr_bundle_stamp_v2_${monthKey}`);

        if (cachedData && cachedStamp === stamp) {
          setBundle(cachedData);
          setRawLoading(false);
          return;
        }

        const isHistorical = selectedMonth && selectedMonth !== 'current';
        const [currSnap, monthlySnap, masterSnap, tmoSnap] = await Promise.all([
          isHistorical ? Promise.resolve(null) : getDoc(doc(db, 'ssr_current', 'all')),
          getDoc(doc(db, 'ssr_monthly', monthKey)),
          getDoc(doc(db, 'reference_masterlist', 'all')),
          getDocs(collection(db, 'npd_promopack_items'))
        ]);

        let tuples: SsrCompactTuple[] = [];
        let date = '';
        let tag: SsrUploadTag | '' = '';

        if (currSnap && currSnap.exists()) {
          const cd = currSnap.data();
          date = String(cd.date || '');
          tag = (cd.tag as SsrUploadTag) || 'Daily';
          if (cd.rows) {
            try { tuples = JSON.parse(cd.rows); } catch { tuples = []; }
          }
        }

        let bomDate = '', eomDate = '';
        let bomMap: Record<string, SsrMonthlySkuTuple> = {};
        let eomMap: Record<string, SsrMonthlySkuTuple> = {};
        let dailyMap: Record<string, SsrDailyTrendTuple> = {};
        let dailyByBranch: Record<string, Record<string, TmoPillarDailyTuple>> = {};
        let availDays: string[] = [];
        let availHits: Record<string, number> = {};

        if (monthlySnap.exists()) {
          const md = monthlySnap.data();
          bomDate = String(md.bom_date || '');
          eomDate = String(md.eom_date || '');
          dailyMap = md.daily || {};
          dailyByBranch = md.daily_by_branch || {};
          availDays = Array.isArray(md.avail_days) ? md.avail_days : [];
          if (md.bom) { try { bomMap = JSON.parse(md.bom); } catch { bomMap = {}; } }
          if (md.eom) { try { eomMap = JSON.parse(md.eom); } catch { eomMap = {}; } }
          if (md.avail_hits) { try { availHits = JSON.parse(md.avail_hits); } catch { availHits = {}; } }

          // If viewing a historical month, reconstruct display tuples from EOM (or BOM fallback)
          if (isHistorical) {
            const sourceMap = Object.keys(eomMap).length > 0 ? eomMap : bomMap;
            date = eomDate || bomDate || monthKey;
            tag = Object.keys(eomMap).length > 0 ? 'EOM' : (Object.keys(bomMap).length > 0 ? 'BOM' : '');
            tuples = Object.entries(sourceMap).map(([skuKey, val]) => {
              const [br, code] = skuKey.split(':');
              return [br, code, val[0], 0, val[1], val[2], 0, val[3], val[4]];
            });
          }
        }

        let masterMap: Record<string, [string, string]> = {};
        if (masterSnap.exists() && masterSnap.data().data) {
          try { masterMap = JSON.parse(masterSnap.data().data); } catch { masterMap = {}; }
        }

        const tmoItems: Record<string, { desc: string; category: string; type: TmoPillarType; parent_sku: string }> = {};
        tmoSnap.forEach(d => {
          const r = d.data();
          const code = String(r.product_code || r['Product Code'] || d.id).trim();
          if (code) {
            tmoItems[code] = {
              desc: String(r.product_description || r['Product Description'] || r.description || '').trim(),
              category: String(r.category || r['Category'] || '').trim(),
              type: normalizeTmoType(r.type || r['Type']),
              parent_sku: extractParentSku(r)
            };
          }
        });

        const nextBundle: RawSsrBundle = {
          date, tag, tuples, bomDate, eomDate, bomMap, eomMap, dailyMap, dailyByBranch, availDays, availHits, masterMap, tmoItems
        };
        await set(cacheKey, nextBundle);
        await set(`ssr_bundle_stamp_v2_${monthKey}`, stamp);
        setBundle(nextBundle);
      } catch (err) {
        console.error('Error fetching SSR data:', err);
      } finally {
        setRawLoading(false);
      }
    };
    fetchSsr();
  }, [currentUser, monthKey, selectedMonth]);

  // Nearest Days-to-Go from Ageing Report per "BRANCH:CODE"
  const ageingMinDaysMap = useMemo(() => {
    const map: Record<string, number> = {};
    ageingRows.forEach(r => {
      const br = String(r.branch || '').trim().toUpperCase();
      const code = String(r.item_code || '').trim();
      if (!code) return;
      const dtg = r.days_to_go === 'Expired' ? 0 : Number(r.days_to_go);
      if (isNaN(dtg)) return;
      const k = `${br}:${code}`;
      if (map[k] === undefined || dtg < map[k]) map[k] = dtg;
      const fallbackK = `ALL:${code}`;
      if (map[fallbackK] === undefined || dtg < map[fallbackK]) map[fallbackK] = dtg;
    });
    return map;
  }, [ageingRows]);

  const rows: SsrEnrichedRow[] = useMemo(() => {
    const totalAvailDays = bundle.availDays.length;

    return bundle.tuples
      .filter(t => !lockedBranch || t[0] === lockedBranch)
      .map(t => {
        const [branch, code, ohCs, ohScs, ohPc, alCs, alScs, alPc, invAmt, descFallback] = t;
        const key = `${branch}:${code}`;
        const tmo = bundle.tmoItems[code];
        const master = bundle.masterMap[code];

        const product_description = tmo?.desc || master?.[0] || descFallback || code;
        const category = tmo?.category || master?.[1] || 'Uncategorized';
        const tmo_type: TmoPillarType | 'REGULAR' = tmo ? tmo.type : 'REGULAR';
        const parent_sku = tmo?.parent_sku || '';
        const effectivePriceParentSku = tmo_type === 'TRADEDEALS' ? parent_sku : undefined;

        const valuation = computeSsrValuation(
          {
            product_code: code,
            on_hand_cs: ohCs,
            on_hand_scs: ohScs,
            on_hand_pc: ohPc,
            alloc_cs: alCs,
            alloc_scs: alScs,
            alloc_pc: alPc,
            total_inv_amount: invAmt
          },
          priceMap,
          effectivePriceParentSku
        );

        const adsEntry = adsMap[code] || (parent_sku ? adsMap[parent_sku] : undefined);
        const branch_ads = adsEntry
          ? (adsEntry.branchAds?.[branch] ?? adsEntry.ads ?? 0)
          : 0;
        const doi = branch_ads > 0 ? ohCs / branch_ads : null;

        const bomTuple = bundle.bomMap[key];
        const eomTuple = bundle.eomMap[key];

        const availHits = bundle.availHits[key] || 0;
        const avail_pct = tmo && totalAvailDays > 0
          ? Math.min(100, (availHits / totalAvailDays) * 100)
          : null;

        const min_days_to_go = ageingMinDaysMap[key] ?? ageingMinDaysMap[`ALL:${code}`] ?? null;

        return {
          key,
          branch,
          product_code: code,
          product_description,
          category,
          tmo_type,
          parent_sku,
          on_hand_cs: ohCs,
          on_hand_scs: ohScs,
          on_hand_pc: ohPc,
          alloc_cs: alCs,
          alloc_scs: alScs,
          alloc_pc: alPc,
          total_cs: ohCs + alCs,
          total_inv_amount: invAmt,
          total_value: valuation.totalValue,
          on_hand_value: valuation.onHandValue,
          alloc_value: valuation.allocValue,
          price_cs: valuation.pricePerCase,
          is_estimated_value: valuation.isEstimated,
          branch_ads,
          doi,
          bom_oh_cs: bomTuple ? bomTuple[0] : null,
          bom_al_cs: bomTuple ? bomTuple[2] : null,
          bom_total_cs: bomTuple ? bomTuple[0] + bomTuple[2] : null,
          bom_value: bomTuple ? bomTuple[4] : null,
          eom_oh_cs: eomTuple ? eomTuple[0] : null,
          eom_al_cs: eomTuple ? eomTuple[2] : null,
          eom_total_cs: eomTuple ? eomTuple[0] + eomTuple[2] : null,
          eom_value: eomTuple ? eomTuple[4] : null,
          avail_days_in_stock: availHits,
          avail_total_days: totalAvailDays,
          avail_pct,
          min_days_to_go
        };
      });
  }, [bundle, priceMap, adsMap, ageingMinDaysMap, lockedBranch]);

  // Index SSR by product_code (aggregated across filtered branch or all branches)
  const ssrByProduct = useMemo(() => {
    const map: Record<string, {
      onHandCs: number;
      onHandPc: number;
      allocCs: number;
      allocPc: number;
      totalCs: number;
      totalValue: number;
      bomTotalCs: number;
      hasBom: boolean;
      eomTotalCs: number;
      hasEom: boolean;
      availPct: number | null;
      minDaysToGo: number | null;
      byBranch: Record<string, SsrEnrichedRow>;
    }> = {};

    rows.forEach(r => {
      if (!map[r.product_code]) {
        map[r.product_code] = {
          onHandCs: 0, onHandPc: 0, allocCs: 0, allocPc: 0, totalCs: 0, totalValue: 0,
          bomTotalCs: 0, hasBom: false, eomTotalCs: 0, hasEom: false,
          availPct: null, minDaysToGo: null, byBranch: {}
        };
      }
      const acc = map[r.product_code];
      acc.onHandCs += r.on_hand_cs;
      acc.onHandPc += r.on_hand_pc;
      acc.allocCs += r.alloc_cs;
      acc.allocPc += r.alloc_pc;
      acc.totalCs += r.total_cs;
      acc.totalValue += r.total_value;
      if (r.bom_total_cs !== null) { acc.bomTotalCs += r.bom_total_cs; acc.hasBom = true; }
      if (r.eom_total_cs !== null) { acc.eomTotalCs += r.eom_total_cs; acc.hasEom = true; }
      if (r.avail_pct !== null) {
        acc.availPct = acc.availPct === null ? r.avail_pct : Math.max(acc.availPct, r.avail_pct);
      }
      if (r.min_days_to_go !== null) {
        acc.minDaysToGo = acc.minDaysToGo === null ? r.min_days_to_go : Math.min(acc.minDaysToGo, r.min_days_to_go);
      }
      acc.byBranch[r.branch] = r;
    });

    return map;
  }, [rows]);

  const dailyTrend: SsrDailyPoint[] = useMemo(() => {
    return Object.entries(bundle.dailyMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, arr]) => ({
        date,
        label: date.slice(5), // MM-DD
        totalCs: arr[0] || 0,
        totalVal: arr[1] || 0,
        kneCs: arr[2] || 0,
        kneVal: arr[3] || 0,
        keaCs: arr[4] || 0,
        keaVal: arr[5] || 0,
        promoCs: arr[6] || 0,
        promoVal: arr[7] || 0,
        npdCs: arr[8] || 0,
        npdVal: arr[9] || 0,
        tdCs: arr[10] || 0,
        tdVal: arr[11] || 0,
        priceOffCs: arr[12] || 0,
        priceOffVal: arr[13] || 0
      }));
  }, [bundle.dailyMap]);

  // Enrich per-branch daily SSR with BOM, EOM, and live SSR snapshots so KNE/KEA immediately have BOM -> Latest curves
  const enrichedDailyByBranch = useMemo(() => {
    const out: Record<string, Record<string, TmoPillarDailyTuple>> = {};
    Object.entries(bundle.dailyByBranch || {}).forEach(([br, dateMap]) => {
      out[br] = { ...dateMap };
    });

    const addMapForDate = (dateStr: string, skuMap: Record<string, SsrMonthlySkuTuple>) => {
      if (!dateStr || !skuMap || Object.keys(skuMap).length === 0) return;
      const byBr: Record<string, TmoPillarDailyTuple> = {};
      Object.entries(skuMap).forEach(([skuKey, tuple]) => {
        const sep = skuKey.indexOf(':');
        if (sep === -1) return;
        const br = skuKey.slice(0, sep).toUpperCase();
        const code = skuKey.slice(sep + 1);
        const tmo = bundle.tmoItems[code];
        if (!tmo || !br) return;
        const cs = (Number(tuple[0]) || 0) + (Number(tuple[2]) || 0);
        const val = Number(tuple[4]) || 0;
        if (!byBr[br]) byBr[br] = [0, 0, 0, 0, 0, 0, 0, 0];
        const acc = byBr[br];
        if (tmo.type === 'PROMOPACK') { acc[0] += cs; acc[1] += val; }
        else if (tmo.type === 'NPD') { acc[2] += cs; acc[3] += val; }
        else if (tmo.type === 'TRADEDEALS') { acc[4] += cs; acc[5] += val; }
        else if (tmo.type === 'PRICEOFF') { acc[6] += cs; acc[7] += val; }
      });
      Object.entries(byBr).forEach(([br, acc]) => {
        if (!out[br]) out[br] = {};
        if (!out[br][dateStr]) {
          out[br][dateStr] = acc.map(v => Math.round(v * 100) / 100) as TmoPillarDailyTuple;
        }
      });
    };

    addMapForDate(bundle.bomDate, bundle.bomMap);
    addMapForDate(bundle.eomDate, bundle.eomMap);

    // Ensure current live SSR date is always represented per branch
    if (bundle.date && rows.length > 0) {
      const liveByBr: Record<string, TmoPillarDailyTuple> = {};
      rows.forEach(r => {
        if (r.tmo_type === 'REGULAR' || !r.branch) return;
        if (!liveByBr[r.branch]) liveByBr[r.branch] = [0, 0, 0, 0, 0, 0, 0, 0];
        const acc = liveByBr[r.branch];
        if (r.tmo_type === 'PROMOPACK') { acc[0] += r.total_cs; acc[1] += r.total_value; }
        else if (r.tmo_type === 'NPD') { acc[2] += r.total_cs; acc[3] += r.total_value; }
        else if (r.tmo_type === 'TRADEDEALS') { acc[4] += r.total_cs; acc[5] += r.total_value; }
        else if (r.tmo_type === 'PRICEOFF') { acc[6] += r.total_cs; acc[7] += r.total_value; }
      });
      Object.entries(liveByBr).forEach(([br, acc]) => {
        if (!out[br]) out[br] = {};
        if (!out[br][bundle.date]) {
          out[br][bundle.date] = acc.map(v => Math.round(v * 100) / 100) as TmoPillarDailyTuple;
        }
      });
    }

    return out;
  }, [bundle.dailyByBranch, bundle.bomDate, bundle.bomMap, bundle.eomDate, bundle.eomMap, bundle.date, bundle.tmoItems, rows]);

  return {
    loading: rawLoading || priceLoading || adsLoading || ageingLoading,
    rows,
    ssrByProduct,
    dailyTrend,
    dailyByBranch: enrichedDailyByBranch,
    ssrDate: bundle.date,
    ssrLastTag: bundle.tag,
    bomDate: bundle.bomDate,
    eomDate: bundle.eomDate,
    availTotalDays: bundle.availDays.length,
    lockedBranch,
    hasSsrData: bundle.tuples.length > 0 || dailyTrend.length > 0
  };
};

