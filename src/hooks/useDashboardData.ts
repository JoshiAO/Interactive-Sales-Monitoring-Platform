import { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../contexts/AuthContext';
import { get, set, del } from 'idb-keyval';
import { useUsersCache } from './useUsersCache';
import { evaluateGamification } from '../utils/evaluateGamification';
import { getPreviousMonthKey, resolveWeekMappingForMonth, type WeekMapping } from '../utils/dateUtils';

export interface DailySalesPoint {
  date: string;
  label: string;
  net: number;
  vol: number;
  cumNet: number;
  cumVol: number;
}

export interface WeeklySalesPoint {
  week: string;
  net: number;
  vol: number;
}

export interface TeamBreakdownItem {
  team: string;
  target: number;
  mtdSales: number;
  uba: number;
  ubaTarget: number;
  volume: number;
  gsr: number;
  bsr: number;
  salesmenCount: number;
  sttPct: number;
  ubaPct: number;
  vd30Actual: number;
  vd30Target: number;
  vd30Pct: number;
}

export interface SupervisorBreakdownItem {
  supervisor: string;
  target: number;
  mtdSales: number;
  uba: number;
  ubaTarget: number;
  volume: number;
  salesmenCount: number;
  sttPct: number;
  ubaPct: number;
}

export interface PrevMonthSummary {
  monthKey: string;
  mtdSales: number;
  target: number;
  uba: number;
  ubaTarget: number;
  mtdVolume: number;
  gsr: number;
  bsr: number;
  cml: number;
}

interface DashboardData {
  target: number;
  mtdSales: number;
  mtdVolume: number;
  gsr: number;
  bsr: number;
  balance: number;
  uba: number;
  ubaTarget: number;
  cml: number;
  vd30: any[];
  categories: any[];
  channels: any[];
  geo: any[];
  allGeo: any[];
  salesmen: any[];
  scopedSalesmen: any[];
  excludedSalesmen: string[];
  excludedVd30Salesmen: string[];
  frequency: { f1: number, f2: number, f3: number, f4: number };
  dailySales: DailySalesPoint[];
  weeklySales: WeeklySalesPoint[];
  teamBreakdown: TeamBreakdownItem[];
  supervisorBreakdown: SupervisorBreakdownItem[];
  prevMonth: PrevMonthSummary | null;
  rawAchievements?: Record<string, any>;
  rawDailyPoints?: Record<string, any>;
  weeklyCommitments?: any;
  historicalMedals?: any;
  refVd30Items: any[];
  cobDate?: string;
  weekMapping?: WeekMapping;
}

export const useDashboardData = (selectedTeam: string = 'all', forceAllSalesmen: boolean | 'team' = false) => {
  const { currentUser, role, salesmanId, team, selectedMonth } = useAuth();
  const { usersCache, loading: usersLoading } = useUsersCache();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData>({
    target: 0,
    mtdSales: 0,
    mtdVolume: 0,
    gsr: 0,
    bsr: 0,
    balance: 0,
    uba: 0,
    ubaTarget: 0,
    cml: 0,
    vd30: [],
    categories: [],
    channels: [],
    geo: [],
    allGeo: [],
    salesmen: [],
    scopedSalesmen: [],
    excludedSalesmen: [],
    excludedVd30Salesmen: [],
    frequency: { f1: 0, f2: 0, f3: 0, f4: 0 },
    dailySales: [],
    weeklySales: [],
    teamBreakdown: [],
    supervisorBreakdown: [],
    prevMonth: null,
    weeklyCommitments: {},
    historicalMedals: {},
    refVd30Items: [],
    cobDate: new Date().toISOString().split('T')[0],
    weekMapping: {}
  });

  useEffect(() => {
    if (!currentUser || usersLoading) return;
    const fetchData = async () => {
      setLoading(true);
      try {
        // Fetch COB Date and lastUpload for cache validation
        const globalDoc = await getDoc(doc(db, 'settings', 'global'));
        const globalData = globalDoc.exists() ? globalDoc.data() : null;
        const lastDataUpload = globalData?.lastDataUpload || 0;
        const lastReferenceUpload = globalData?.lastReferenceUpload || 0;
        const cobDate = globalData?.cobDate || new Date().toISOString().split('T')[0];
        const activeMonthKey = selectedMonth && selectedMonth !== 'current'
          ? selectedMonth
          : cobDate.slice(0, 7);
        const weekMapping = resolveWeekMappingForMonth(
          activeMonthKey,
          globalData?.weekMappingsByMonth,
          globalData?.weekMapping
        );

        const metricsCacheKey = 'dashboard_metrics_cache_v3';
        const referenceCacheKey = 'dashboard_reference_cache_v3';

        const withTimeout = <T>(promise: Promise<T>, ms: number = 1000): Promise<T | null> => {
          return Promise.race([
            promise,
            new Promise<null>(resolve => setTimeout(() => resolve(null), ms))
          ]);
        };

        const cachedMetrics = await withTimeout(get(metricsCacheKey));
        const cachedReference = await withTimeout(get(referenceCacheKey));
        const cachedMetricsUpload = await withTimeout(get('dashboard_lastDataUpload'));
        const cachedRefUpload = await withTimeout(get('dashboard_lastReferenceUpload'));

        let metricsData: any[] = [];
        let sttData: any[] = [];
        let vd30Data: any[] = [];
        let teamData: any[] = [];
        let refVd30Data: any[] = [];
        let snapAchievementsData: any = null;
        let snapWeeklyCommitmentsData: any = null;
        let snapHistoricalMedalsData: any = null;

        if (selectedMonth && selectedMonth !== 'current') {
          const snapshotSnap = await getDoc(doc(db, 'snapshots', selectedMonth));
          if (snapshotSnap.exists()) {
            const snapData = snapshotSnap.data();

            const metricsRaw = snapData.dashboard_metrics || {};
            metricsData = Object.keys(metricsRaw).map(k => ({ id: k, ...metricsRaw[k] }));

            const sttRaw = snapData.salesman_targets || {};
            sttData = Object.keys(sttRaw).map(k => ({ id: k, ...sttRaw[k] }));

            const vd30Raw = snapData.vd30_targets || {};
            vd30Data = Object.keys(vd30Raw).map(k => ({ id: k, ...vd30Raw[k] }));

            const teamRaw = snapData.reference_team_service || {};
            teamData = Object.keys(teamRaw).map(k => ({ id: k, ...teamRaw[k] }));

            const refVd30Raw = snapData.reference_vd30 || {};
            refVd30Data = Object.keys(refVd30Raw).map(k => ({ id: k, ...refVd30Raw[k] }));

            snapAchievementsData = snapData.achievements || {};
            snapWeeklyCommitmentsData = snapData.weekly_commitments || {};
            snapHistoricalMedalsData = snapData.historical_medals || {};
          }
        } else {
          // 1. Deep Cache: Targets and References (Monthly updates) - FETCH FIRST to know teams
          if (cachedReference && cachedRefUpload === lastReferenceUpload) {
            sttData = cachedReference.sttData;
            vd30Data = cachedReference.vd30Data;
            teamData = cachedReference.teamData;
            refVd30Data = cachedReference.refVd30Data;
          } else {
            const [sttSnap, vd30Snap, teamSnap, refVd30Snap] = await Promise.all([
              getDoc(doc(db, 'salesman_targets', 'all')),
              getDoc(doc(db, 'vd30_targets', 'all')),
              getDoc(doc(db, 'reference_team_service', 'all')),
              getDoc(doc(db, 'reference_vd30', 'all'))
            ]);

            const sttRaw = sttSnap.exists() ? sttSnap.data() : {};
            sttData = Object.keys(sttRaw).map(k => ({ id: k, ...sttRaw[k] }));

            const vd30Raw = vd30Snap.exists() ? vd30Snap.data() : {};
            vd30Data = Object.keys(vd30Raw).map(k => ({ id: k, ...vd30Raw[k] }));

            const teamRaw = teamSnap.exists() ? teamSnap.data() : {};
            teamData = Object.keys(teamRaw).map(k => ({ id: k, ...teamRaw[k] }));

            const refVd30Raw = refVd30Snap.exists() ? refVd30Snap.data() : {};
            refVd30Data = Object.keys(refVd30Raw).map(k => ({ id: k, ...refVd30Raw[k] }));

            await withTimeout(set(referenceCacheKey, { sttData, vd30Data, teamData, refVd30Data }));
            await withTimeout(set('dashboard_lastReferenceUpload', lastReferenceUpload));
          }

          // 2. Fast Cache: Dashboard Metrics (Hourly updates)
          if (cachedMetrics && cachedMetricsUpload === lastDataUpload) {
            metricsData = cachedMetrics;
          } else {
            let metricsRaw: Record<string, any> = {};
            if (role === 'admin' || role === 'manager') {
              const metricsSnap = await getDoc(doc(db, 'dashboard_metrics', 'all'));
              metricsRaw = metricsSnap.exists() ? metricsSnap.data() : {};
            } else {
              // Salesmen and Supervisors get the summary doc for leaderboard
              const summarySnap = await getDoc(doc(db, 'dashboard_metrics_summary', 'all'));
              metricsRaw = summarySnap.exists() ? summarySnap.data() : {};

              // Determine which specific salesmen we are allowed to fetch granular data for
              const targetSalesmen: string[] = [];
              if (role === 'salesman' && salesmanId) {
                targetSalesmen.push(String(salesmanId));
              } else if (role === 'supervisor') {
                const supervisorTeams = team ? team.split(',').map((t: string) => t.trim()) : [];
                teamData.forEach((row: any) => {
                  if (supervisorTeams.includes(row.team)) {
                    targetSalesmen.push(String(row.salesman_code));
                  }
                });
              }

              // Fetch granular data individually
              if (targetSalesmen.length > 0) {
                const granularPromises = targetSalesmen.map(id => getDoc(doc(db, 'dashboard_metrics', id)));
                const granularSnaps = await Promise.all(granularPromises);
                granularSnaps.forEach(snap => {
                  if (snap.exists()) {
                    // Merge granular properties (categories, channels, brgy, etc.) into the summary object
                    metricsRaw[snap.id] = { ...metricsRaw[snap.id], ...snap.data() };
                  }
                });
              }
            }
            metricsData = Object.keys(metricsRaw).map(k => ({ id: k, ...metricsRaw[k] }));
            await withTimeout(set(metricsCacheKey, metricsData));
            await withTimeout(set('dashboard_lastDataUpload', lastDataUpload));
          }
        }

        // Fetch non-cached data
        const settingsSnap = await getDoc(doc(db, 'settings', 'performance_panel'));

        const userAvatars: Record<string, string> = {};
        const userNames: Record<string, string> = {};
        const userTypes: Record<string, string> = {};
        const userSupervisors: Record<string, string> = {};
        usersCache.forEach(u => {
          if (u.salesmanId) {
            userAvatars[String(u.salesmanId)] = u.photoURL || '';
            if (u.name) userNames[String(u.salesmanId)] = u.name;
            if (u.salesmanType) userTypes[String(u.salesmanId)] = u.salesmanType;
            if ((u as any).supervisor) {
              const supUser = usersCache.find(x => x.uid === (u as any).supervisor);
              userSupervisors[String(u.salesmanId)] = supUser && supUser.name ? supUser.name : (u as any).supervisor;
            }
          }
        });

        const excludedSalesmen = settingsSnap.exists() ? (settingsSnap.data().excluded_salesmen || []) : [];
        const excludedVd30Salesmen = settingsSnap.exists() ? (settingsSnap.data().excluded_vd30_salesmen || []) : [];

        const vd30DescMap: Record<string, string> = {};
        refVd30Data.forEach((v: any) => {
          if (v.vd30_code) {
            vd30DescMap[v.vd30_code] = v.vd30_description || '';
          }
        });

        const allowedSalesmen = new Set<string>();
        const leaderboardSalesmen = new Set<string>();

        // Filter based on role
        if (forceAllSalesmen === true) {
          teamData.forEach((row: any) => {
            allowedSalesmen.add(String(row.salesman_code));
            leaderboardSalesmen.add(String(row.salesman_code));
          });
        } else if (forceAllSalesmen === 'team' || role === 'supervisor') {
          const supervisorTeams = team ? team.split(',').map((t: string) => t.trim()) : [];
          teamData.forEach((row: any) => {
            if (supervisorTeams.includes(row.team)) {
              allowedSalesmen.add(String(row.salesman_code));
              leaderboardSalesmen.add(String(row.salesman_code));
            }
          });
        } else if (role === 'salesman' && salesmanId) {
          allowedSalesmen.add(String(salesmanId));
          // Salesmen need to see their peers in the leaderboard
          teamData.forEach((row: any) => {
            leaderboardSalesmen.add(String(row.salesman_code));
          });
        } else if (role === 'manager' || role === 'admin') {
          teamData.forEach((row: any) => {
            if (selectedTeam === 'all' || row.team === selectedTeam) {
              allowedSalesmen.add(String(row.salesman_code));
              leaderboardSalesmen.add(String(row.salesman_code));
            }
          });
        }

        let totalMtdSales = 0;
        let totalMtdVolume = 0;
        let totalGsr = 0;
        let totalBsr = 0;
        let totalTarget = 0;
        let totalUba = 0;
        let totalCml = 0;
        let totalUbaTarget = 0;
        let totalF1 = 0, totalF2 = 0, totalF3 = 0, totalF4 = 0;
        const vd30Actuals: Record<string, number> = {};
        const vd30Targets: Record<string, number> = {};
        const categoriesMap: Record<string, number> = {};
        const channelsMap: Record<string, number> = {};
        const geoMap: Record<string, number> = {};
        const dailyMap: Record<string, { net: number; vol: number }> = {};
        const weeklyMap: Record<string, { net: number; vol: number }> = {};
        const salesmenData: Record<string, any> = {};
        const globalVd30ProductDetails: Record<string, { customers: number, volume: number }> = {};

        // Build team lookup map for fast O(1) resolution
        const salesmanTeamMap: Record<string, string> = {};
        const salesmanServiceMap: Record<string, string> = {};
        teamData.forEach((r: any) => {
          const code = String(r.salesman_code || '');
          if (code) {
            salesmanTeamMap[code] = r.team || '';
            salesmanServiceMap[code] = r.service_model || r.service_type || r['Service Model'] || r.type || r.Type || 'Unknown';
          }
        });

        // Build all-team rollup (unfiltered by selectedTeam) for Admin/Manager comparison charts
        const teamRollupMap: Record<string, { target: number; mtdSales: number; uba: number; ubaTarget: number; volume: number; gsr: number; bsr: number; vd30Actual: number; vd30Target: number; salesmenIds: Set<string> }> = {};
        const supervisorTeamsSet = new Set(team ? team.split(',').map((t: string) => t.trim()) : []);
        const canSeeAllTeams = role === 'admin' || role === 'manager' || forceAllSalesmen === true;

        metricsData.forEach((m: any) => {
          const sTeam = salesmanTeamMap[m.id] || m.team || '';
          if (!sTeam) return;
          if (!canSeeAllTeams && !(role === 'supervisor' && supervisorTeamsSet.has(sTeam))) return;
          if (!teamRollupMap[sTeam]) {
            teamRollupMap[sTeam] = { target: 0, mtdSales: 0, uba: 0, ubaTarget: 0, volume: 0, gsr: 0, bsr: 0, vd30Actual: 0, vd30Target: 0, salesmenIds: new Set() };
          }
          const tAcc = teamRollupMap[sTeam];
          const mf1 = m.frequency?.f1 || 0, mf2 = m.frequency?.f2 || 0, mf3 = m.frequency?.f3 || 0, mf4 = m.frequency?.f4 || 0;
          const mUba = m.frequency ? (mf1 + mf2 + mf3 + mf4) : (m.uba || 0);
          tAcc.mtdSales += (m.mtd_net_value || 0);
          tAcc.volume += (m.mtd_volume || 0);
          tAcc.gsr += (m.gsr || 0);
          tAcc.bsr += (m.bsr || 0);
          tAcc.uba += mUba;
          if (m.vd30_placements) {
            Object.values(m.vd30_placements).forEach((v: any) => {
              tAcc.vd30Actual += Number(v) || 0;
            });
          }
          tAcc.salesmenIds.add(m.id);
        });

        sttData.forEach((t: any) => {
          const sTeam = salesmanTeamMap[t.id] || '';
          if (!sTeam) return;
          if (!canSeeAllTeams && !(role === 'supervisor' && supervisorTeamsSet.has(sTeam))) return;
          if (!teamRollupMap[sTeam]) {
            teamRollupMap[sTeam] = { target: 0, mtdSales: 0, uba: 0, ubaTarget: 0, volume: 0, gsr: 0, bsr: 0, vd30Actual: 0, vd30Target: 0, salesmenIds: new Set() };
          }
          teamRollupMap[sTeam].target += parseFloat(t.stt_target) || 0;
          teamRollupMap[sTeam].ubaTarget += parseFloat(t['uba target']) || 0;
          teamRollupMap[sTeam].salesmenIds.add(t.id);
        });

        // Accumulate team VD30 targets (clamped per SSS tier just like individual salesman targets)
        const sssCountBySalesman: Record<string, { small: number; large: number }> = {};
        metricsData.forEach((m: any) => {
          sssCountBySalesman[m.id] = { small: m.sss_small_count || 0, large: m.sss_large_count || 0 };
        });
        vd30Data.forEach((t: any) => {
          const sTeam = salesmanTeamMap[t.id] || '';
          if (!sTeam || !teamRollupMap[sTeam]) return;
          const sss = sssCountBySalesman[t.id] || { small: 0, large: 0 };
          Object.keys(t).forEach(k => {
            if (k.startsWith('F')) {
              let val = parseFloat(t[k]) || 0;
              const baseCode = k.split('_')[0];
              const fNumMatch = baseCode.match(/F0*(\d+)/);
              if (fNumMatch) {
                const fNum = parseInt(fNumMatch[1], 10);
                if (fNum >= 1 && fNum <= 19) {
                  const maxSss = sss.small + sss.large;
                  if (maxSss > 0 && val > maxSss) val = maxSss;
                } else if (fNum >= 20 && fNum <= 30) {
                  if (sss.large > 0 && val > sss.large) val = sss.large;
                }
              }
              teamRollupMap[sTeam].vd30Target += val;
            }
          });
        });

        // Aggregate Metrics
        metricsData.forEach((m: any) => {
          if (!leaderboardSalesmen.has(m.id)) return;
          const isAggregated = allowedSalesmen.has(m.id);

          let f1 = 0, f2 = 0, f3 = 0, f4 = 0;
          if (m.frequency) {
            f1 = m.frequency.f1 || 0;
            f2 = m.frequency.f2 || 0;
            f3 = m.frequency.f3 || 0;
            f4 = m.frequency.f4 || 0;
          }
          const accurateUba = m.frequency ? (f1 + f2 + f3 + f4) : (m.uba || 0);

          const salesmanVd30ActualMap: Record<string, number> = {};
          if (m.vd30_placements) {
            Object.keys(m.vd30_placements).forEach(k => {
              salesmanVd30ActualMap[k] = m.vd30_placements[k];
            });
          }

          if (isAggregated) {
            totalMtdSales += (m.mtd_net_value || 0);
            totalMtdVolume += (m.mtd_volume || 0);
            totalGsr += (m.gsr || 0);
            totalBsr += (m.bsr || 0);
            totalCml += (m.cml_count || 0);
            totalF1 += f1;
            totalF2 += f2;
            totalF3 += f3;
            totalF4 += f4;
            totalUba += accurateUba;

            if (m.vd30_placements) {
              Object.keys(m.vd30_placements).forEach(k => {
                vd30Actuals[k] = (vd30Actuals[k] || 0) + m.vd30_placements[k];
              });
            }

            if (m.vd30_product_details) {
              Object.keys(m.vd30_product_details).forEach(prodCode => {
                if (!globalVd30ProductDetails[prodCode]) {
                  globalVd30ProductDetails[prodCode] = { customers: 0, volume: 0 };
                }
                globalVd30ProductDetails[prodCode].customers += (m.vd30_product_details[prodCode].customers || 0);
                globalVd30ProductDetails[prodCode].volume += (m.vd30_product_details[prodCode].volume || 0);
              });
            }

            if (m.categories) Object.keys(m.categories).forEach(k => categoriesMap[k] = (categoriesMap[k] || 0) + m.categories[k]);
            if (m.channels) Object.keys(m.channels).forEach(k => channelsMap[k] = (channelsMap[k] || 0) + m.channels[k]);

            if (m.daily_sales) {
              Object.keys(m.daily_sales).forEach(dKey => {
                if (!dailyMap[dKey]) dailyMap[dKey] = { net: 0, vol: 0 };
                dailyMap[dKey].net += (m.daily_sales[dKey]?.net || 0);
                dailyMap[dKey].vol += (m.daily_sales[dKey]?.vol || 0);
              });
            }

            if (m.weekly_sales) {
              Object.keys(m.weekly_sales).forEach(wKey => {
                if (!weeklyMap[wKey]) weeklyMap[wKey] = { net: 0, vol: 0 };
                weeklyMap[wKey].net += (m.weekly_sales[wKey]?.net || 0);
                weeklyMap[wKey].vol += (m.weekly_sales[wKey]?.vol || 0);
              });
            }

            const geoSource = role === 'salesman' ? m.brgy : m.town;
            if (geoSource) Object.keys(geoSource).forEach(k => geoMap[k] = (geoMap[k] || 0) + geoSource[k]);
          }

          const estimatedDrops = (f1 * 1) + (f2 * 2) + (f3 * 3) + (f4 * 4);
          const rawDropCount = typeof m.drop_count === 'number' && m.drop_count > 0 ? m.drop_count : 0;
          const dropCount = rawDropCount > 0 ? rawDropCount : (estimatedDrops > 0 ? estimatedDrops : accurateUba);

          salesmenData[m.id] = {
            id: m.id,
            name: userNames[m.id] || m.salesman_name || m.id,
            mtdSales: m.mtd_net_value || 0,
            mtdVolume: m.mtd_volume || 0,
            gsr: m.gsr || 0,
            bsr: m.bsr || 0,
            cml: m.cml_count || 0,
            frequency: { f1, f2, f3, f4 },
            dropCount,
            isExactDrops: rawDropCount > 0,
            categories: m.categories || {},
            channels: m.channels || {},
            uba: accurateUba,
            target: 0,
            ubaTarget: 0,
            vd30ActualMap: salesmanVd30ActualMap,
            vd30TargetMap: {},
            vd30: 0,
            vd30Target: 0,
            cmlSmall: m.sss_small_count || 0,
            cmlLarge: m.sss_large_count || 0,
            photoURL: userAvatars[m.id] || '',
            type: userTypes[m.id] || salesmanServiceMap[m.id] || 'Unknown',
            team: salesmanTeamMap[m.id] || m.team || '',
            supervisor: userSupervisors[m.id] || 'Unknown',
            towns: Object.keys(m.cml_towns && Object.keys(m.cml_towns).length > 0 ? m.cml_towns : m.town || {})
          };
        });

        // Aggregate Targets
        sttData.forEach((t: any) => {
          if (!leaderboardSalesmen.has(t.id)) return;
          const target = parseFloat(t.stt_target) || 0;
          const ubaTgt = parseFloat(t['uba target']) || 0;

          if (allowedSalesmen.has(t.id)) {
            totalTarget += target;
            totalUbaTarget += ubaTgt;
          }

          if (salesmenData[t.id]) {
            salesmenData[t.id].target = target;
            salesmenData[t.id].ubaTarget = ubaTgt;
          }
        });

        vd30Data.forEach((t: any) => {
          if (!leaderboardSalesmen.has(t.id)) return;
          const salesmanVd30TargetMap: Record<string, number> = {};
          const s = salesmenData[t.id];
          const sssSmall = s ? (s.cmlSmall || 0) : 0;
          const sssLarge = s ? (s.cmlLarge || 0) : 0;

          Object.keys(t).forEach(k => {
            if (k.startsWith('F')) {
              let val = parseFloat(t[k]) || 0;
              const baseCode = k.split('_')[0];
              const fNumMatch = baseCode.match(/F0*(\d+)/);
              if (fNumMatch) {
                const fNum = parseInt(fNumMatch[1], 10);
                if (fNum >= 1 && fNum <= 19) {
                  const maxSss = sssSmall + sssLarge;
                  if (maxSss > 0 && val > maxSss) val = maxSss;
                } else if (fNum >= 20 && fNum <= 30) {
                  const maxSss = sssLarge;
                  if (maxSss > 0 && val > maxSss) val = maxSss;
                }
              }

              salesmanVd30TargetMap[k] = val;

              if (allowedSalesmen.has(t.id)) {
                vd30Targets[k] = (vd30Targets[k] || 0) + val;
              }
            }
          });
          if (salesmenData[t.id]) {
            salesmenData[t.id].vd30TargetMap = salesmanVd30TargetMap;
          }
        });

        // Evaluate per-salesman VD30 performance based on actuals meeting targets
        Object.values(salesmenData).forEach(s => {
          let targetCount = 0;
          let hitCount = 0;
          if (s.vd30TargetMap) {
            Object.keys(s.vd30TargetMap).forEach(k => {
              let tgt = s.vd30TargetMap[k];
              const baseCode = k.split('_')[0];

              // Apply new formula: Target <= (Small + Large) for F01-F19, Target <= Large for F20-F30
              const fNumMatch = baseCode.match(/F0*(\d+)/);
              if (fNumMatch) {
                const fNum = parseInt(fNumMatch[1], 10);
                if (fNum >= 1 && fNum <= 19) {
                  const totalSss = (s.cmlSmall || 0) + (s.cmlLarge || 0);
                  if (tgt > totalSss) tgt = totalSss;
                } else if (fNum >= 20 && fNum <= 30) {
                  const largeSss = (s.cmlLarge || 0);
                  if (tgt > largeSss) tgt = largeSss;
                }
              }

              if (tgt > 0) {
                targetCount++;
                const act = (s.vd30ActualMap && (s.vd30ActualMap[baseCode] || s.vd30ActualMap[k])) || 0;
                if (act >= tgt) hitCount++;
              }
            });
          }
          if (s.id === 'KNE0006' || s.id === 'KNE0005') {
            console.log(`[DEBUG] ${s.id} Target Map:`, s.vd30TargetMap);
            console.log(`[DEBUG] ${s.id} Actual Map:`, s.vd30ActualMap);
          }
          s.vd30 = hitCount;
          s.vd30Target = targetCount;
        });

        const balance = Math.max(totalTarget - totalMtdSales, 0);

        const vd30Formatted = Object.keys(vd30Targets).map(k => {
          const baseCode = k.split('_')[0]; // e.g. "F01"
          return {
            name: baseCode,
            code: k,
            description: vd30DescMap[k] || '',
            target: Math.round(vd30Targets[k] || 0),
            actual: vd30Actuals[baseCode] || vd30Actuals[k] || 0,
          };
        }).sort((a, b) => a.name.localeCompare(b.name));

        const sortMap = (map: Record<string, number>) => Object.keys(map).map(k => ({ name: k, value: map[k] })).sort((a, b) => b.value - a.value);

        // Fetch Weekly Achievements from Firestore
        const monthKey = cobDate.substring(0, 7); // e.g. "2026-06"
        const globalPointsMap: Record<string, { gold: number, silver: number, bronze: number, points: number }> = {};
        let rawWeeklyAchievements: Record<string, any> = {};

        let rawDailyPoints: Record<string, any> = {};

        try {
          let achData: any = {};
          if (selectedMonth && selectedMonth !== 'current') {
            achData = snapAchievementsData || {};
          } else {
            const achDoc = await getDoc(doc(db, 'achievements', monthKey));
            if (achDoc.exists()) achData = achDoc.data();
          }

          const weeklyMedals = achData.weekly_medals || {};
          rawDailyPoints = achData.daily_points || {};
          rawWeeklyAchievements = weeklyMedals;
          // Aggregate all weeks for the month
          Object.values(weeklyMedals).forEach((weekMap: any) => {
            Object.keys(weekMap).forEach(salesmanId => {
              if (!globalPointsMap[salesmanId]) globalPointsMap[salesmanId] = { gold: 0, silver: 0, bronze: 0, points: 0 };
              globalPointsMap[salesmanId].gold += weekMap[salesmanId].gold || 0;
              globalPointsMap[salesmanId].silver += weekMap[salesmanId].silver || 0;
              globalPointsMap[salesmanId].bronze += weekMap[salesmanId].bronze || 0;
              globalPointsMap[salesmanId].points += weekMap[salesmanId].points || 0;
            });
          });
        } catch (err) {
          console.error("Error fetching achievements:", err);
        }

        let weeklyCommitments = {};
        let historicalMedals = {};
        try {
          if (selectedMonth && selectedMonth !== 'current') {
            weeklyCommitments = snapWeeklyCommitmentsData || {};
            historicalMedals = snapHistoricalMedalsData || {};
          } else {
            const [commDoc, medDoc] = await Promise.all([
              getDoc(doc(db, 'weekly_commitments', monthKey)),
              getDoc(doc(db, 'historical_medals', monthKey))
            ]);
            if (commDoc.exists()) weeklyCommitments = commDoc.data();
            if (medDoc.exists()) historicalMedals = medDoc.data();
          }
        } catch (err) {
          console.error("Error fetching gamification data:", err);
        }

        // Attach medals to salesmenData and save to localStorage for avatar rendering
        Object.keys(salesmenData).forEach(id => {
          (salesmenData as any)[id].achievements = globalPointsMap[id] || { gold: 0, silver: 0, bronze: 0, points: 0 };
        });
        localStorage.setItem('salesman_achievements', JSON.stringify(globalPointsMap));

        // Attach aggregated product details to refVd30Items
        const refVd30ItemsWithStats = refVd30Data.map((item: any) => {
          const prodCode = String(item.product_code || item.id || '');
          const stats = globalVd30ProductDetails[prodCode] || { customers: 0, volume: 0 };
          return {
            ...item,
            customers: stats.customers,
            volume: stats.volume
          };
        });

        // Build Daily & Weekly sales trend arrays
        let runningNet = 0;
        let runningVol = 0;
        const dailySalesFormatted: DailySalesPoint[] = Object.keys(dailyMap)
          .sort((a, b) => a.localeCompare(b))
          .map(d => {
            runningNet += dailyMap[d].net;
            runningVol += dailyMap[d].vol;
            const parts = d.split('-');
            const label = parts.length === 3 ? `${parts[1]}/${parts[2]}` : d;
            return {
              date: d,
              label,
              net: Math.round(dailyMap[d].net * 100) / 100,
              vol: Math.round(dailyMap[d].vol * 100) / 100,
              cumNet: Math.round(runningNet * 100) / 100,
              cumVol: Math.round(runningVol * 100) / 100
            };
          });

        const weeklySalesFormatted: WeeklySalesPoint[] = Object.keys(weeklyMap)
          .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 99) - (parseInt(b.replace(/\D/g, ''), 10) || 99))
          .map(w => ({
            week: w,
            net: Math.round(weeklyMap[w].net * 100) / 100,
            vol: Math.round(weeklyMap[w].vol * 100) / 100
          }));

        // Build Team & Supervisor breakdowns
        const teamBreakdown: TeamBreakdownItem[] = Object.keys(teamRollupMap)
          .map(tName => {
            const t = teamRollupMap[tName];
            return {
              team: tName,
              target: t.target,
              mtdSales: t.mtdSales,
              uba: t.uba,
              ubaTarget: t.ubaTarget,
              volume: t.volume,
              gsr: t.gsr,
              bsr: t.bsr,
              salesmenCount: t.salesmenIds.size,
              sttPct: t.target > 0 ? (t.mtdSales / t.target) * 100 : 0,
              ubaPct: t.ubaTarget > 0 ? (t.uba / t.ubaTarget) * 100 : 0,
              vd30Actual: Math.round(t.vd30Actual),
              vd30Target: Math.round(t.vd30Target),
              vd30Pct: t.vd30Target > 0 ? (t.vd30Actual / t.vd30Target) * 100 : 0
            };
          })
          .sort((a, b) => b.mtdSales - a.mtdSales);

        const allSalesmenSorted = Object.values(salesmenData).sort((a: any, b: any) => b.mtdSales - a.mtdSales);
        const scopedSalesmen = allSalesmenSorted.filter((s: any) => allowedSalesmen.has(s.id));

        const supRollupMap: Record<string, { target: number; mtdSales: number; uba: number; ubaTarget: number; volume: number; count: number }> = {};
        scopedSalesmen.forEach((s: any) => {
          const supName = s.supervisor && s.supervisor !== 'Unknown' ? s.supervisor : (s.team || 'Unassigned');
          if (!supRollupMap[supName]) {
            supRollupMap[supName] = { target: 0, mtdSales: 0, uba: 0, ubaTarget: 0, volume: 0, count: 0 };
          }
          supRollupMap[supName].target += s.target || 0;
          supRollupMap[supName].mtdSales += s.mtdSales || 0;
          supRollupMap[supName].uba += s.uba || 0;
          supRollupMap[supName].ubaTarget += s.ubaTarget || 0;
          supRollupMap[supName].volume += s.mtdVolume || 0;
          supRollupMap[supName].count += 1;
        });

        const supervisorBreakdown: SupervisorBreakdownItem[] = Object.keys(supRollupMap)
          .map(sup => {
            const r = supRollupMap[sup];
            return {
              supervisor: sup,
              target: r.target,
              mtdSales: r.mtdSales,
              uba: r.uba,
              ubaTarget: r.ubaTarget,
              volume: r.volume,
              salesmenCount: r.count,
              sttPct: r.target > 0 ? (r.mtdSales / r.target) * 100 : 0,
              ubaPct: r.ubaTarget > 0 ? (r.uba / r.ubaTarget) * 100 : 0
            };
          })
          .sort((a, b) => b.mtdSales - a.mtdSales);

        // Fetch Previous Month Snapshot for MoM comparison (cached in IndexedDB)
        let prevMonth: PrevMonthSummary | null = null;
        try {
          const prevKey = getPreviousMonthKey(cobDate, selectedMonth);
          const prevCacheKey = `prev_snapshot_raw_v1_${prevKey}`;
          let prevSnapRaw: any = await withTimeout(get(prevCacheKey));
          if (prevSnapRaw === null || prevSnapRaw === undefined) {
            const prevDoc = await getDoc(doc(db, 'snapshots', prevKey));
            if (prevDoc.exists()) {
              const pData = prevDoc.data();
              prevSnapRaw = {
                exists: true,
                dashboard_metrics: pData.dashboard_metrics || {},
                salesman_targets: pData.salesman_targets || {}
              };
            } else {
              prevSnapRaw = { exists: false };
            }
            await withTimeout(set(prevCacheKey, prevSnapRaw));
          }

          if (prevSnapRaw && prevSnapRaw.exists) {
            let pMtdSales = 0, pTarget = 0, pUba = 0, pUbaTarget = 0, pVol = 0, pGsr = 0, pBsr = 0, pCml = 0;
            const pMetrics = prevSnapRaw.dashboard_metrics || {};
            const pTargets = prevSnapRaw.salesman_targets || {};

            Object.keys(pMetrics).forEach(id => {
              if (!allowedSalesmen.has(id)) return;
              const pm = pMetrics[id];
              pMtdSales += (pm.mtd_net_value || 0);
              pVol += (pm.mtd_volume || 0);
              pGsr += (pm.gsr || 0);
              pBsr += (pm.bsr || 0);
              pCml += (pm.cml_count || 0);
              const pf = pm.frequency;
              pUba += pf ? ((pf.f1 || 0) + (pf.f2 || 0) + (pf.f3 || 0) + (pf.f4 || 0)) : (pm.uba || 0);
            });

            Object.keys(pTargets).forEach(id => {
              if (!allowedSalesmen.has(id)) return;
              const pt = pTargets[id];
              pTarget += parseFloat(pt.stt_target) || 0;
              pUbaTarget += parseFloat(pt['uba target']) || 0;
            });

            if (pMtdSales > 0 || pTarget > 0 || pUba > 0) {
              prevMonth = {
                monthKey: prevKey,
                mtdSales: pMtdSales,
                target: pTarget,
                uba: pUba,
                ubaTarget: pUbaTarget,
                mtdVolume: pVol,
                gsr: pGsr,
                bsr: pBsr,
                cml: pCml
              };
            }
          }
        } catch (err) {
          console.warn('Could not load previous month snapshot for MoM:', err);
        }

        const allGeoSorted = sortMap(geoMap);

        setData({
          target: totalTarget,
          mtdSales: totalMtdSales,
          mtdVolume: totalMtdVolume,
          gsr: totalGsr,
          bsr: totalBsr,
          balance,
          uba: totalUba,
          ubaTarget: totalUbaTarget,
          cml: totalCml,
          vd30: vd30Formatted,
          categories: sortMap(categoriesMap),
          channels: sortMap(channelsMap),
          geo: allGeoSorted.slice(0, 10),
          allGeo: allGeoSorted,
          salesmen: allSalesmenSorted,
          scopedSalesmen,
          excludedSalesmen,
          excludedVd30Salesmen,
          frequency: { f1: totalF1, f2: totalF2, f3: totalF3, f4: totalF4 },
          dailySales: dailySalesFormatted,
          weeklySales: weeklySalesFormatted,
          teamBreakdown,
          supervisorBreakdown,
          prevMonth,
          rawAchievements: rawWeeklyAchievements,
          rawDailyPoints,
          weeklyCommitments,
          historicalMedals,
          refVd30Items: refVd30ItemsWithStats,
          cobDate,
          weekMapping
        });
      } catch (err) {
        console.error("Error fetching dashboard data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [currentUser, role, selectedTeam, forceAllSalesmen, usersLoading, selectedMonth, salesmanId, team]);

  const forceEvaluateGamification = async (week: number) => {
    if (!data.salesmen || data.salesmen.length === 0) return;
    const monthKey = new Date().toISOString().substring(0, 7);

    // Fetch latest commitments just in time to avoid stale data issues
    let latestCommitments = data.weeklyCommitments;
    try {
      const commDoc = await getDoc(doc(db, 'weekly_commitments', monthKey));
      if (commDoc.exists()) latestCommitments = commDoc.data();
    } catch (e) {
      console.error(e);
    }

    await evaluateGamification(monthKey, week, data.salesmen, latestCommitments, usersCache, true);
    await del('dashboard_metrics_lastUpload'); // Invalidate cache to force fetch of new medals
  };

  return { loading, data, forceEvaluateGamification };
};
