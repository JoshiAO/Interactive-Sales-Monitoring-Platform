import { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../contexts/AuthContext';
import { get, set } from 'idb-keyval';
import { normalizeTmoType, type TmoPillarType, type TmoPillarDailyTuple } from '../utils/tmoParsers';

export interface TmoDailyNetInvPoint {
  date: string;
  label: string;
  // Daily (non-cumulative) values
  promoCs: number;
  promoVal: number;
  npdCs: number;
  npdVal: number;
  tdCs: number;
  tdVal: number;
  priceOffCs: number;
  priceOffVal: number;
  totalCs: number;
  totalVal: number;
  // Cumulative MTD running totals
  cumPromoCs: number;
  cumPromoVal: number;
  cumNpdCs: number;
  cumNpdVal: number;
  cumTdCs: number;
  cumTdVal: number;
  cumPriceOffCs: number;
  cumPriceOffVal: number;
  cumTotalCs: number;
  cumTotalVal: number;
}

export interface TmoCustomerEntry {
  code: string;
  name: string;
  channel?: string;
  stt: number;
  volume: number;
  gsr: number;
  bsr: number;
  uba: number;
}

export interface TmoSalesmanEntry {
  code: string;
  name: string;
  team: string;
  branch: string;
  stt: number;
  volume: number;
  gsr: number;
  bsr: number;
  uba: number;
  customers: TmoCustomerEntry[];
}

export interface TmoItem {
  product_code: string;
  product_description: string;
  type: TmoPillarType;
  category: string;
  parent_sku: string;
  is_free_goods: boolean;
  stt: number;
  volume: number;
  gsr: number;
  bsr: number;
  uba: number;
  branches: Record<string, { stt: number; volume: number; gsr: number; bsr: number; uba: number }>;
  weekly: Record<string, { stt: number; volume: number; uba: number }>;
  channels: Record<string, { stt: number; volume: number; gsr: number; bsr: number; uba: number }>;
  salesmen: TmoSalesmanEntry[];
}

export interface TmoRollupRow {
  key: string;
  label: string;
  subLabel?: string;
  branch?: string;
  team?: string;
  stt: number;
  volume: number;
  gsr: number;
  bsr: number;
  uba: number;
  itemCount: number;
  items?: Array<{
    product_code: string;
    product_description: string;
    type: TmoPillarType;
    stt: number;
    volume: number;
    gsr: number;
    bsr: number;
    uba: number;
  }>;
  customers?: TmoCustomerEntry[];
}

export interface PillarAnalytics {
  items: TmoItem[];
  totals: {
    stt: number;
    volume: number;
    gsr: number;
    bsr: number;
    uba: number;
    activeItems: number;
    totalItems: number;
  };
  byBranch: TmoRollupRow[];
  byTeam: TmoRollupRow[];
  bySalesman: TmoRollupRow[];
  byWeek: Array<{ week: string; stt: number; volume: number; uba: number }>;
  byChannel: TmoRollupRow[];
  byCategory: TmoRollupRow[];
}

interface RawTmoPayload {
  items: TmoItem[];
  teamMap: Record<string, { team: string; service_model: string }>;
  cmlBySalesman: Record<string, { cml: number; branch: string; team: string }>;
  dailyNetInv: Record<string, TmoPillarDailyTuple>;
  dailyNetInvByBranch: Record<string, Record<string, TmoPillarDailyTuple>>;
  cobDate: string;
}

const buildDailyNetInvSeries = (dict: Record<string, TmoPillarDailyTuple> | undefined): TmoDailyNetInvPoint[] => {
  if (!dict) return [];
  const dates = Object.keys(dict).sort((a, b) => a.localeCompare(b));
  let cumPromoCs = 0, cumPromoVal = 0;
  let cumNpdCs = 0, cumNpdVal = 0;
  let cumTdCs = 0, cumTdVal = 0;
  let cumPriceOffCs = 0, cumPriceOffVal = 0;

  return dates.map(date => {
    const arr = dict[date] || [0, 0, 0, 0, 0, 0, 0, 0];
    const promoCs = Number(arr[0]) || 0;
    const promoVal = Number(arr[1]) || 0;
    const npdCs = Number(arr[2]) || 0;
    const npdVal = Number(arr[3]) || 0;
    const tdCs = Number(arr[4]) || 0;
    const tdVal = Number(arr[5]) || 0;
    const priceOffCs = Number(arr[6]) || 0;
    const priceOffVal = Number(arr[7]) || 0;
    const totalCs = promoCs + npdCs + tdCs + priceOffCs;
    const totalVal = promoVal + npdVal + tdVal + priceOffVal;

    cumPromoCs += promoCs;
    cumPromoVal += promoVal;
    cumNpdCs += npdCs;
    cumNpdVal += npdVal;
    cumTdCs += tdCs;
    cumTdVal += tdVal;
    cumPriceOffCs += priceOffCs;
    cumPriceOffVal += priceOffVal;

    return {
      date,
      label: date.length >= 10 ? date.slice(5) : date,
      promoCs, promoVal,
      npdCs, npdVal,
      tdCs, tdVal,
      priceOffCs, priceOffVal,
      totalCs, totalVal,
      cumPromoCs: Math.round(cumPromoCs * 100) / 100,
      cumPromoVal: Math.round(cumPromoVal * 100) / 100,
      cumNpdCs: Math.round(cumNpdCs * 100) / 100,
      cumNpdVal: Math.round(cumNpdVal * 100) / 100,
      cumTdCs: Math.round(cumTdCs * 100) / 100,
      cumTdVal: Math.round(cumTdVal * 100) / 100,
      cumPriceOffCs: Math.round(cumPriceOffCs * 100) / 100,
      cumPriceOffVal: Math.round(cumPriceOffVal * 100) / 100,
      cumTotalCs: Math.round((cumPromoCs + cumNpdCs + cumTdCs + cumPriceOffCs) * 100) / 100,
      cumTotalVal: Math.round((cumPromoVal + cumNpdVal + cumTdVal + cumPriceOffVal) * 100) / 100
    };
  });
};

const isCustomerBuying = (stt: number, volume: number, isTradeDeal: boolean) =>
  isTradeDeal ? (volume > 0 || stt >= 1) : stt >= 1;

const deriveBranchFromCode = (code: string): string => {
  const up = String(code || '').trim().toUpperCase();
  if (up.startsWith('KNE')) return 'KNE';
  if (up.startsWith('KEA')) return 'KEA';
  return up.length >= 3 ? up.substring(0, 3) : 'UNKNOWN';
};

export const buildPillarAnalytics = (
  scopedItems: TmoItem[],
  pillar: TmoPillarType | 'ALL'
): PillarAnalytics => {
  const items = pillar === 'ALL'
    ? scopedItems
    : scopedItems.filter(i => i.type === pillar);

  const isTdMode = pillar === 'TRADEDEALS' || pillar === 'ALL';

  let totalStt = 0, totalVol = 0, totalGsr = 0, totalBsr = 0, activeItems = 0;
  const overallCusts: Record<string, { stt: number; vol: number }> = {};

  interface RollupAcc {
    label: string;
    subLabel?: string;
    branch?: string;
    team?: string;
    stt: number;
    volume: number;
    gsr: number;
    bsr: number;
    custs: Record<string, { name: string; channel?: string; stt: number; vol: number; gsr: number; bsr: number }>;
    itemSet: Set<string>;
    itemDetails?: Map<string, { product_code: string; product_description: string; type: TmoPillarType; stt: number; volume: number; gsr: number; bsr: number; custs: Set<string> }>;
  }

  const branchMap: Record<string, RollupAcc> = {};
  const teamMap: Record<string, RollupAcc> = {};
  const smMap: Record<string, RollupAcc> = {};
  const channelMap: Record<string, RollupAcc> = {};
  const categoryMap: Record<string, RollupAcc> = {};
  const weekMap: Record<string, { stt: number; volume: number; uba: number }> = {};

  const ensureAcc = (dict: Record<string, RollupAcc>, key: string, meta: Partial<RollupAcc>): RollupAcc => {
    if (!dict[key]) {
      dict[key] = {
        label: meta.label || key,
        subLabel: meta.subLabel,
        branch: meta.branch,
        team: meta.team,
        stt: 0, volume: 0, gsr: 0, bsr: 0,
        custs: {},
        itemSet: new Set<string>()
      };
    }
    return dict[key];
  };

  items.forEach(item => {
    const itemIsTd = item.type === 'TRADEDEALS';
    const hasActivity = item.stt !== 0 || item.volume !== 0 || item.uba > 0 || item.gsr !== 0 || item.bsr !== 0;
    if (hasActivity) activeItems++;

    totalStt += item.stt;
    totalVol += item.volume;
    totalGsr += item.gsr;
    totalBsr += item.bsr;

    const catKey = item.category || 'Uncategorized';
    const catAcc = ensureAcc(categoryMap, catKey, { label: catKey });
    catAcc.stt += item.stt;
    catAcc.volume += item.volume;
    catAcc.gsr += item.gsr;
    catAcc.bsr += item.bsr;
    if (hasActivity) catAcc.itemSet.add(item.product_code);

    // Weekly trend (from item.weekly when unfiltered, or scaled cleanly)
    Object.entries(item.weekly || {}).forEach(([wk, wv]) => {
      if (!wk || wk === 'Unknown') return;
      if (!weekMap[wk]) weekMap[wk] = { stt: 0, volume: 0, uba: 0 };
      weekMap[wk].stt += wv.stt || 0;
      weekMap[wk].volume += wv.volume || 0;
      weekMap[wk].uba += wv.uba || 0;
    });

    item.salesmen.forEach(sm => {
      const br = sm.branch || deriveBranchFromCode(sm.code);
      const tm = sm.team || 'Unassigned';

      const bAcc = ensureAcc(branchMap, br, { label: br, branch: br });
      bAcc.stt += sm.stt;
      bAcc.volume += sm.volume;
      bAcc.gsr += sm.gsr;
      bAcc.bsr += sm.bsr;
      if (sm.stt !== 0 || sm.volume !== 0 || sm.uba > 0) bAcc.itemSet.add(item.product_code);

      const tAcc = ensureAcc(teamMap, tm, { label: tm, team: tm, branch: br });
      tAcc.stt += sm.stt;
      tAcc.volume += sm.volume;
      tAcc.gsr += sm.gsr;
      tAcc.bsr += sm.bsr;
      if (sm.stt !== 0 || sm.volume !== 0 || sm.uba > 0) tAcc.itemSet.add(item.product_code);

      const sAcc = ensureAcc(smMap, sm.code, { label: sm.name || sm.code, subLabel: sm.code, team: tm, branch: br });
      sAcc.stt += sm.stt;
      sAcc.volume += sm.volume;
      sAcc.gsr += sm.gsr;
      sAcc.bsr += sm.bsr;
      if (sm.stt !== 0 || sm.volume !== 0 || sm.uba > 0) {
        sAcc.itemSet.add(item.product_code);
        if (!sAcc.itemDetails) sAcc.itemDetails = new Map();
        const existingItem = sAcc.itemDetails.get(item.product_code);
        if (existingItem) {
          existingItem.stt += sm.stt;
          existingItem.volume += sm.volume;
          existingItem.gsr += sm.gsr;
          existingItem.bsr += sm.bsr;
        } else {
          sAcc.itemDetails.set(item.product_code, {
            product_code: item.product_code,
            product_description: item.product_description,
            type: item.type,
            stt: sm.stt,
            volume: sm.volume,
            gsr: sm.gsr,
            bsr: sm.bsr,
            custs: new Set<string>()
          });
        }
      }

      const smCustomers = sm.customers || [];
      smCustomers.forEach(c => {
        const cid = c.code;
        if (!cid) return;

        if (!overallCusts[cid]) overallCusts[cid] = { stt: 0, vol: 0 };
        overallCusts[cid].stt += c.stt || 0;
        overallCusts[cid].vol += c.volume || 0;

        const addCust = (acc: RollupAcc) => {
          if (!acc.custs[cid]) {
            acc.custs[cid] = { name: c.name || cid, channel: c.channel, stt: 0, vol: 0, gsr: 0, bsr: 0 };
          }
          acc.custs[cid].stt += c.stt || 0;
          acc.custs[cid].vol += c.volume || 0;
          acc.custs[cid].gsr += c.gsr || 0;
          acc.custs[cid].bsr += c.bsr || 0;
        };

        addCust(bAcc);
        addCust(tAcc);
        addCust(sAcc);
        addCust(catAcc);

        if (isCustomerBuying(c.stt || 0, c.volume || 0, itemIsTd)) {
          sAcc.itemDetails?.get(item.product_code)?.custs.add(cid);
        }

        const ch = c.channel || 'Uncategorized';
        const chAcc = ensureAcc(channelMap, ch, { label: ch });
        chAcc.stt += c.stt || 0;
        chAcc.volume += c.volume || 0;
        chAcc.gsr += c.gsr || 0;
        chAcc.bsr += c.bsr || 0;
        chAcc.itemSet.add(item.product_code);
        addCust(chAcc);
      });
    });

    // Fallback for legacy docs that had item.channels without customer-level channel
    if (Object.keys(channelMap).length === 0 && item.channels) {
      Object.entries(item.channels).forEach(([ch, cv]) => {
        const chAcc = ensureAcc(channelMap, ch, { label: ch });
        chAcc.stt += cv.stt || 0;
        chAcc.volume += cv.volume || 0;
        chAcc.gsr += cv.gsr || 0;
        chAcc.bsr += cv.bsr || 0;
      });
    }
  });

  const countDedupUba = (custs: Record<string, { stt: number; vol: number }>) => {
    let count = 0;
    Object.values(custs).forEach(c => {
      if (isCustomerBuying(c.stt, c.vol, isTdMode)) count++;
    });
    return count;
  };

  const toRollupRows = (dict: Record<string, RollupAcc>, includeDetails = false): TmoRollupRow[] =>
    Object.entries(dict)
      .map(([key, acc]) => {
        const custArr: TmoCustomerEntry[] | undefined = includeDetails
          ? Object.entries(acc.custs).map(([cCode, c]) => ({
              code: cCode,
              name: c.name,
              channel: c.channel,
              stt: c.stt,
              volume: c.vol,
              gsr: c.gsr,
              bsr: c.bsr,
              uba: isCustomerBuying(c.stt, c.vol, isTdMode) ? 1 : 0
            })).sort((a, b) => b.stt - a.stt || b.volume - a.volume)
          : undefined;

        const itemsArr = includeDetails && acc.itemDetails
          ? Array.from(acc.itemDetails.values())
              .map(it => ({
                product_code: it.product_code,
                product_description: it.product_description,
                type: it.type,
                stt: it.stt,
                volume: it.volume,
                gsr: it.gsr,
                bsr: it.bsr,
                uba: it.custs.size
              }))
              .sort((a, b) => b.stt - a.stt || b.volume - a.volume)
          : undefined;

        return {
          key,
          label: acc.label,
          subLabel: acc.subLabel,
          branch: acc.branch,
          team: acc.team,
          stt: acc.stt,
          volume: acc.volume,
          gsr: acc.gsr,
          bsr: acc.bsr,
          uba: countDedupUba(acc.custs),
          itemCount: acc.itemSet.size,
          ...(includeDetails ? { customers: custArr, items: itemsArr } : {})
        };
      })
      .sort((a, b) => b.stt - a.stt || b.volume - a.volume);

  const byWeek = Object.entries(weekMap)
    .map(([week, v]) => ({ week, ...v }))
    .sort((a, b) => {
      const nA = parseInt(a.week.replace(/\D/g, ''), 10) || 99;
      const nB = parseInt(b.week.replace(/\D/g, ''), 10) || 99;
      return nA - nB || a.week.localeCompare(b.week);
    });

  return {
    items,
    totals: {
      stt: totalStt,
      volume: totalVol,
      gsr: totalGsr,
      bsr: totalBsr,
      uba: countDedupUba(overallCusts),
      activeItems,
      totalItems: items.length
    },
    byBranch: toRollupRows(branchMap),
    byTeam: toRollupRows(teamMap),
    bySalesman: toRollupRows(smMap, true),
    byWeek,
    byChannel: toRollupRows(channelMap),
    byCategory: toRollupRows(categoryMap)
  };
};

export const useTmoData = (selectedBranch: string = 'all', selectedTeam: string = 'all') => {
  const { currentUser, role, salesmanId, team, selectedMonth } = useAuth();
  const [loading, setLoading] = useState(true);
  const [raw, setRaw] = useState<RawTmoPayload>({
    items: [],
    teamMap: {},
    cmlBySalesman: {},
    dailyNetInv: {},
    dailyNetInvByBranch: {},
    cobDate: new Date().toISOString().split('T')[0]
  });

  useEffect(() => {
    if (!currentUser) return;
    const fetchData = async () => {
      setLoading(true);
      try {
        const globalDoc = await getDoc(doc(db, 'settings', 'global'));
        const globalData = globalDoc.exists() ? globalDoc.data() : null;
        const lastDataUpload = globalData?.lastDataUpload || 0;
        const cobDate = globalData?.cobDate || new Date().toISOString().split('T')[0];

        const monthTag = selectedMonth || 'current';
        const cacheKey = `tmo_data_cache_v2_${monthTag}`;
        const cachedPayload = await get(cacheKey);
        const cachedUpload = await get(`tmo_data_upload_v2_${monthTag}`);

        if (cachedPayload && (monthTag !== 'current' || cachedUpload === lastDataUpload)) {
          setRaw(cachedPayload);
          setLoading(false);
          return;
        }

        // Fetch team reference, metrics collection, CML summary, and compact tmo_summary (for daily Net Inv)
        const isSnapshot = monthTag !== 'current';
        const [teamSnap, metricsSnap, summarySnap, tmoSummarySnap] = await Promise.all([
          isSnapshot ? getDoc(doc(db, 'snapshots', monthTag)) : getDoc(doc(db, 'reference_team_service', 'all')),
          getDocs(
            isSnapshot
              ? collection(db, 'snapshots', monthTag, 'npd_promopack_metrics')
              : collection(db, 'npd_promopack_metrics')
          ),
          isSnapshot ? Promise.resolve(null) : getDoc(doc(db, 'dashboard_metrics_summary', 'all')),
          isSnapshot ? Promise.resolve(null) : getDoc(doc(db, 'tmo_summary', 'current'))
        ]);

        let dailyNetInv: Record<string, TmoPillarDailyTuple> = {};
        let dailyNetInvByBranch: Record<string, Record<string, TmoPillarDailyTuple>> = {};
        const rawTmoSummary = isSnapshot
          ? (teamSnap.exists() ? teamSnap.data().tmo_summary : null)
          : (tmoSummarySnap && tmoSummarySnap.exists() ? tmoSummarySnap.data() : null);
        if (rawTmoSummary?.data) {
          try {
            const parsedSummary = JSON.parse(rawTmoSummary.data);
            if (parsedSummary.daily && typeof parsedSummary.daily === 'object') {
              dailyNetInv = parsedSummary.daily;
            }
            if (parsedSummary.dailyByBranch && typeof parsedSummary.dailyByBranch === 'object') {
              dailyNetInvByBranch = parsedSummary.dailyByBranch;
            }
          } catch {
            // ignore malformed summary JSON
          }
        }

        const teamMap: Record<string, { team: string; service_model: string }> = {};
        const rawTeamObj = isSnapshot
          ? (teamSnap.exists() ? teamSnap.data().reference_team_service || {} : {})
          : (teamSnap.exists() ? teamSnap.data() : {});

        Object.values(rawTeamObj).forEach((row: any) => {
          const sCode = String(row.salesman_code || '').trim();
          if (sCode) {
            teamMap[sCode] = {
              team: String(row.team || 'Unassigned').trim(),
              service_model: String(row.service_model || '').trim()
            };
          }
        });

        // Build CML per salesman for UBA Penetration %
        const cmlBySalesman: Record<string, { cml: number; branch: string; team: string }> = {};
        const rawDashObj = isSnapshot
          ? (teamSnap.exists() ? teamSnap.data().dashboard_metrics || {} : {})
          : (summarySnap && summarySnap.exists() ? summarySnap.data() : {});

        Object.keys(rawDashObj).forEach(sCode => {
          const d = rawDashObj[sCode];
          if (!d || typeof d !== 'object') return;
          cmlBySalesman[sCode] = {
            cml: Number(d.cml_count) || 0,
            branch: deriveBranchFromCode(sCode),
            team: teamMap[sCode]?.team || String(d.team || 'Unassigned')
          };
        });

        const items: TmoItem[] = [];
        metricsSnap.forEach(d => {
          const m = d.data() as any;
          const type = normalizeTmoType(m.type);
          const salesmen: TmoSalesmanEntry[] = (m.salesmen || []).map((s: any) => {
            const code = String(s.code || '').trim();
            return {
              code,
              name: String(s.name || code),
              team: String(s.team || teamMap[code]?.team || 'Unassigned'),
              branch: String(s.branch || deriveBranchFromCode(code)).toUpperCase(),
              stt: Number(s.stt) || 0,
              volume: Number(s.volume) || 0,
              gsr: Number(s.gsr) || 0,
              bsr: Number(s.bsr) || 0,
              uba: Number(s.uba) || 0,
              customers: (s.customers || []).map((c: any) => ({
                code: String(c.code || ''),
                name: String(c.name || c.code || ''),
                channel: c.channel || '',
                stt: Number(c.stt) || 0,
                volume: Number(c.volume) || 0,
                gsr: Number(c.gsr) || 0,
                bsr: Number(c.bsr) || 0,
                uba: Number(c.uba) || 0
              }))
            };
          });

          items.push({
            product_code: String(m.product_code || d.id),
            product_description: String(m.product_description || ''),
            type,
            category: String(m.category || 'Uncategorized'),
            parent_sku: String(m.parent_sku || ''),
            is_free_goods: Boolean(m.is_free_goods),
            stt: Number(m.stt) || 0,
            volume: Number(m.volume) || 0,
            gsr: Number(m.gsr) || 0,
            bsr: Number(m.bsr) || 0,
            uba: Number(m.uba) || 0,
            branches: m.branches || {},
            weekly: m.weekly || {},
            channels: m.channels || {},
            salesmen
          });
        });

        const payload: RawTmoPayload = { items, teamMap, cmlBySalesman, dailyNetInv, dailyNetInvByBranch, cobDate };
        await set(cacheKey, payload);
        await set(`tmo_data_upload_v2_${monthTag}`, lastDataUpload);
        setRaw(payload);
      } catch (err) {
        console.error('Error fetching Trade Marketing data:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [currentUser, selectedMonth]);

  // Role & Branch/Team scoped items
  const scopedItems = useMemo(() => {
    const supervisorTeams = role === 'supervisor' && team
      ? team.split(',').map((t: string) => t.trim())
      : [];

    const isUnfilteredAdmin = (role === 'admin' || role === 'manager') && selectedBranch === 'all' && selectedTeam === 'all';

    return raw.items.map(item => {
      const filteredSalesmen = item.salesmen.filter(sm => {
        if (role === 'salesman') {
          return salesmanId ? sm.code === String(salesmanId) : false;
        }
        if (role === 'supervisor') {
          return supervisorTeams.includes(sm.team);
        }
        if (selectedBranch !== 'all' && sm.branch !== selectedBranch) return false;
        if (selectedTeam !== 'all' && sm.team !== selectedTeam) return false;
        return true;
      });

      if (isUnfilteredAdmin) return item;

      const isTd = item.type === 'TRADEDEALS';
      let stt = 0, volume = 0, gsr = 0, bsr = 0;
      const custAgg: Record<string, { stt: number; vol: number }> = {};

      filteredSalesmen.forEach(sm => {
        stt += sm.stt;
        volume += sm.volume;
        gsr += sm.gsr;
        bsr += sm.bsr;
        sm.customers.forEach(c => {
          if (!custAgg[c.code]) custAgg[c.code] = { stt: 0, vol: 0 };
          custAgg[c.code].stt += c.stt;
          custAgg[c.code].vol += c.volume;
        });
      });

      let uba = 0;
      if (Object.keys(custAgg).length > 0) {
        Object.values(custAgg).forEach(c => {
          if (isCustomerBuying(c.stt, c.vol, isTd)) uba++;
        });
      } else {
        uba = filteredSalesmen.reduce((sum, s) => sum + s.uba, 0);
      }

      // Scale weekly proportionally using bounded share [0..1] so returns in one branch never distort another
      const totalAbsStt = item.salesmen.reduce((s, sm) => s + Math.abs(sm.stt || 0), 0);
      const scopedAbsStt = filteredSalesmen.reduce((s, sm) => s + Math.abs(sm.stt || 0), 0);
      const totalAbsVol = item.salesmen.reduce((s, sm) => s + Math.abs(sm.volume || 0), 0);
      const scopedAbsVol = filteredSalesmen.reduce((s, sm) => s + Math.abs(sm.volume || 0), 0);
      const rawRatio = totalAbsStt > 0
        ? scopedAbsStt / totalAbsStt
        : (totalAbsVol > 0 ? scopedAbsVol / totalAbsVol : 0);
      const ratio = Math.max(0, Math.min(1, rawRatio));
      const scaledWeekly: Record<string, { stt: number; volume: number; uba: number }> = {};
      if (ratio > 0) {
        Object.entries(item.weekly || {}).forEach(([wk, wv]) => {
          scaledWeekly[wk] = {
            stt: (wv.stt || 0) * ratio,
            volume: (wv.volume || 0) * ratio,
            uba: Math.round((wv.uba || 0) * ratio)
          };
        });
      }

      return {
        ...item,
        stt,
        volume,
        gsr,
        bsr,
        uba,
        weekly: scaledWeekly,
        salesmen: filteredSalesmen
      };
    }).sort((a, b) => b.stt - a.stt || b.volume - a.volume);
  }, [raw.items, role, salesmanId, team, selectedBranch, selectedTeam]);

  const availableBranches = useMemo(() => {
    const setBr = new Set<string>();
    raw.items.forEach(it => {
      Object.keys(it.branches || {}).forEach(b => { if (b && b !== 'UNKNOWN') setBr.add(b); });
      it.salesmen.forEach(s => { if (s.branch && s.branch !== 'UNKNOWN') setBr.add(s.branch); });
    });
    if (setBr.size === 0) { setBr.add('KNE'); setBr.add('KEA'); }
    return Array.from(setBr).sort();
  }, [raw.items]);

  // CML Universe matching current role + branch + team scope (for UBA Penetration %)
  const cmlUniverse = useMemo(() => {
    const supervisorTeams = role === 'supervisor' && team
      ? team.split(',').map((t: string) => t.trim())
      : [];

    let total = 0;
    Object.entries(raw.cmlBySalesman).forEach(([sCode, info]) => {
      if (role === 'salesman') {
        if (salesmanId && sCode === String(salesmanId)) total += info.cml;
        return;
      }
      if (role === 'supervisor') {
        if (supervisorTeams.includes(info.team)) total += info.cml;
        return;
      }
      if (selectedBranch !== 'all' && info.branch !== selectedBranch) return;
      if (selectedTeam !== 'all' && info.team !== selectedTeam) return;
      total += info.cml;
    });
    return total;
  }, [raw.cmlBySalesman, role, salesmanId, team, selectedBranch, selectedTeam]);

  const allAnalytics = useMemo(() => buildPillarAnalytics(scopedItems, 'ALL'), [scopedItems]);
  const promoAnalytics = useMemo(() => buildPillarAnalytics(scopedItems, 'PROMOPACK'), [scopedItems]);
  const npdAnalytics = useMemo(() => buildPillarAnalytics(scopedItems, 'NPD'), [scopedItems]);
  const tradeDealAnalytics = useMemo(() => buildPillarAnalytics(scopedItems, 'TRADEDEALS'), [scopedItems]);
  const priceOffAnalytics = useMemo(() => buildPillarAnalytics(scopedItems, 'PRICEOFF'), [scopedItems]);

  const dailyNetInvoicedAll = useMemo(
    () => buildDailyNetInvSeries(raw.dailyNetInv),
    [raw.dailyNetInv]
  );

  const dailyNetInvoiced = useMemo(() => {
    if (selectedBranch !== 'all' && raw.dailyNetInvByBranch?.[selectedBranch]) {
      return buildDailyNetInvSeries(raw.dailyNetInvByBranch[selectedBranch]);
    }
    return dailyNetInvoicedAll;
  }, [raw.dailyNetInvByBranch, selectedBranch, dailyNetInvoicedAll]);

  const activeMonthKey = selectedMonth && selectedMonth !== 'current'
    ? selectedMonth
    : raw.cobDate.substring(0, 7);

  return {
    loading,
    items: scopedItems,
    allAnalytics,
    promoAnalytics,
    npdAnalytics,
    tradeDealAnalytics,
    priceOffAnalytics,
    availableBranches,
    cmlUniverse,
    dailyNetInvoiced,
    dailyNetInvoicedAll,
    dailyNetInvByBranch: raw.dailyNetInvByBranch,
    cobDate: raw.cobDate,
    activeMonthKey
  };
};

