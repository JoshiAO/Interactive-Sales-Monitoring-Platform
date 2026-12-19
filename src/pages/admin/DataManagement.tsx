import React, { useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2, Camera } from 'lucide-react';
import * as XLSX from 'xlsx';
import { collection, writeBatch, doc, getDocs, getDoc, setDoc, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Modal } from '../../components/ui/Modal';
import IncentiveProgramMaker from './IncentiveProgramMaker';
import { UISettingsTab } from './UISettingsTab';
import {
  normalizeTmoType,
  extractParentSku,
  parseSsrWorksheet,
  computeSsrValuation,
  isMonthOlderThan,
  type SsrUploadTag,
  type SsrCompactTuple,
  type SsrMonthlySkuTuple,
  type SsrDailyTrendTuple,
  type TmoPillarDailyTuple,
  type SimplePriceEntry,
  type TmoPillarType
} from '../../utils/tmoParsers';
import { appendQtyHistory, type QtyHistoryEntry } from '../../hooks/useAgeingData';

const TABS = ['Transactional Data', 'Inventory Related', 'Targets', 'References', 'Incentives Program', 'System Settings', 'UI Settings'];

const uploadGroups: Record<string, string[]> = {
  'Transactional Data': ['Net Invoiced', 'CML (Customer Master List)', 'Stock Status Report (SSR)'],
  'Inventory Related': ['Ageing Report', 'Warehouse B.O.', 'Van B.O.'],
  'Targets': ['STT & UBA Target', 'VD30 Target'],
  'References': [
    'Item Masterlist',
    'VD30 Items Reference',
    'Pricelist',
    'Product ADS Reference',
    'NPD & Promo Pack Items',
    'Channel Reference',
    'Team & Service Model Reference',
    'Geo Hierarchy Reference'
  ]
};


const parseExcelWithSmartHeaders = (worksheet: XLSX.WorkSheet) => {
  // Convert sheet to array of arrays to find the real header row
  const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

  let headerRowIndex = 0;
  // Look for a row that contains known keywords
  for (let i = 0; i < Math.min(20, rawData.length); i++) {
    const row = rawData[i] as any[];
    if (!row) continue;
    const rowStr = row.join(' ').toLowerCase();
    if (rowStr.includes('date') || rowStr.includes('customer code') || rowStr.includes('salesman_code') || rowStr.includes('category') || rowStr.includes('province') || rowStr.includes('product code')) {
      headerRowIndex = i;
      break;
    }
  }

  // Parse properly using the found header row
  const headers = rawData[headerRowIndex] as string[];
  const dataRows = rawData.slice(headerRowIndex + 1);

  const parsed = dataRows.map((row: any) => {
    const obj: any = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = row[i];
    });
    return obj;
  }).filter((o: any) => Object.keys(o).length > 0);

  return parsed;
};

const DATE_PICKER_CATEGORIES = ['Net Invoiced', 'Stock Status Report (SSR)', 'Ageing Report', 'Warehouse B.O.', 'Van B.O.'];

const DataManagement: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [activeCategory, setActiveCategory] = useState<string>(uploadGroups['Transactional Data'][0]);
  const [uploading, setUploading] = useState(false);
  const [clearingType, setClearingType] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ step: string; current: number; total: number } | null>(null);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [cobDate, setCobDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [ssrTag, setSsrTag] = useState<SsrUploadTag>('Daily');
  const [systemAnnouncement, setSystemAnnouncement] = useState('');
  const [systemAnnouncementLink, setSystemAnnouncementLink] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  const [weekMapping, setWeekMapping] = useState<Record<string, { start: string; end: string }>>({
    '1': { start: '', end: '' },
    '2': { start: '', end: '' },
    '3': { start: '', end: '' },
    '4': { start: '', end: '' },
    '5': { start: '', end: '' },
  });
  const [savingWeekMapping, setSavingWeekMapping] = useState(false);

  const [isSnapshotting, setIsSnapshotting] = useState(false);
  const [snapshotMonth, setSnapshotMonth] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 7);
  });
  const [showSnapshotModal, setShowSnapshotModal] = useState(false);

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshotMonth) return;

    setIsSnapshotting(true);
    setProgress({ step: 'Fetching live data for snapshot...', current: 0, total: 100 });

    try {
      const [
        metricsSnap, sttSnap, vd30TargetSnap, teamSnap, refVd30Snap, custSnap,
        achievementsSnap, commitmentsSnap, historicalMedalsSnap, npdSnap, tmoSummarySnap
      ] = await Promise.all([
        getDoc(doc(db, 'dashboard_metrics', 'all')),
        getDoc(doc(db, 'salesman_targets', 'all')),
        getDoc(doc(db, 'vd30_targets', 'all')),
        getDoc(doc(db, 'reference_team_service', 'all')),
        getDoc(doc(db, 'reference_vd30', 'all')),
        getDocs(collection(db, 'customer_data')),
        getDoc(doc(db, 'achievements', snapshotMonth)),
        getDoc(doc(db, 'weekly_commitments', snapshotMonth)),
        getDoc(doc(db, 'historical_medals', snapshotMonth)),
        getDocs(collection(db, 'npd_promopack_metrics')),
        getDoc(doc(db, 'tmo_summary', 'current'))
      ]);

      setProgress({ step: 'Compressing snapshot...', current: 50, total: 100 });

      const metricsDocData = {
        timestamp: Date.now(),
        dashboard_metrics: metricsSnap.exists() ? metricsSnap.data() : {},
        salesman_targets: sttSnap.exists() ? sttSnap.data() : {},
        vd30_targets: vd30TargetSnap.exists() ? vd30TargetSnap.data() : {},
        reference_team_service: teamSnap.exists() ? teamSnap.data() : {},
        reference_vd30: refVd30Snap.exists() ? refVd30Snap.data() : {},
        achievements: achievementsSnap.exists() ? achievementsSnap.data() : {},
        weekly_commitments: commitmentsSnap.exists() ? commitmentsSnap.data() : {},
        historical_medals: historicalMedalsSnap.exists() ? historicalMedalsSnap.data() : {},
        tmo_summary: tmoSummarySnap.exists() ? tmoSummarySnap.data() : {}
      };

      const customersDocData: Record<string, string> = {};
      custSnap.forEach(d => {
        const data = d.data();
        if (data.customers) {
          customersDocData[d.id] = data.customers;
        }
      });

      setProgress({ step: 'Writing snapshot buckets...', current: 80, total: 100 });

      const batch = writeBatch(db);
      batch.set(doc(db, 'snapshots', snapshotMonth), metricsDocData);
      await batch.commit();

      // Chunk write customer subcollection in small batches (15 salesmen per batch ~1.5-2MB) to prevent exceeding Firebase 10MB payload size limit
      const cKeys = Object.keys(customersDocData);
      const cBatchSize = 15;
      for (let i = 0; i < cKeys.length; i += cBatchSize) {
        setProgress({ step: `Writing snapshot customers (${Math.min(i + cBatchSize, cKeys.length)} / ${cKeys.length})...`, current: 80 + Math.floor((i / cKeys.length) * 15), total: 100 });
        const cBatch = writeBatch(db);
        cKeys.slice(i, i + cBatchSize).forEach(salesmanId => {
          const safeId = String(salesmanId).replace(/[^a-zA-Z0-9_]/g, '');
          cBatch.set(doc(db, 'snapshots', snapshotMonth, 'customers', safeId), { customers: customersDocData[salesmanId] });
        });
        await cBatch.commit();
      }

      // Chunk write npd subcollection
      const npdDocs: any[] = [];
      npdSnap.forEach(d => {
        npdDocs.push({ id: d.id, data: d.data() });
      });
      const npdBatchSize = 25;
      for (let i = 0; i < npdDocs.length; i += npdBatchSize) {
        const nBatch = writeBatch(db);
        npdDocs.slice(i, i + npdBatchSize).forEach(dItem => {
          nBatch.set(doc(db, 'snapshots', snapshotMonth, 'npd_promopack_metrics', dItem.id), dItem.data);
        });
        await nBatch.commit();
      }

      setShowSnapshotModal(false);
      setSuccess(true);
      setActiveCategory(`Snapshot: ${snapshotMonth}`);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to create snapshot');
    } finally {
      setIsSnapshotting(false);
      setProgress(null);
    }
  };

  React.useEffect(() => {
    const fetchSettings = async () => {
      const docSnap = await getDoc(doc(db, 'settings', 'global'));
      if (docSnap.exists()) {
        const d = docSnap.data();
        setSystemAnnouncement(d.systemAnnouncement || '');
        setSystemAnnouncementLink(d.systemAnnouncementLink || '');
        if (d.weekMapping) setWeekMapping(d.weekMapping);
      }
    };
    fetchSettings();
  }, []);

  const handleSaveAnnouncement = async () => {
    setSavingAnnouncement(true);
    try {
      await setDoc(doc(db, 'settings', 'global'), { systemAnnouncement, systemAnnouncementLink }, { merge: true });
      alert("System announcement updated successfully!");
    } catch (e: any) {
      console.error(e);
      alert("Failed to update announcement: " + e.message);
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleSaveWeekMapping = async () => {
    // Validation
    for (let i = 2; i <= 5; i++) {
      const prevEndStr = weekMapping[String(i - 1)]?.end;
      const currStartStr = weekMapping[String(i)]?.start;
      const currEndStr = weekMapping[String(i)]?.end;

      const prevEnd = prevEndStr ? parseInt(prevEndStr) : 0;
      const currStart = currStartStr ? parseInt(currStartStr) : 0;
      const currEnd = currEndStr ? parseInt(currEndStr) : 0;

      // if a week has values, validate it
      if (currStart || currEnd) {
        if (!currStart || !currEnd) {
          alert(`Week ${i} must have both Start and End dates if partially filled.`);
          return;
        }
        if (currStart > currEnd) {
          alert(`Week ${i} Start Date cannot be after End Date.`);
          return;
        }
        if (prevEnd && currStart <= prevEnd) {
          alert(`Week ${i} Start Date (${currStart}) must be after Week ${i - 1} End Date (${prevEnd}).`);
          return;
        }
      }
    }

    setSavingWeekMapping(true);
    try {
      await setDoc(doc(db, 'settings', 'global'), { weekMapping }, { merge: true });
      alert("Week Mapping updated successfully!");
    } catch (e: any) {
      console.error(e);
      alert("Failed to update Week Mapping: " + e.message);
    } finally {
      setSavingWeekMapping(false);
    }
  };

  const processAndUpload = async (file: File, category: string) => {
    return new Promise<void>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];

          setProgress({ step: 'Parsing Excel file...', current: 0, total: 100 });

          // === STOCK STATUS REPORT (SSR) UPLOAD (Custom 2-row merged header parser) ===
          if (category === 'Stock Status Report (SSR)') {
            const ssrRows = parseSsrWorksheet(worksheet);
            if (ssrRows.length === 0) {
              throw new Error('No valid SSR rows detected. Check that Branch Name and Product Code columns are present.');
            }

            setProgress({ step: 'Loading masterlist, TMO tags & pricelist...', current: 25, total: 100 });
            const [masterSnap, tmoSnap, priceSnap] = await Promise.all([
              getDoc(doc(db, 'reference_masterlist', 'all')),
              getDocs(collection(db, 'npd_promopack_items')),
              getDocs(collection(db, 'reference_pricelist'))
            ]);

            const masterCodes = new Set<string>();
            if (masterSnap.exists() && masterSnap.data().data) {
              try {
                const parsedM = JSON.parse(masterSnap.data().data);
                Object.keys(parsedM).forEach(k => masterCodes.add(String(k).trim()));
              } catch { /* ignore */ }
            }

            const tmoMeta: Record<string, { type: TmoPillarType; parent_sku: string }> = {};
            tmoSnap.forEach(d => {
              const r = d.data();
              const pCode = String(r.product_code || r['Product Code'] || d.id).trim();
              if (pCode) {
                tmoMeta[pCode] = {
                  type: normalizeTmoType(r.type || r['Type']),
                  parent_sku: extractParentSku(r)
                };
              }
            });

            const priceMap: Record<string, SimplePriceEntry> = {};
            priceSnap.forEach(d => {
              const pData = d.data();
              if (pData.rows) {
                try {
                  const chunk = JSON.parse(pData.rows);
                  chunk.forEach((r: any) => {
                    const code = String(r.product_code || r['Product Code'] || '').trim();
                    if (code) {
                      priceMap[code] = {
                        case_price: parseFloat(r.Case ?? r.case_price ?? 0) || 0,
                        subcase_price: parseFloat(r.Subcase ?? r.subcase_price ?? 0) || 0,
                        piece_price: parseFloat(r.Piece ?? r.piece_price ?? 0) || 0
                      };
                    }
                  });
                } catch { /* ignore */ }
              }
            });

            setProgress({ step: 'Compressing SSR inventory...', current: 55, total: 100 });
            const compactTuples: SsrCompactTuple[] = [];
            const monthlySkuMap: Record<string, SsrMonthlySkuTuple> = {};

            // Daily trend accumulators:
            // [totalCs, totalVal, kneCs, kneVal, keaCs, keaVal, promoCs, promoVal, npdCs, npdVal, tdCs, tdVal, priceOffCs, priceOffVal]
            let totalCs = 0, totalVal = 0;
            let kneCs = 0, kneVal = 0;
            let keaCs = 0, keaVal = 0;
            let promoCs = 0, promoVal = 0;
            let npdCs = 0, npdVal = 0;
            let tdCs = 0, tdVal = 0;
            let poCs = 0, poVal = 0;
            const branchPillarSsr: Record<string, TmoPillarDailyTuple> = {};

            const inStockTmoKeys = new Set<string>();

            ssrRows.forEach(row => {
              const meta = tmoMeta[row.product_code];
              const effectiveParentSku = meta?.type === 'TRADEDEALS' ? meta.parent_sku : undefined;
              const valuation = computeSsrValuation(row, priceMap, effectiveParentSku);
              const needsDescFallback = !masterCodes.has(row.product_code) && !meta;

              const tuple: SsrCompactTuple = needsDescFallback && row.product_description
                ? [
                    row.branch, row.product_code,
                    row.on_hand_cs, row.on_hand_scs, row.on_hand_pc,
                    row.alloc_cs, row.alloc_scs, row.alloc_pc,
                    Math.round(row.total_inv_amount * 100) / 100,
                    row.product_description
                  ]
                : [
                    row.branch, row.product_code,
                    row.on_hand_cs, row.on_hand_scs, row.on_hand_pc,
                    row.alloc_cs, row.alloc_scs, row.alloc_pc,
                    Math.round(row.total_inv_amount * 100) / 100
                  ];
              compactTuples.push(tuple);

              const skuKey = `${row.branch}:${row.product_code}`;
              monthlySkuMap[skuKey] = [
                row.on_hand_cs,
                row.on_hand_pc,
                row.alloc_cs,
                row.alloc_pc,
                Math.round(valuation.totalValue * 100) / 100
              ];

              const rowTotalCs = row.on_hand_cs + row.alloc_cs;
              totalCs += rowTotalCs;
              totalVal += valuation.totalValue;

              if (row.branch === 'KNE') {
                kneCs += rowTotalCs;
                kneVal += valuation.totalValue;
              } else if (row.branch === 'KEA') {
                keaCs += rowTotalCs;
                keaVal += valuation.totalValue;
              }

              if (meta) {
                if (!branchPillarSsr[row.branch]) branchPillarSsr[row.branch] = [0, 0, 0, 0, 0, 0, 0, 0];
                const bp = branchPillarSsr[row.branch];
                if (meta.type === 'PROMOPACK') { promoCs += rowTotalCs; promoVal += valuation.totalValue; bp[0] += rowTotalCs; bp[1] += valuation.totalValue; }
                else if (meta.type === 'NPD') { npdCs += rowTotalCs; npdVal += valuation.totalValue; bp[2] += rowTotalCs; bp[3] += valuation.totalValue; }
                else if (meta.type === 'TRADEDEALS') { tdCs += rowTotalCs; tdVal += valuation.totalValue; bp[4] += rowTotalCs; bp[5] += valuation.totalValue; }
                else if (meta.type === 'PRICEOFF') { poCs += rowTotalCs; poVal += valuation.totalValue; bp[6] += rowTotalCs; bp[7] += valuation.totalValue; }

                if (row.on_hand_cs > 0 || row.on_hand_scs > 0 || row.on_hand_pc > 0) {
                  inStockTmoKeys.add(skuKey);
                }
              }
            });

            // 1. Overwrite live single-doc ssr_current/all (~35 KB)
            setProgress({ step: 'Saving live SSR & monthly summary...', current: 75, total: 100 });
            await setDoc(doc(db, 'ssr_current', 'all'), {
              date: cobDate,
              tag: ssrTag,
              row_count: compactTuples.length,
              rows: JSON.stringify(compactTuples),
              updated_at: Date.now()
            });

            // 2. Update consolidated ssr_monthly/{YYYY-MM} doc (~40 KB)
            const monthKey = cobDate.substring(0, 7);
            const monthlyRef = doc(db, 'ssr_monthly', monthKey);
            const existingMonthlySnap = await getDoc(monthlyRef);
            const existingMonthly = existingMonthlySnap.exists() ? existingMonthlySnap.data() : {};

            const dailyMap: Record<string, SsrDailyTrendTuple> = { ...(existingMonthly.daily || {}) };
            dailyMap[cobDate] = [
              Math.round(totalCs * 100) / 100, Math.round(totalVal * 100) / 100,
              Math.round(kneCs * 100) / 100, Math.round(kneVal * 100) / 100,
              Math.round(keaCs * 100) / 100, Math.round(keaVal * 100) / 100,
              Math.round(promoCs * 100) / 100, Math.round(promoVal * 100) / 100,
              Math.round(npdCs * 100) / 100, Math.round(npdVal * 100) / 100,
              Math.round(tdCs * 100) / 100, Math.round(tdVal * 100) / 100,
              Math.round(poCs * 100) / 100, Math.round(poVal * 100) / 100
            ];

            const dailyByBranchMap: Record<string, Record<string, TmoPillarDailyTuple>> = { ...(existingMonthly.daily_by_branch || {}) };
            Object.entries(branchPillarSsr).forEach(([br, tuple]) => {
              dailyByBranchMap[br] = {
                ...(dailyByBranchMap[br] || {}),
                [cobDate]: tuple.map(v => Math.round(v * 100) / 100) as TmoPillarDailyTuple
              };
            });

            // Update TMO stock availability counters (only increment once per unique upload date)
            const availDays: string[] = Array.isArray(existingMonthly.avail_days) ? [...existingMonthly.avail_days] : [];
            let availHits: Record<string, number> = {};
            if (existingMonthly.avail_hits) {
              try { availHits = JSON.parse(existingMonthly.avail_hits); } catch { availHits = {}; }
            }
            if (!availDays.includes(cobDate)) {
              availDays.push(cobDate);
              availDays.sort();
              inStockTmoKeys.forEach(k => {
                availHits[k] = (availHits[k] || 0) + 1;
              });
            }

            const monthlyPayload: Record<string, any> = {
              month: monthKey,
              daily: dailyMap,
              daily_by_branch: dailyByBranchMap,
              avail_days: availDays,
              avail_hits: JSON.stringify(availHits),
              pruned: false,
              updated_at: Date.now()
            };

            if (ssrTag === 'BOM') {
              monthlyPayload.bom_date = cobDate;
              monthlyPayload.bom = JSON.stringify(monthlySkuMap);
            } else if (ssrTag === 'EOM') {
              monthlyPayload.eom_date = cobDate;
              monthlyPayload.eom = JSON.stringify(monthlySkuMap);
            }

            await setDoc(monthlyRef, monthlyPayload, { merge: true });

            // 3. Auto-prune per-SKU BOM/EOM/availability maps older than 3 months (keep ~3.5 KB daily curve only)
            setProgress({ step: 'Enforcing 3-month storage retention...', current: 90, total: 100 });
            try {
              const allMonthlySnap = await getDocs(collection(db, 'ssr_monthly'));
              const pruneBatch = writeBatch(db);
              let pruneCount = 0;
              allMonthlySnap.forEach(d => {
                const mData = d.data();
                if (!mData.pruned && isMonthOlderThan(d.id, monthKey, 3)) {
                  pruneBatch.set(d.ref, {
                    bom: '',
                    eom: '',
                    avail_hits: '',
                    pruned: true
                  }, { merge: true });
                  pruneCount++;
                }
              });
              if (pruneCount > 0) await pruneBatch.commit();
            } catch (pruneErr) {
              console.error('SSR retention prune warning:', pruneErr);
            }

            await setDoc(doc(db, 'settings', 'global'), {
              lastSsrUpload: Date.now(),
              ssrDate: cobDate,
              ssrLastTag: ssrTag
            }, { merge: true });

            setProgress({ step: 'Completed!', current: 100, total: 100 });
            resolve();
            return;
          }

          const json = parseExcelWithSmartHeaders(worksheet);

          if (json.length === 0) {
            throw new Error("Excel file is empty or headers could not be detected.");
          }

          // === BROWSER-SIDE AGGREGATION LOGIC (For Net Invoiced & CML) ===
          if (category === 'Net Invoiced') {
            setProgress({ step: 'Aggregating Metrics...', current: 0, total: 100 });

            // 1. Fetch reference_vd30 to map products to VD30 buckets
            const vd30Snap = await getDoc(doc(db, 'reference_vd30', 'all'));
            const vd30Map: Record<string, string> = {};
            const metrics: Record<string, any> = {};

            const vd30Buckets = new Set<string>();
            const vd30Data = vd30Snap.exists() ? vd30Snap.data() : {};
            Object.values(vd30Data).forEach((r: any) => {
              const pCode = r.product_code || r['Product Code'] || r['Item Code'] || r.item_code;
              const vCode = r.vd30_code || r['VD30 Bucket'] || r['VD30 Code'];
              if (pCode && vCode) {
                vd30Map[String(pCode)] = vCode;
                vd30Buckets.add(vCode);
              }
            });

            // Fetch Channel References to map Channel_Classification to base Channel
            setProgress({ step: 'Fetching channel mappings...', current: 0, total: 100 });
            const channelSnap = await getDoc(doc(db, 'reference_channels', 'all'));
            const channelMap: Record<string, string> = {};
            if (channelSnap.exists()) {
              const chanData = channelSnap.data();
              Object.values(chanData).forEach((r: any) => {
                const baseChannel = r['Channel'] || r.channel || r.Channel;
                const classification = r['Channel_Classification'] || r['Channel Classification'] || r.Channel_Classification;
                if (baseChannel && classification) {
                  channelMap[String(classification).trim().toLowerCase()] = String(baseChannel).trim();
                }
              });
            }

            // Fetch Active Incentive Programs
            setProgress({ step: 'Fetching active incentive programs...', current: 0, total: 100 });
            const incProgramsQuery = query(collection(db, 'incentives_programs'), where('status', 'in', ['active', 'draft']));
            const incProgramsSnap = await getDocs(incProgramsQuery);
            const activeIncentives: any[] = [];
            incProgramsSnap.forEach(doc => {
              activeIncentives.push({ id: doc.id, ...doc.data() });
            });

            setProgress({ step: 'Fetching New Customer assignments...', current: 0, total: 100 });
            const allCustSnapForIncentives = await getDocs(collection(db, 'customer_data'));
            const newCustomersSet = new Set<string>();
            allCustSnapForIncentives.forEach(d => {
               const data = d.data();
               if(data.customers) {
                   const parsed = JSON.parse(data.customers);
                   parsed.forEach((c: any) => {
                       const isNew = String(c['NEW CUSTOMER'] || '').trim().toUpperCase() === 'YES';
                       if(isNew) {
                           newCustomersSet.add(String(c['CUSTOMER CODE']).replace(/[^a-zA-Z0-9_]/g, ''));
                       }
                   });
               }
            });

            // 2. Aggregate Data
            const customerMetrics: Record<string, any> = {};

            const normalizeCode = (c: any) => String(c || '').trim().toLowerCase().replace(/^0+/, '');

            json.forEach((row: any) => {
              const salesmanCode = row['Employee Code'] || row['Employee_Code'] || row['Salesman Code'] || row['Sales Rep ID'] || row['Salesman ID'] || row['EMPLOYEE CODE'] || row['Salesman_Code'];
              if (!salesmanCode) return;

              if (!metrics[salesmanCode]) {
                metrics[salesmanCode] = {
                  salesman_code: salesmanCode,
                  salesman_name: row['Employee Name'] || row['Employee_Name'] || row['Salesman Name'] || '',
                  mtd_net_value: 0,
                  mtd_volume: 0,
                  gsr: 0,
                  bsr: 0,
                  uba_customers: new Set<string>(),
                  vd30_placements: {},
                  vd30_product_details: {} as Record<string, { customers: Set<string>; volume: number }>,
                  categories: {},
                  channels: {},
                  brgy: {},
                  town: {},
                  customer_weekly_net: {},
                  drop_keys: new Set<string>(),
                  daily_sales: {} as Record<string, { net: number; vol: number }>,
                  weekly_sales: {} as Record<string, { net: number; vol: number }>
                };
              }

              const m = metrics[salesmanCode];
              if (!m.incentives) m.incentives = {};

              const netValue = parseFloat(row['Net Value'] || row['Net_Value'] || row['NET VALUE'] || 0) || 0;
              const volume = parseFloat(row['Volume'] || row['VOLUME'] || 0) || 0;
              const gsr = parseFloat(row['Good Stock Returns'] || row['GSR'] || 0) || 0;
              const bsr = parseFloat(row['Bad Stock Returns'] || row['BSR'] || 0) || 0;
              const custNum = row['Sold To Customer number'] || row['Sold-to Customer Number'] || row['Customer Code'] || row['Customer_Code'] || row['Sold To Customer Number'] || row['CUSTOMER CODE'];
              const prodCode = row['Product Code'] || row['Item Code'] || row['Product_Code'] || row['item_code'] || row['Material'] || row['Material Number'] || row['ITEM CODE'];
              const category = row['Category'] || row['Product Category'] || row['Item Category'] || row['CATEGORY'] || 'Uncategorized';
              
              // Read the raw classification from the Net Invoiced row
              const classificationRaw = String(row['Channel_Classification'] || row['Channel Classification'] || row['Channel'] || 'Uncategorized').trim();
              
              // Use the dynamic mapping from reference_channels to determine the base Channel, or fallback to the classification itself
              const channel = channelMap[classificationRaw.toLowerCase()] || classificationRaw;

              const brgy = row['Brgy'] || row['Barangay'] || 'Unknown';
              const town = row['Town'] || row['City'] || 'Unknown';
              const week = row['Week'];

              let formattedDate = '';
              const rowDateRaw = row['Date'] || row['Invoice Date'] || row['Posting Date'];
              if (rowDateRaw) {
                 if (typeof rowDateRaw === 'number') {
                    const dt = new Date(Math.round((rowDateRaw - 25569) * 86400 * 1000));
                    formattedDate = dt.toISOString().split('T')[0];
                 } else {
                    const strDate = String(rowDateRaw);
                    const match = strDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
                    if (match) {
                       const m = match[1].padStart(2, '0');
                       const d = match[2].padStart(2, '0');
                       const y = match[3];
                       formattedDate = `${y}-${m}-${d}`;
                    } else {
                       const dt = new Date(strDate);
                       if (!isNaN(dt.getTime())) {
                         formattedDate = dt.toISOString().split('T')[0];
                       }
                    }
                 }
              }

              m.mtd_net_value += netValue;
              m.mtd_volume += volume;
              m.gsr += gsr;
              m.bsr += bsr;

              // Track unique productive drops (unique Invoice No. or Customer + Date when Net Value > 0)
              if (netValue > 0) {
                const invNoRaw = row['Invoice No'] || row['Invoice Number'] || row['Invoice_No'] || row['Invoice #'] || row['Document No'] || row['Billing Document'] || row['SI No'] || row['DR No'];
                if (invNoRaw !== undefined && invNoRaw !== null && String(invNoRaw).trim() !== '') {
                  m.drop_keys.add(`inv:${String(invNoRaw).trim()}`);
                } else if (custNum && formattedDate) {
                  m.drop_keys.add(`cd:${String(custNum).replace(/[^a-zA-Z0-9_]/g, '')}_${formattedDate}`);
                } else if (custNum && week !== undefined && week !== null) {
                  m.drop_keys.add(`cw:${String(custNum).replace(/[^a-zA-Z0-9_]/g, '')}_${String(week).trim()}`);
                }
              }

              // Track compact daily & weekly sales curves for BI trend charts
              if (formattedDate) {
                if (!m.daily_sales[formattedDate]) {
                  m.daily_sales[formattedDate] = { net: 0, vol: 0 };
                }
                m.daily_sales[formattedDate].net += netValue;
                m.daily_sales[formattedDate].vol += volume;
              }
              {
                let wkKey = '';
                if (week !== undefined && week !== null && String(week).trim() !== '') {
                  const wkNumMatch = String(week).match(/(\d+)/);
                  wkKey = wkNumMatch ? `W${wkNumMatch[1]}` : String(week).trim().toUpperCase();
                } else if (formattedDate) {
                  const dayPart = parseInt(formattedDate.split('-')[2] || '1', 10);
                  wkKey = `W${Math.min(Math.ceil(dayPart / 7), 5)}`;
                }
                if (wkKey) {
                  if (!m.weekly_sales[wkKey]) {
                    m.weekly_sales[wkKey] = { net: 0, vol: 0 };
                  }
                  m.weekly_sales[wkKey].net += netValue;
                  m.weekly_sales[wkKey].vol += volume;
                }
              }

              if (custNum) {
                const cNumStr = String(custNum).replace(/[^a-zA-Z0-9_]/g, '');
                m.uba_customers.add(cNumStr); // Track all customers seen for this salesman

                if (!customerMetrics[cNumStr]) {
                  customerMetrics[cNumStr] = {
                    volume: 0,
                    netValue: 0,
                    gsr: 0,
                    bsr: 0,
                    isBuying: false,
                    bsr_products: {},
                    bsr_categories: {},
                    product_sales: {},
                    vd30_bought: new Set<string>(),
                    salesmanCode: salesmanCode,
                    custName: row['Sold-to Customer Name'] || row['Sold To Customer Name'] || row['Customer Name'] || custNum,
                    brgy: brgy,
                    city: town,
                    channel: channel
                  };
                }
                customerMetrics[cNumStr].volume += volume;
                customerMetrics[cNumStr].netValue += netValue;
                customerMetrics[cNumStr].gsr += gsr;
                customerMetrics[cNumStr].bsr += bsr;

                if (prodCode) {
                  const pCode = String(prodCode);
                  if (!customerMetrics[cNumStr].product_sales) customerMetrics[cNumStr].product_sales = {};
                  if (!customerMetrics[cNumStr].product_sales[pCode]) {
                    customerMetrics[cNumStr].product_sales[pCode] = { volume: 0, netValue: 0 };
                  }
                  customerMetrics[cNumStr].product_sales[pCode].volume += volume;
                  customerMetrics[cNumStr].product_sales[pCode].netValue += netValue;
                }

                if (bsr > 0 && prodCode) {
                  const pCode = String(prodCode);
                  customerMetrics[cNumStr].bsr_products[pCode] = (customerMetrics[cNumStr].bsr_products[pCode] || 0) + bsr;
                  customerMetrics[cNumStr].bsr_categories[category] = (customerMetrics[cNumStr].bsr_categories[category] || 0) + bsr;
                }
              }

              m.categories[category] = (m.categories[category] || 0) + netValue;
              m.channels[channel] = (m.channels[channel] || 0) + netValue;
              m.brgy[brgy] = (m.brgy[brgy] || 0) + netValue;
              m.town[town] = (m.town[town] || 0) + netValue;

              // --- EVALUATE INCENTIVE PROGRAMS ---
              activeIncentives.forEach(prog => {
                if (!m.incentives[prog.id]) m.incentives[prog.id] = {};
                
                Object.values(prog.trackingGroups || {}).forEach((group: any) => {
                  if (!m.incentives[prog.id][group.id]) {
                    m.incentives[prog.id][group.id] = { stt: 0, uba_customers: new Set<string>(), subGroups: {} };
                  }
                  
                  const gState = m.incentives[prog.id][group.id];
                  
                  // Check Channel logic (case-insensitive & supports 'All')
                  if (group.channels && group.channels.length > 0) {
                     const isAll = group.channels.some((c: string) => c.toLowerCase() === 'all' || c.toLowerCase().includes('all channels'));
                     if (!isAll && !group.channels.some((c: string) => c.toLowerCase() === channel.toLowerCase())) {
                        return;
                     }
                  }

                  let isMatch = false;
                  
                  // Check Items logic
                  if (group.hasSubGroups && group.subGroups) {
                     if (!gState.subGroups) gState.subGroups = {};
                     Object.values(group.subGroups).forEach((sub: any) => {
                        if (!gState.subGroups[sub.id]) {
                           gState.subGroups[sub.id] = { stt: 0, uba_customers: new Set<string>() };
                        }
                        const subState = gState.subGroups[sub.id];
                        if (sub.items && prodCode && sub.items.some((item: any) => normalizeCode(item) === normalizeCode(prodCode))) {
                           isMatch = true;
                           subState.stt += netValue;
                           if (custNum && netValue >= (group.minDropSize || 0)) {
                              subState.uba_customers.add(String(custNum).replace(/[^a-zA-Z0-9_]/g, ''));
                           }
                        }
                     });
                  } else if (group.definitionType === 'new_customer') {
                     if (custNum && newCustomersSet.has(String(custNum).replace(/[^a-zA-Z0-9_]/g, ''))) isMatch = true;
                  } else if (group.definitionType === 'category') {
                     if (group.items && group.items.some((item: any) => String(item || '').trim().toLowerCase() === String(category || '').trim().toLowerCase())) isMatch = true;
                  } else if (group.definitionType === 'products') {
                     if (group.items && prodCode && group.items.some((item: any) => normalizeCode(item) === normalizeCode(prodCode))) isMatch = true;
                  }
                  
                  if (isMatch) {
                    gState.stt += netValue;
                    const minDrop = group.minDropSize || 0;
                    if (custNum && netValue >= minDrop) {
                      gState.uba_customers.add(String(custNum).replace(/[^a-zA-Z0-9_]/g, ''));
                    }
                    
                    if (group.enableDailyBreakdown && formattedDate) {
                       if (!gState.daily) gState.daily = {};
                       if (!gState.daily[formattedDate]) gState.daily[formattedDate] = { stt: 0, uba_customers: new Set<string>() };
                       
                       gState.daily[formattedDate].stt += netValue;
                       if (custNum && netValue >= minDrop) {
                         gState.daily[formattedDate].uba_customers.add(String(custNum).replace(/[^a-zA-Z0-9_]/g, ''));
                       }
                    }
                  }
                });
              });

              if (custNum && week) {
                const cNumStr = String(custNum).replace(/[^a-zA-Z0-9_]/g, '');
                if (!m.customer_weekly_net[cNumStr]) {
                  m.customer_weekly_net[cNumStr] = {};
                }
                m.customer_weekly_net[cNumStr][week] = (m.customer_weekly_net[cNumStr][week] || 0) + netValue;
              }
            });

            // 3. Save Aggregated Metrics to Firestore
            setProgress({ step: 'Updating Customer Performances...', current: 50, total: 100 });

            const allCustSnap = await getDocs(collection(db, 'customer_data'));

            // Build CML Classification map for accurate VD30 SSS eligibility
            const cmlClassificationMap: Record<string, { isSariSari: boolean; isLarge: boolean }> = {};
            allCustSnap.forEach(d => {
              const data = d.data();
              if (!data.customers) return;
              const parsedCustomers = JSON.parse(data.customers);
              parsedCustomers.forEach((c: any) => {
                const safeId = String(c['CUSTOMER CODE']).replace(/[^a-zA-Z0-9_]/g, '');
                const classDesc = String(c['PARTY CLASSIFICATION DESCRIPTION'] || c['CHANNEL'] || c['Channel'] || '').toLowerCase();
                const isSariSari = classDesc.includes('sari') || classDesc.includes('sss');
                const isLarge = classDesc.includes('large');
                cmlClassificationMap[safeId] = { isSariSari, isLarge };
              });
            });

            // --- POST-AGGREGATION PASS FOR VD30 PLACEMENTS & BOUGHT STATUS (Strict SSS + Net Value >= 1) ---
            Object.keys(customerMetrics).forEach(cNumStr => {
              const cMet = customerMetrics[cNumStr];
              const sCode = cMet.salesmanCode;
              const m = metrics[sCode];

              cMet.vd30_bought = new Set<string>();

              // Determine SSS eligibility from CML Master Data or fallback to Net Invoiced channel
              const cmlInfo = cmlClassificationMap[cNumStr];
              let isSariSari = false;
              let isLarge = false;

              if (cmlInfo) {
                isSariSari = cmlInfo.isSariSari;
                isLarge = cmlInfo.isLarge;
              } else {
                const channelLower = String(cMet.channel || '').toLowerCase();
                isSariSari = channelLower.includes('sari') || channelLower.includes('sss');
                isLarge = channelLower.includes('large');
              }

              // VD30 metrics apply ONLY to Sari-Sari Stores (SSS)!
              if (!isSariSari) return;

              if (cMet.product_sales && m) {
                Object.keys(cMet.product_sales).forEach(pCode => {
                  const pSale = cMet.product_sales[pCode];
                  // Strict formula: Buying requires aggregated Net Value >= 1 OR Volume >= 1
                  if (pSale && (pSale.netValue >= 1 || pSale.volume >= 1)) {
                    const vd30Bucket = vd30Map[pCode];
                    if (vd30Bucket) {
                      const baseCodeMatch = vd30Bucket.match(/F(\d+)/i);
                      const bucketNumber = baseCodeMatch ? parseInt(baseCodeMatch[1], 10) : 0;
                      let eligibleForVd30 = false;

                      // F01-F19: Eligible for all SSS (Large + Small)
                      // F20-F30: Eligible for Large SSS only
                      if (bucketNumber >= 1 && bucketNumber <= 19) {
                        eligibleForVd30 = true;
                      } else if (bucketNumber >= 20 && bucketNumber <= 30) {
                        if (isLarge) eligibleForVd30 = true;
                      }

                      if (eligibleForVd30) {
                        cMet.vd30_bought.add(vd30Bucket);
                        const baseCode = vd30Bucket.split('_')[0];
                        cMet.vd30_bought.add(baseCode);

                        if (!m.vd30_placements[vd30Bucket]) {
                          m.vd30_placements[vd30Bucket] = new Set<string>();
                        }
                        m.vd30_placements[vd30Bucket].add(cNumStr);

                        if (!m.vd30_product_details[pCode]) {
                          m.vd30_product_details[pCode] = { customers: new Set<string>(), volume: 0 };
                        }
                        m.vd30_product_details[pCode].customers.add(cNumStr);
                        m.vd30_product_details[pCode].volume += pSale.volume;
                      }
                    }
                  }
                });
              }
            });

            // Removed single chunkBatch init

            const foundInCml = new Set<string>();
            const salesmenCustomers: Record<string, any[]> = {};

            allCustSnap.forEach(d => {
              const data = d.data();
              if (!data.customers) return;

              const parsedCustomers = JSON.parse(data.customers);

              parsedCustomers.forEach((c: any) => {
                const safeId = String(c['CUSTOMER CODE']).replace(/[^a-zA-Z0-9_]/g, '');
                const metrics = customerMetrics[safeId];

                if (metrics) {
                  foundInCml.add(safeId);
                  c.volume = metrics.volume;
                  c.netValue = metrics.netValue;
                  c.gsr = metrics.gsr;
                  c.bsr = metrics.bsr;
                  c.isBuying = metrics.netValue >= 1;
                  c.vd30_bought = Array.from(metrics.vd30_bought || []);
                  if (metrics.product_sales && Object.keys(metrics.product_sales).length > 0) c.product_sales = metrics.product_sales;
                  if (Object.keys(metrics.bsr_products).length > 0) c.bsr_products = metrics.bsr_products;
                  if (Object.keys(metrics.bsr_categories).length > 0) c.bsr_categories = metrics.bsr_categories;
                } else {
                  c.volume = 0;
                  c.netValue = 0;
                  c.gsr = 0;
                  c.bsr = 0;
                  c.isBuying = false;
                  c.vd30_bought = [];
                  delete c.product_sales;
                  delete c.bsr_products;
                  delete c.bsr_categories;
                }
              });

              salesmenCustomers[d.id] = parsedCustomers;
            });

            // Append missing customers found in Net Invoiced but not in CML
            Object.keys(customerMetrics).forEach(cNumStr => {
              if (!foundInCml.has(cNumStr)) {
                const m = customerMetrics[cNumStr];
                const sCode = String(m.salesmanCode).replace(/[^a-zA-Z0-9_]/g, '');
                if (!salesmenCustomers[sCode]) {
                  salesmenCustomers[sCode] = [];
                }
                salesmenCustomers[sCode].push({
                  'CUSTOMER CODE': cNumStr,
                  'STORE NAME': m.custName,
                  'BARANGAY': m.brgy,
                  'CITY': m.city,
                  'SALES REP ID': m.salesmanCode,
                  'STATUS': 'Active',
                  'NEW CUSTOMER': 'NO',
                  'NOT IN CML': 'YES',
                  volume: m.volume,
                  netValue: m.netValue,
                  gsr: m.gsr,
                  bsr: m.bsr,
                  isBuying: m.netValue >= 1,
                  vd30_bought: Array.from(m.vd30_bought || []),
                  bsr_products: m.bsr_products,
                  bsr_categories: m.bsr_categories,
                  'COVERAGE DAY': 'WKLY',
                  'WKLY COVERAGE': 'WKLY'
                });
              }
            });

            const customerSalesmanCodes = Object.keys(salesmenCustomers);
            for (let i = 0; i < customerSalesmanCodes.length; i += 5) {
              const custBatch = writeBatch(db);
              const chunk = customerSalesmanCodes.slice(i, i + 5);
              chunk.forEach(sCode => {
                const docRef = doc(collection(db, 'customer_data'), sCode);
                custBatch.set(docRef, { customers: JSON.stringify(salesmenCustomers[sCode]) }, { merge: true });
              });
              await custBatch.commit();
            }

            setProgress({ step: 'Saving Aggregated Dashboards...', current: 80, total: 100 });
            // Read existing metrics to preserve cml_count (set by CML upload)
            const existingMetricsSnap = await getDoc(doc(db, 'dashboard_metrics', 'all'));
            const existingMetricsAll = existingMetricsSnap.exists() ? existingMetricsSnap.data() : {};

            // Read team reference to embed team into metrics for Row-Level Security
            const teamSnap = await getDoc(doc(db, 'reference_team_service', 'all'));
            const teamRef = teamSnap.exists() ? teamSnap.data() : {};

            const allMetricsDoc: Record<string, any> = {};
            Object.keys(metrics).forEach(salesmanCode => {
              const m = metrics[salesmanCode];
              const finalVd30: Record<string, number> = {};

              // Initialize all possible VD30 buckets to 0 to overwrite any ghost data
              vd30Buckets.forEach(bucket => {
                finalVd30[bucket] = 0;
              });

              Object.keys(m.vd30_placements).forEach(bucket => {
                finalVd30[bucket] = m.vd30_placements[bucket].size;
              });

              // Calculate Frequency F1-F4 and final UBA
              let f1 = 0, f2 = 0, f3 = 0, f4 = 0;
              let finalUba = 0;

              m.uba_customers.forEach((custId: string) => {
                const cMet = customerMetrics[custId];
                // Only count as UBA and Frequency if their total month netValue >= 1
                if (cMet && cMet.netValue >= 1) {
                  finalUba++;
                  let activeWeeks = 0;
                  const weeklyData = m.customer_weekly_net[custId] || {};
                  Object.values(weeklyData).forEach((weekNet: any) => {
                    if (weekNet >= 1) activeWeeks++;
                  });

                  // Ensure they fall into at least F1 if they are UBA
                  if (activeWeeks === 0) activeWeeks = 1;

                  if (activeWeeks === 1) f1++;
                  else if (activeWeeks === 2) f2++;
                  else if (activeWeeks === 3) f3++;
                  else if (activeWeeks >= 4) f4++;
                }
              });

              // Preserve cml_count from existing data (set by CML upload)
              const existingCml = existingMetricsAll[salesmanCode]?.cml_count;
              const existingNewCustomerCount = existingMetricsAll[salesmanCode]?.new_customer_count;

              // Serialize per-product VD30 details compactly: { product_code: { customers: count, volume: num } }
              const finalVd30Products: Record<string, { customers: number; volume: number }> = {};
              Object.keys(m.vd30_product_details).forEach(prodCode => {
                const detail = m.vd30_product_details[prodCode];
                finalVd30Products[prodCode] = {
                  customers: detail.customers.size,
                  volume: detail.volume
                };
              });

              // Serialize Incentive Programs data
              const finalIncentives: Record<string, Record<string, { stt: number, uba: number, uba_customers?: string[], daily?: any }>> = {};
              if (m.incentives) {
                Object.keys(m.incentives).forEach(progId => {
                  finalIncentives[progId] = {};
                  Object.keys(m.incentives[progId]).forEach(groupId => {
                    const gState = m.incentives[progId][groupId];
                    const dailySerialized: Record<string, any> = {};
                    if (gState.daily) {
                      Object.keys(gState.daily).forEach(d => {
                        dailySerialized[d] = {
                          stt: gState.daily[d].stt,
                          uba: gState.daily[d].uba_customers.size
                        };
                      });
                    }
                    const subGroupsSerialized: Record<string, { stt: number, uba: number }> = {};
                    if (gState.subGroups) {
                      Object.keys(gState.subGroups).forEach(subId => {
                        subGroupsSerialized[subId] = {
                          stt: gState.subGroups[subId].stt,
                          uba: gState.subGroups[subId].uba_customers.size
                        };
                      });
                    }
                    finalIncentives[progId][groupId] = {
                      stt: gState.stt,
                      uba: gState.uba_customers.size,
                      uba_customers: Array.from(gState.uba_customers),
                      ...(Object.keys(dailySerialized).length > 0 ? { daily: dailySerialized } : {}),
                      ...(Object.keys(subGroupsSerialized).length > 0 ? { subGroups: subGroupsSerialized } : {})
                    };
                  });
                });
              }

              const finalDailySales: Record<string, { net: number; vol: number }> = {};
              if (m.daily_sales) {
                Object.keys(m.daily_sales).forEach(d => {
                  finalDailySales[d] = {
                    net: Math.round(m.daily_sales[d].net * 100) / 100,
                    vol: Math.round(m.daily_sales[d].vol * 100) / 100
                  };
                });
              }

              const finalWeeklySales: Record<string, { net: number; vol: number }> = {};
              if (m.weekly_sales) {
                Object.keys(m.weekly_sales).forEach(w => {
                  finalWeeklySales[w] = {
                    net: Math.round(m.weekly_sales[w].net * 100) / 100,
                    vol: Math.round(m.weekly_sales[w].vol * 100) / 100
                  };
                });
              }

              allMetricsDoc[salesmanCode] = {
                salesman_code: m.salesman_code,
                salesman_name: m.salesman_name,
                mtd_net_value: m.mtd_net_value,
                mtd_volume: m.mtd_volume,
                gsr: m.gsr,
                bsr: m.bsr,
                uba: finalUba,
                vd30_placements: finalVd30,
                vd30_product_details: finalVd30Products,
                categories: m.categories,
                channels: m.channels,
                brgy: m.brgy,
                town: m.town,
                frequency: { f1, f2, f3, f4 },
                drop_count: m.drop_keys ? m.drop_keys.size : 0,
                daily_sales: finalDailySales,
                weekly_sales: finalWeeklySales,
                incentives: finalIncentives,
                ...(existingCml !== undefined ? { cml_count: existingCml } : {}),
                ...(existingNewCustomerCount !== undefined ? { new_customer_count: existingNewCustomerCount } : {}),
                ...(existingMetricsAll[salesmanCode]?.cml_towns ? { cml_towns: existingMetricsAll[salesmanCode]?.cml_towns } : {}),
                team: teamRef[salesmanCode]?.team || '',
                last_updated: new Date().toISOString()
              };
            });

            // Save granular data individually and build the lightweight summary document
            const summaryMetricsDoc: Record<string, any> = {};

            const salesmanCodes = Object.keys(allMetricsDoc);
            for (let i = 0; i < salesmanCodes.length; i += 20) {
              const chunk = salesmanCodes.slice(i, i + 20);
              const chunkBatch = writeBatch(db);
              chunk.forEach(code => {
                const m = allMetricsDoc[code];

                // Save full granular data to individual doc
                chunkBatch.set(doc(db, 'dashboard_metrics', code), m, { merge: true });

                // Add stripped-down version to summary doc
                summaryMetricsDoc[code] = {
                  salesman_code: m.salesman_code,
                  salesman_name: m.salesman_name,
                  mtd_net_value: m.mtd_net_value,
                  mtd_volume: m.mtd_volume,
                  uba: m.uba,
                  cml_count: m.cml_count || 0,
                  new_customer_count: m.new_customer_count || 0,
                  cml_towns: m.cml_towns || existingMetricsAll[code]?.cml_towns || {},
                  frequency: m.frequency || { f1: 0, f2: 0, f3: 0, f4: 0 },
                  vd30_placements: m.vd30_placements, // Safe lightweight map: { "F01": 15 }
                  incentives: m.incentives, // Required for IncentiveDetails leaderboard and progress calculation
                  last_updated: m.last_updated
                };
              });
              await chunkBatch.commit();
            }

            // Save the full 'all' document for Admins/Managers
            await setDoc(doc(db, 'dashboard_metrics', 'all'), allMetricsDoc, { merge: true });

            // Save the new lightweight 'summary' document for Salesmen Leaderboard
            await setDoc(doc(db, 'dashboard_metrics_summary', 'all'), summaryMetricsDoc, { merge: true });

            // Save COB Date globally
            await setDoc(doc(db, 'settings', 'global'), { cobDate, lastDataUpload: Date.now() }, { merge: true });

            // --- DAILY ACHIEVEMENTS STACKING ---
            setProgress({ step: 'Calculating Daily Achievements...', current: 90, total: 100 });
            try {
              // 1. Fetch all necessary data
              const [metricsSnap, sttSnap, vd30Snap, usersSnap, settingsSnap] = await Promise.all([
                getDoc(doc(db, 'dashboard_metrics', 'all')),
                getDoc(doc(db, 'salesman_targets', 'all')),
                getDoc(doc(db, 'vd30_targets', 'all')),
                getDocs(collection(db, 'users')),
                getDoc(doc(db, 'settings', 'performance_panel'))
              ]);

              const userTypes: Record<string, string> = {};
              usersSnap.forEach((u: any) => {
                const data = u.data();
                if (data.salesmanId && data.salesmanType) userTypes[String(data.salesmanId)] = data.salesmanType;
              });

              const excludedSalesmen = settingsSnap.exists() ? (settingsSnap.data().excluded_salesmen || []) : [];
              const excludedVd30Salesmen = settingsSnap.exists() ? (settingsSnap.data().excluded_vd30_salesmen || []) : [];

              // Map targets
              const targetsMap: Record<string, { target: number, ubaTarget: number, vd30TargetMap: Record<string, number> }> = {};
              const sttRaw = sttSnap.exists() ? sttSnap.data() : {};
              Object.keys(sttRaw).forEach(k => {
                const d = sttRaw[k];
                targetsMap[k] = { target: parseFloat(d.stt_target) || 0, ubaTarget: parseFloat(d['uba target']) || 0, vd30TargetMap: {} };
              });

              const vd30Raw = vd30Snap.exists() ? vd30Snap.data() : {};
              Object.keys(vd30Raw).forEach(k => {
                const d = vd30Raw[k];
                if (!targetsMap[k]) targetsMap[k] = { target: 0, ubaTarget: 0, vd30TargetMap: {} };
                Object.keys(d).forEach(field => {
                  if (field.startsWith('F')) {
                    targetsMap[k].vd30TargetMap[field] = parseFloat(d[field]) || 0;
                  }
                });
              });

              // Map metrics and calculate VD30 hits
              const salesmenRankingData: any[] = [];
              const metricsRaw = metricsSnap.exists() ? metricsSnap.data() : {};

              Object.keys(metricsRaw).forEach(sId => {
                const d = metricsRaw[sId];
                const type = userTypes[sId];
                if (!type) return; // EXCLUDE UNASSIGNED

                const targetInfo = targetsMap[sId] || { target: 0, ubaTarget: 0, vd30TargetMap: {} };

                let vd30HitCount = 0;
                let vd30TargetCount = 0;
                Object.keys(targetInfo.vd30TargetMap).forEach(field => {
                  const tgt = targetInfo.vd30TargetMap[field];
                  if (tgt > 0) {
                    vd30TargetCount++;
                    const baseCode = field.split('_')[0];
                    const act = (d.vd30_placements && (d.vd30_placements[baseCode] || d.vd30_placements[field])) || 0;
                    if (act >= tgt) vd30HitCount++;
                  }
                });

                salesmenRankingData.push({
                  id: sId,
                  type: type,
                  mtdSales: d.mtd_net_value || 0,
                  target: targetInfo.target || 1,
                  uba: d.uba || 0,
                  ubaTarget: targetInfo.ubaTarget || 1,
                  vd30: vd30HitCount,
                  vd30Target: vd30TargetCount || 1
                });
              });

              // Helper to assign medals
              const dailyPointsMap: Record<string, any> = {};

              // Pre-populate with indices
              salesmenRankingData.forEach(s => {
                dailyPointsMap[s.id] = {
                  gold: 0, silver: 0, bronze: 0, points: 0,
                  metrics: {
                    stt: { medal: 'none', index: s.target > 0 ? (s.mtdSales / s.target) * 100 : 0 },
                    uba: { medal: 'none', index: s.ubaTarget > 0 ? (s.uba / s.ubaTarget) * 100 : 0 },
                    vd30: { medal: 'none', index: s.vd30Target > 0 ? (s.vd30 / s.vd30Target) * 100 : 0 }
                  }
                };
              });

              const assignMedals = (sortedList: any[], metricKey: 'stt' | 'uba' | 'vd30') => {
                [5, 3, 1].forEach((points, idx) => {
                  if (sortedList[idx]) {
                    const id = sortedList[idx].id;
                    if (!dailyPointsMap[id]) return;

                    dailyPointsMap[id].points += points;

                    let medalType = 'none';
                    if (points === 5) { dailyPointsMap[id].gold += 1; medalType = 'gold'; }
                    else if (points === 3) { dailyPointsMap[id].silver += 1; medalType = 'silver'; }
                    else if (points === 1) { dailyPointsMap[id].bronze += 1; medalType = 'bronze'; }

                    dailyPointsMap[id].metrics[metricKey].medal = medalType;
                  }
                });
              };

              // Calculate per service model separately
              ['Ex-Truck', 'Booking'].forEach(serviceModel => {
                const filtered = salesmenRankingData.filter(s => s.type === serviceModel);

                const sttSorted = [...filtered]
                  .filter(s => !excludedSalesmen.includes(s.id) && s.mtdSales > 0)
                  .sort((a, b) => (b.mtdSales / b.target) - (a.mtdSales / a.target));

                const ubaSorted = [...filtered]
                  .filter(s => !excludedSalesmen.includes(s.id) && s.uba > 0)
                  .sort((a, b) => (b.uba / b.ubaTarget) - (a.uba / a.ubaTarget));

                const vd30Sorted = [...filtered]
                  .filter(s => !excludedVd30Salesmen.includes(s.id) && s.vd30 > 0)
                  .sort((a, b) => (b.vd30 / b.vd30Target) - (a.vd30 / a.vd30Target));

                assignMedals(sttSorted, 'stt');
                assignMedals(ubaSorted, 'uba');
                assignMedals(vd30Sorted, 'vd30');
              });

              // Save to Firestore achievements/YYYY-MM
              const monthKey = cobDate.substring(0, 7); // e.g. "2026-06"
              const achRef = doc(db, 'achievements', monthKey);

              await setDoc(achRef, {
                daily_points: {
                  [cobDate]: dailyPointsMap
                },
                last_updated: new Date().toISOString()
              }, { merge: true });

            } catch (err) {
              console.error("Error calculating daily achievements:", err);
            }

            // --- TRADE MARKETING (NPD, PROMO PACK & TRADE DEALS) AGGREGATION ---
            setProgress({ step: 'Aggregating Trade Marketing Metrics...', current: 95, total: 100 });
            try {
              const [npdItemsSnap, priceSnapTmo, usersSnapNpd] = await Promise.all([
                getDocs(collection(db, 'npd_promopack_items')),
                getDocs(collection(db, 'reference_pricelist')),
                getDocs(collection(db, 'users'))
              ]);

              const tmoPriceMap: Record<string, SimplePriceEntry> = {};
              priceSnapTmo.forEach(d => {
                const pData = d.data();
                if (pData.rows) {
                  try {
                    const chunk = JSON.parse(pData.rows);
                    chunk.forEach((r: any) => {
                      const code = String(r.product_code || r['Product Code'] || '').trim();
                      if (code) {
                        tmoPriceMap[code] = {
                          case_price: parseFloat(r.Case ?? r.case_price ?? 0) || 0,
                          subcase_price: parseFloat(r.Subcase ?? r.subcase_price ?? 0) || 0,
                          piece_price: parseFloat(r.Piece ?? r.piece_price ?? 0) || 0
                        };
                      }
                    });
                  } catch { /* ignore */ }
                }
              });

              const npdItemMap: Record<string, { product_description: string; type: TmoPillarType; category: string; parent_sku: string }> = {};
              npdItemsSnap.forEach(d => {
                const r = d.data();
                const pCode = String(r.product_code || r['Product Code'] || d.id).trim();
                if (pCode) {
                  npdItemMap[pCode] = {
                    product_description: String(r.product_description || r['Product Description'] || r.description || r['product description'] || '').trim(),
                    type: normalizeTmoType(r.type || r['Type'] || 'NPD'),
                    category: String(r.category || r['Category'] || '').trim(),
                    parent_sku: extractParentSku(r)
                  };
                }
              });

              if (Object.keys(npdItemMap).length > 0) {
                const userNamesNpd: Record<string, string> = {};
                usersSnapNpd.forEach(d => {
                  const u = d.data();
                  if (u.salesmanId && u.name) userNamesNpd[String(u.salesmanId)] = u.name;
                });

                interface CustAccum { name: string; channel: string; stt: number; volume: number; gsr: number; bsr: number; }
                interface SmAccum { name: string; team: string; branch: string; stt: number; volume: number; gsr: number; bsr: number; customersMap: Record<string, CustAccum>; }
                interface BranchAccum { stt: number; volume: number; gsr: number; bsr: number; customers: Record<string, { stt: number; vol: number }>; }
                interface BucketAccum { stt: number; volume: number; gsr: number; bsr: number; customers: Record<string, { stt: number; vol: number }>; }
                interface ProdAccum {
                  stt: number; volume: number; gsr: number; bsr: number; is_free_goods: boolean;
                  customersMap: Record<string, { stt: number; vol: number }>;
                  branches: Record<string, BranchAccum>;
                  weekly: Record<string, BucketAccum>;
                  channels: Record<string, BucketAccum>;
                  salesmen: Record<string, SmAccum>;
                }

                const npdMetrics: Record<string, ProdAccum> = {};
                Object.keys(npdItemMap).forEach(prodCode => {
                  npdMetrics[prodCode] = {
                    stt: 0, volume: 0, gsr: 0, bsr: 0,
                    is_free_goods: npdItemMap[prodCode].type === 'TRADEDEALS' && Boolean(npdItemMap[prodCode].parent_sku),
                    customersMap: {}, branches: {}, weekly: {}, channels: {}, salesmen: {}
                  };
                });

                // Deduplicated pillar-level rollup accumulators for tmo_summary/current
                type PillarKey = TmoPillarType | 'ALL';
                const makeRollupBucket = () => ({ stt: 0, volume: 0, gsr: 0, bsr: 0, custs: {} as Record<string, { stt: number; vol: number }> });
                const makePillarRollup = () => ({
                  overall: makeRollupBucket(),
                  byBranch: {} as Record<string, ReturnType<typeof makeRollupBucket>>,
                  byTeam: {} as Record<string, ReturnType<typeof makeRollupBucket> & { branch: string }>,
                  bySalesman: {} as Record<string, ReturnType<typeof makeRollupBucket> & { name: string; team: string; branch: string }>,
                  byWeek: {} as Record<string, ReturnType<typeof makeRollupBucket>>,
                  byChannel: {} as Record<string, ReturnType<typeof makeRollupBucket>>,
                  byCategory: {} as Record<string, ReturnType<typeof makeRollupBucket>>
                });

                const pillarRollups: Record<PillarKey, ReturnType<typeof makePillarRollup>> = {
                  PROMOPACK: makePillarRollup(),
                  NPD: makePillarRollup(),
                  TRADEDEALS: makePillarRollup(),
                  PRICEOFF: makePillarRollup(),
                  ALL: makePillarRollup()
                };

                const addToBucket = (b: ReturnType<typeof makeRollupBucket>, stt: number, vol: number, gsr: number, bsr: number, custId: string) => {
                  b.stt += stt;
                  b.volume += vol;
                  b.gsr += gsr;
                  b.bsr += bsr;
                  if (custId) {
                    if (!b.custs[custId]) b.custs[custId] = { stt: 0, vol: 0 };
                    b.custs[custId].stt += stt;
                    b.custs[custId].vol += vol;
                  }
                };

                // Compact daily TMO Net Invoiced accumulators (~2 KB total in tmo_summary/current)
                const dailyTmoNetInv: Record<string, TmoPillarDailyTuple> = {};
                const dailyTmoNetInvByBranch: Record<string, Record<string, TmoPillarDailyTuple>> = {};
                const parseTmoRowDate = (rawVal: any): string => {
                  if (!rawVal) return '';
                  if (typeof rawVal === 'number') {
                    const dt = new Date(Math.round((rawVal - 25569) * 86400 * 1000));
                    return isNaN(dt.getTime()) ? '' : dt.toISOString().split('T')[0];
                  }
                  const str = String(rawVal).trim();
                  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
                  if (isoMatch) {
                    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
                  }
                  const usMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
                  if (usMatch) {
                    return `${usMatch[3]}-${usMatch[1].padStart(2, '0')}-${usMatch[2].padStart(2, '0')}`;
                  }
                  const dt = new Date(str);
                  return isNaN(dt.getTime()) ? '' : dt.toISOString().split('T')[0];
                };
                const addToDailyTuple = (dict: Record<string, TmoPillarDailyTuple>, dtStr: string, pillar: TmoPillarType, vol: number, val: number) => {
                  if (!dict[dtStr]) dict[dtStr] = [0, 0, 0, 0, 0, 0, 0, 0];
                  const t = dict[dtStr];
                  if (pillar === 'PROMOPACK') { t[0] += vol; t[1] += val; }
                  else if (pillar === 'NPD') { t[2] += vol; t[3] += val; }
                  else if (pillar === 'TRADEDEALS') { t[4] += vol; t[5] += val; }
                  else if (pillar === 'PRICEOFF') { t[6] += vol; t[7] += val; }
                };

                json.forEach((row: any) => {
                  const prodCode = String(row['Product Code'] || row['Item Code'] || '').trim();
                  const info = npdItemMap[prodCode];
                  if (!info) return;

                  const rawNetValue = parseFloat(row['Net Value'] || row['Net_Value'] || row['NET VALUE'] || 0) || 0;
                  const volume = parseFloat(row['Volume'] || row['VOLUME'] || 0) || 0;
                  const gsr = parseFloat(row['Good Stock Returns'] || row['GSR'] || 0) || 0;
                  const bsr = parseFloat(row['Bad Stock Returns'] || row['BSR'] || 0) || 0;
                  const custNum = row['Sold To Customer number'] || row['Sold-to Customer Number'] || row['Customer Code']
                    ? String(row['Sold To Customer number'] || row['Sold-to Customer Number'] || row['Customer Code']).replace(/[^a-zA-Z0-9_]/g, '')
                    : '';
                  const custName = String(row['Sold-to Customer Name'] || row['Sold To Customer Name'] || row['Customer Name'] || custNum).trim();
                  const salesmanCode = String(row['Employee Code'] || row['Employee_Code'] || row['Salesman Code'] || '').trim();
                  const salesmanName = String(row['Employee Name'] || userNamesNpd[salesmanCode] || salesmanCode).trim();
                  const branchRaw = String(row['Branch Name'] || row['Branch'] || '').trim().toUpperCase();
                  const branch = branchRaw || (salesmanCode.length >= 3 ? salesmanCode.substring(0, 3).toUpperCase() : 'UNKNOWN');
                  const teamName = String(teamRef[salesmanCode]?.team || 'Unassigned').trim();
                  const week = String(row['Week'] || '').trim() || 'Unknown';
                  const classificationRaw = String(row['Channel_Classification'] || row['Channel Classification'] || row['Channel'] || 'Uncategorized').trim();
                  const channel = channelMap[classificationRaw.toLowerCase()] || classificationRaw;
                  const category = info.category || String(row['Category'] || 'Uncategorized').trim();

                  // Trade Deals valuation: if parent_sku is provided or Net Value is 0, compute Volume * Pricelist Case Price
                  let effectiveValue = rawNetValue;
                  let usedFreeGoodsCalc = false;
                  if (info.type === 'TRADEDEALS' && (info.parent_sku || rawNetValue === 0)) {
                    const priceEntry = (info.parent_sku ? tmoPriceMap[info.parent_sku] : undefined) || tmoPriceMap[prodCode];
                    const csPrice = priceEntry?.case_price || 0;
                    effectiveValue = volume * csPrice;
                    usedFreeGoodsCalc = true;
                  }

                  // Accumulate daily TMO Net Invoiced for SSR vs Net Invoiced curve
                  const rowInvoiceDate = parseTmoRowDate(
                    row['Date'] || row['Invoice Date'] || row['Posting Date'] || row['Billing Date'] || row['Doc Date'] || row['Transaction Date']
                  );
                  if (rowInvoiceDate) {
                    addToDailyTuple(dailyTmoNetInv, rowInvoiceDate, info.type, volume, effectiveValue);
                    if (branch && branch !== 'UNKNOWN') {
                      if (!dailyTmoNetInvByBranch[branch]) dailyTmoNetInvByBranch[branch] = {};
                      addToDailyTuple(dailyTmoNetInvByBranch[branch], rowInvoiceDate, info.type, volume, effectiveValue);
                    }
                  }

                  const prodAcc = npdMetrics[prodCode];
                  if (usedFreeGoodsCalc) prodAcc.is_free_goods = true;
                  prodAcc.stt += effectiveValue;
                  prodAcc.volume += volume;
                  prodAcc.gsr += gsr;
                  prodAcc.bsr += bsr;

                  if (custNum) {
                    if (!prodAcc.customersMap[custNum]) prodAcc.customersMap[custNum] = { stt: 0, vol: 0 };
                    prodAcc.customersMap[custNum].stt += effectiveValue;
                    prodAcc.customersMap[custNum].vol += volume;
                  }

                  // Per-product Branch / Week / Channel rollups
                  if (!prodAcc.branches[branch]) prodAcc.branches[branch] = { stt: 0, volume: 0, gsr: 0, bsr: 0, customers: {} };
                  prodAcc.branches[branch].stt += effectiveValue;
                  prodAcc.branches[branch].volume += volume;
                  prodAcc.branches[branch].gsr += gsr;
                  prodAcc.branches[branch].bsr += bsr;
                  if (custNum) {
                    if (!prodAcc.branches[branch].customers[custNum]) prodAcc.branches[branch].customers[custNum] = { stt: 0, vol: 0 };
                    prodAcc.branches[branch].customers[custNum].stt += effectiveValue;
                    prodAcc.branches[branch].customers[custNum].vol += volume;
                  }

                  if (!prodAcc.weekly[week]) prodAcc.weekly[week] = { stt: 0, volume: 0, gsr: 0, bsr: 0, customers: {} };
                  prodAcc.weekly[week].stt += effectiveValue;
                  prodAcc.weekly[week].volume += volume;
                  if (custNum) {
                    if (!prodAcc.weekly[week].customers[custNum]) prodAcc.weekly[week].customers[custNum] = { stt: 0, vol: 0 };
                    prodAcc.weekly[week].customers[custNum].stt += effectiveValue;
                    prodAcc.weekly[week].customers[custNum].vol += volume;
                  }

                  if (!prodAcc.channels[channel]) prodAcc.channels[channel] = { stt: 0, volume: 0, gsr: 0, bsr: 0, customers: {} };
                  prodAcc.channels[channel].stt += effectiveValue;
                  prodAcc.channels[channel].volume += volume;
                  prodAcc.channels[channel].gsr += gsr;
                  prodAcc.channels[channel].bsr += bsr;
                  if (custNum) {
                    if (!prodAcc.channels[channel].customers[custNum]) prodAcc.channels[channel].customers[custNum] = { stt: 0, vol: 0 };
                    prodAcc.channels[channel].customers[custNum].stt += effectiveValue;
                    prodAcc.channels[channel].customers[custNum].vol += volume;
                  }

                  if (salesmanCode) {
                    if (!prodAcc.salesmen[salesmanCode]) {
                      prodAcc.salesmen[salesmanCode] = { name: salesmanName, team: teamName, branch, stt: 0, volume: 0, gsr: 0, bsr: 0, customersMap: {} };
                    }
                    const smAcc = prodAcc.salesmen[salesmanCode];
                    smAcc.stt += effectiveValue;
                    smAcc.volume += volume;
                    smAcc.gsr += gsr;
                    smAcc.bsr += bsr;

                    if (custNum && (effectiveValue !== 0 || volume !== 0 || gsr !== 0 || bsr !== 0)) {
                      if (!smAcc.customersMap[custNum]) {
                        smAcc.customersMap[custNum] = { name: custName, channel, stt: 0, volume: 0, gsr: 0, bsr: 0 };
                      }
                      smAcc.customersMap[custNum].stt += effectiveValue;
                      smAcc.customersMap[custNum].volume += volume;
                      smAcc.customersMap[custNum].gsr += gsr;
                      smAcc.customersMap[custNum].bsr += bsr;
                    }
                  }

                  // Accumulate into deduplicated pillar rollups (specific pillar + ALL)
                  ([info.type, 'ALL'] as PillarKey[]).forEach(pk => {
                    const pr = pillarRollups[pk];
                    addToBucket(pr.overall, effectiveValue, volume, gsr, bsr, custNum);

                    if (!pr.byBranch[branch]) pr.byBranch[branch] = makeRollupBucket();
                    addToBucket(pr.byBranch[branch], effectiveValue, volume, gsr, bsr, custNum);

                    if (!pr.byTeam[teamName]) pr.byTeam[teamName] = { ...makeRollupBucket(), branch };
                    addToBucket(pr.byTeam[teamName], effectiveValue, volume, gsr, bsr, custNum);

                    if (salesmanCode) {
                      if (!pr.bySalesman[salesmanCode]) {
                        pr.bySalesman[salesmanCode] = { ...makeRollupBucket(), name: salesmanName, team: teamName, branch };
                      }
                      addToBucket(pr.bySalesman[salesmanCode], effectiveValue, volume, gsr, bsr, custNum);
                    }

                    if (!pr.byWeek[week]) pr.byWeek[week] = makeRollupBucket();
                    addToBucket(pr.byWeek[week], effectiveValue, volume, gsr, bsr, custNum);

                    if (!pr.byChannel[channel]) pr.byChannel[channel] = makeRollupBucket();
                    addToBucket(pr.byChannel[channel], effectiveValue, volume, gsr, bsr, custNum);

                    if (!pr.byCategory[category]) pr.byCategory[category] = makeRollupBucket();
                    addToBucket(pr.byCategory[category], effectiveValue, volume, gsr, bsr, custNum);
                  });
                });

                const countUba = (custMap: Record<string, { stt: number; vol: number }>, isTd: boolean) => {
                  let u = 0;
                  Object.values(custMap).forEach(c => {
                    if (isTd ? (c.vol > 0 || c.stt >= 1) : c.stt >= 1) u++;
                  });
                  return u;
                };

                // Clear stale npd_promopack_metrics docs whose product_code is no longer in npdItemMap
                const existingNpdMetricsSnap = await getDocs(collection(db, 'npd_promopack_metrics'));
                const validSafeIds = new Set(Object.keys(npdMetrics).map(k => k.replace(/[^a-zA-Z0-9_]/g, '')).filter(Boolean));
                const staleMetricRefs = existingNpdMetricsSnap.docs.filter(d => !validSafeIds.has(d.id));
                for (let i = 0; i < staleMetricRefs.length; i += 450) {
                  const delBatch = writeBatch(db);
                  staleMetricRefs.slice(i, i + 450).forEach(d => delBatch.delete(d.ref));
                  await delBatch.commit();
                }

                // Write per-product metrics in chunks of 450
                const npdKeys = Object.keys(npdMetrics);
                for (let i = 0; i < npdKeys.length; i += 450) {
                  const npdChunk = npdKeys.slice(i, i + 450);
                  const npdBatch = writeBatch(db);

                  npdChunk.forEach(prodCode => {
                    const m = npdMetrics[prodCode];
                    const info = npdItemMap[prodCode];
                    const isTd = info.type === 'TRADEDEALS';

                    const productUba = countUba(m.customersMap, isTd);

                    const branchesSerialized: Record<string, { stt: number; volume: number; gsr: number; bsr: number; uba: number }> = {};
                    Object.keys(m.branches).forEach(br => {
                      const b = m.branches[br];
                      branchesSerialized[br] = { stt: b.stt, volume: b.volume, gsr: b.gsr, bsr: b.bsr, uba: countUba(b.customers, isTd) };
                    });

                    const weeklySerialized: Record<string, { stt: number; volume: number; uba: number }> = {};
                    Object.keys(m.weekly).forEach(w => {
                      const wk = m.weekly[w];
                      weeklySerialized[w] = { stt: wk.stt, volume: wk.volume, uba: countUba(wk.customers, isTd) };
                    });

                    const channelsSerialized: Record<string, { stt: number; volume: number; gsr: number; bsr: number; uba: number }> = {};
                    Object.keys(m.channels).forEach(ch => {
                      const c = m.channels[ch];
                      channelsSerialized[ch] = { stt: c.stt, volume: c.volume, gsr: c.gsr, bsr: c.bsr, uba: countUba(c.customers, isTd) };
                    });

                    const salesmenArr = Object.keys(m.salesmen).map(code => {
                      let smUba = 0;
                      const sm = m.salesmen[code];
                      const smCustomers = Object.keys(sm.customersMap).map(cCode => {
                        const c = sm.customersMap[cCode];
                        const uba = (isTd ? (c.volume > 0 || c.stt >= 1) : c.stt >= 1) ? 1 : 0;
                        if (uba) smUba++;
                        return {
                          code: cCode,
                          name: c.name,
                          channel: c.channel,
                          stt: c.stt,
                          volume: c.volume,
                          gsr: c.gsr,
                          bsr: c.bsr,
                          uba
                        };
                      });

                      return {
                        code,
                        name: sm.name,
                        team: sm.team,
                        branch: sm.branch,
                        stt: sm.stt,
                        volume: sm.volume,
                        gsr: sm.gsr,
                        bsr: sm.bsr,
                        uba: smUba,
                        customers: smCustomers
                      };
                    });

                    const safeId = prodCode.replace(/[^a-zA-Z0-9_]/g, '');
                    if (!safeId) return;

                    npdBatch.set(doc(collection(db, 'npd_promopack_metrics'), safeId), {
                      product_code: prodCode,
                      product_description: info.product_description,
                      type: info.type,
                      category: info.category,
                      parent_sku: info.parent_sku,
                      is_free_goods: m.is_free_goods,
                      stt: m.stt,
                      volume: m.volume,
                      gsr: m.gsr,
                      bsr: m.bsr,
                      uba: productUba,
                      branches: branchesSerialized,
                      weekly: weeklySerialized,
                      channels: channelsSerialized,
                      salesmen: salesmenArr,
                      last_updated: new Date().toISOString()
                    }, { merge: false });
                  });
                  await npdBatch.commit();
                }

                // Serialize lean deduplicated tmo_summary/current (~25 KB single doc)
                const serializeBucket = (b: ReturnType<typeof makeRollupBucket>, isTd: boolean) => ({
                  stt: Math.round(b.stt * 100) / 100,
                  volume: Math.round(b.volume * 100) / 100,
                  gsr: Math.round(b.gsr * 100) / 100,
                  bsr: Math.round(b.bsr * 100) / 100,
                  uba: countUba(b.custs, isTd)
                });

                const summaryPayload: Record<string, any> = {};
                (['PROMOPACK', 'NPD', 'TRADEDEALS', 'PRICEOFF', 'ALL'] as PillarKey[]).forEach(pk => {
                  const pr = pillarRollups[pk];
                  const isTd = pk === 'TRADEDEALS' || pk === 'ALL';
                  summaryPayload[pk] = {
                    overall: serializeBucket(pr.overall, isTd),
                    byBranch: Object.fromEntries(Object.entries(pr.byBranch).map(([k, v]) => [k, serializeBucket(v, isTd)])),
                    byTeam: Object.fromEntries(Object.entries(pr.byTeam).map(([k, v]) => [k, { branch: v.branch, ...serializeBucket(v, isTd) }])),
                    bySalesman: Object.fromEntries(Object.entries(pr.bySalesman).map(([k, v]) => [k, { name: v.name, team: v.team, branch: v.branch, ...serializeBucket(v, isTd) }])),
                    byWeek: Object.fromEntries(Object.entries(pr.byWeek).map(([k, v]) => [k, serializeBucket(v, isTd)])),
                    byChannel: Object.fromEntries(Object.entries(pr.byChannel).map(([k, v]) => [k, serializeBucket(v, isTd)])),
                    byCategory: Object.fromEntries(Object.entries(pr.byCategory).map(([k, v]) => [k, serializeBucket(v, isTd)]))
                  };
                });

                const roundDailyDict = (dict: Record<string, TmoPillarDailyTuple>) =>
                  Object.fromEntries(
                    Object.entries(dict)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([dt, arr]) => [dt, arr.map(v => Math.round(v * 100) / 100) as TmoPillarDailyTuple])
                  );
                summaryPayload.daily = roundDailyDict(dailyTmoNetInv);
                summaryPayload.dailyByBranch = Object.fromEntries(
                  Object.entries(dailyTmoNetInvByBranch).map(([br, dict]) => [br, roundDailyDict(dict)])
                );

                await setDoc(doc(db, 'tmo_summary', 'current'), {
                  data: JSON.stringify(summaryPayload),
                  updated_at: Date.now()
                });
              }
            } catch (err) {
              console.error("Error aggregating Trade Marketing metrics:", err);
            }

            // --- TRADE BO HISTORY STACKING ---
            try {
              let totalBsr = 0;
              Object.values(metrics).forEach((m: any) => { totalBsr += m.bsr || 0; });
              const boMonthKey = cobDate.substring(0, 7);
              await setDoc(doc(db, 'trade_bo_history', boMonthKey), {
                [`dates.${cobDate.replace(/-/g, '_')}`]: totalBsr,
                last_updated: new Date().toISOString()
              }, { merge: true });
            } catch (err) {
              console.error("Error saving Trade BO history:", err);
            }
          }
          else if (category === 'CML (Customer Master List)') {
            setProgress({ step: 'Aggregating CML Baseline & Chunking...', current: 0, total: 100 });

            // Read team reference to embed team into metrics for Row-Level Security
            const teamSnap = await getDoc(doc(db, 'reference_team_service', 'all'));
            const teamRef = teamSnap.exists() ? teamSnap.data() : {};

            // Calculate active customers per salesman and group them
            const cmlCounts: Record<string, number> = {};
            const newCustomerCounts: Record<string, number> = {};
            const sssCounts: Record<string, { small: number, large: number }> = {};
            const cmlTowns: Record<string, Record<string, number>> = {};
            const salesmanGroups: Record<string, any[]> = {};

            json.forEach((row: any) => {
              const cleanRow = JSON.parse(JSON.stringify(row));
              const salesmanCode = String(cleanRow['SALES REP ID'] || '');
              const status = String(cleanRow['STATUS'] || '').toLowerCase();

              if (salesmanCode && (status === 'active/approved' || status === 'active' || status === 'approved')) {
                cmlCounts[salesmanCode] = (cmlCounts[salesmanCode] || 0) + 1;

                if (!sssCounts[salesmanCode]) {
                  sssCounts[salesmanCode] = { small: 0, large: 0 };
                }

                const classDesc = String(
                  cleanRow['PARTY CLASSIFICATION DESCRIPTION'] || cleanRow['STORE CLASS'] || cleanRow['STORE CLASS NAME'] || cleanRow['CHANNEL CLASSIFICATION'] || cleanRow['Channel_Classification'] || cleanRow['RETAIL ENVIRONMENT'] || ''
                ).toLowerCase();
                const subClass = String(cleanRow['SUBCHANNEL'] || cleanRow['SUB CHANNEL'] || '').toLowerCase();
                const channel = String(cleanRow['CHANNEL'] || '').toLowerCase();
                
                const combined = `${classDesc} ${subClass} ${channel}`;
                
                if (combined.includes('sari-sari') || combined.includes('sari') || combined.includes('sss')) {
                  if (combined.includes('small') || combined.includes('smal')) {
                    sssCounts[salesmanCode].small += 1;
                  } else if (combined.includes('large')) {
                    sssCounts[salesmanCode].large += 1;
                  }
                }
                
                const city = String(cleanRow['CITY'] || cleanRow['TOWN'] || cleanRow['CITY/MUNICIPALITY'] || cleanRow['City'] || cleanRow['Town'] || 'Unknown').trim();
                if (!cmlTowns[salesmanCode]) cmlTowns[salesmanCode] = {};
                cmlTowns[salesmanCode][city] = (cmlTowns[salesmanCode][city] || 0) + 1;

                const isNewCustomer = String(cleanRow['NEW CUSTOMER'] || '').trim().toUpperCase() === 'YES';
                if (isNewCustomer) {
                  newCustomerCounts[salesmanCode] = (newCustomerCounts[salesmanCode] || 0) + 1;
                }

                if (!salesmanGroups[salesmanCode]) salesmanGroups[salesmanCode] = [];
                // Ensure initial metrics are present
                cleanRow.volume = 0;
                cleanRow.netValue = 0;
                cleanRow.gsr = 0;
                cleanRow.bsr = 0;
                cleanRow.isBuying = false;
                salesmanGroups[salesmanCode].push(cleanRow);
              }
            });

            // Save metrics to individual docs (legacy) AND to the 'all' doc
            const cmlKeys = Object.keys(cmlCounts);
            for (let i = 0; i < cmlKeys.length; i += 450) {
              const cmlBatch = writeBatch(db);
              cmlKeys.slice(i, i + 450).forEach(salesmanCode => {
                const docRef = doc(collection(db, 'dashboard_metrics'), salesmanCode);
                cmlBatch.set(docRef, {
                  cml_count: cmlCounts[salesmanCode],
                  new_customer_count: newCustomerCounts[salesmanCode] || 0,
                  sss_small_count: sssCounts[salesmanCode]?.small || 0,
                  sss_large_count: sssCounts[salesmanCode]?.large || 0,
                  cml_towns: cmlTowns[salesmanCode] || {},
                  team: teamRef[salesmanCode]?.team || '',
                  last_updated: new Date().toISOString()
                }, { merge: true });
              });
              await cmlBatch.commit();
            }

            // Also merge cml_count into the 'all' doc so the Sales page can read it
            const allDocSnap = await getDoc(doc(db, 'dashboard_metrics', 'all'));
            const existingAll = allDocSnap.exists() ? allDocSnap.data() : {};

            const summaryDocSnap = await getDoc(doc(db, 'dashboard_metrics_summary', 'all'));
            const existingSummary = summaryDocSnap.exists() ? summaryDocSnap.data() : {};

            const updatedAll: Record<string, any> = {};
            const updatedSummary: Record<string, any> = {};

            Object.keys(cmlCounts).forEach(salesmanCode => {
              updatedAll[salesmanCode] = {
                ...(existingAll[salesmanCode] || {}),
                cml_count: cmlCounts[salesmanCode],
                new_customer_count: newCustomerCounts[salesmanCode] || 0,
                sss_small_count: sssCounts[salesmanCode]?.small || 0,
                sss_large_count: sssCounts[salesmanCode]?.large || 0,
                cml_towns: cmlTowns[salesmanCode] || {}
              };
              updatedSummary[salesmanCode] = {
                ...(existingSummary[salesmanCode] || {}),
                cml_count: cmlCounts[salesmanCode],
                new_customer_count: newCustomerCounts[salesmanCode] || 0,
                sss_small_count: sssCounts[salesmanCode]?.small || 0,
                sss_large_count: sssCounts[salesmanCode]?.large || 0,
                cml_towns: cmlTowns[salesmanCode] || {}
              };
            });
            await setDoc(doc(db, 'dashboard_metrics', 'all'), updatedAll, { merge: true });
            await setDoc(doc(db, 'dashboard_metrics_summary', 'all'), updatedSummary, { merge: true });
            await setDoc(doc(db, 'settings', 'global'), { lastDataUpload: Date.now() }, { merge: true });

            // Save Chunks
            setProgress({ step: 'Saving Customer Chunks...', current: 50, total: 100 });
            const groupKeys = Object.keys(salesmanGroups);
            for (let i = 0; i < groupKeys.length; i += 450) {
              const cBatch = writeBatch(db);
              groupKeys.slice(i, i + 450).forEach(salesmanCode => {
                const safeId = String(salesmanCode).replace(/[^a-zA-Z0-9_]/g, '');
                const docRef = doc(collection(db, 'customer_data'), safeId);
                cBatch.set(docRef, {
                  customers: JSON.stringify(salesmanGroups[salesmanCode]),
                  team: teamRef[salesmanCode]?.team || ''
                }, { merge: true });
              });
              await cBatch.commit();
            }
          }

          // === NPD & PROMO PACK ITEMS (+ TRADE DEALS) UPLOAD ===
          else if (category === 'NPD & Promo Pack Items') {
            setProgress({ step: 'Clearing old TMO reference items...', current: 0, total: json.length });
            const oldItemsSnap = await getDocs(collection(db, 'npd_promopack_items'));
            for (let i = 0; i < oldItemsSnap.docs.length; i += 450) {
              const delBatch = writeBatch(db);
              oldItemsSnap.docs.slice(i, i + 450).forEach(d => delBatch.delete(d.ref));
              await delBatch.commit();
            }

            setProgress({ step: 'Uploading NPD, Promo Pack & Trade Deals Items...', current: 0, total: json.length });
            const BATCH_SIZE = 450;
            for (let i = 0; i < json.length; i += BATCH_SIZE) {
              const batch = writeBatch(db);
              json.slice(i, i + BATCH_SIZE).forEach((row: any) => {
                // Normalize keys to lowercase with underscores to prevent mismatch
                const cleanRow: any = {};
                Object.keys(row).forEach(k => {
                  cleanRow[k.trim().toLowerCase().replace(/\s+/g, '_')] = row[k];
                  cleanRow[k] = row[k];
                });
                const rawCode = String(cleanRow['product_code'] || cleanRow['Product Code'] || '').trim();
                const prodCode = rawCode.replace(/[^a-zA-Z0-9_]/g, '');
                if (prodCode) {
                  cleanRow.product_code = rawCode;
                  cleanRow.product_description = String(cleanRow['product_description'] || cleanRow['Product Description'] || cleanRow['description'] || '').trim();
                  cleanRow.category = String(cleanRow['category'] || cleanRow['Category'] || '').trim();
                  cleanRow.type = normalizeTmoType(cleanRow['type'] || cleanRow['Type']);
                  cleanRow.parent_sku = extractParentSku(cleanRow);
                  batch.set(doc(collection(db, 'npd_promopack_items'), prodCode), cleanRow, { merge: false });
                }
              });
              await batch.commit();
              setProgress({ step: 'Uploading NPD, Promo Pack & Trade Deals Items...', current: Math.min(i + BATCH_SIZE, json.length), total: json.length });
            }
            await setDoc(doc(db, 'settings', 'global'), { lastReferenceUpload: Date.now() }, { merge: true });
          }

          // === AGEING REPORT UPLOAD ===
          else if (category === 'Ageing Report') {
            setProgress({ step: 'Preserving Source, Status & Remarks...', current: 0, total: 100 });
            const getAgeingVal = (row: any, keys: string[]) => {
              const rowKeys = Object.keys(row || {});
              for (const pk of keys) {
                const nk = pk.toLowerCase().replace(/[^a-z0-9]/g, '');
                const match = rowKeys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === nk);
                if (match && row[match] !== undefined && row[match] !== null) return row[match];
              }
              return '';
            };
            const fmtAgeingDate = (val: any) => {
              if (!val) return '';
              if (typeof val === 'number') {
                return new Date((val - 25569) * 86400 * 1000).toISOString().split('T')[0];
              }
              return String(val).trim();
            };
            const buildAgeingKey = (row: any) => {
              const br = String(getAgeingVal(row, ['branch']) || '').trim().toUpperCase();
              const code = String(getAgeingVal(row, ['item_code', 'itemcode', 'productcode']) || '').trim();
              const exp = fmtAgeingDate(getAgeingVal(row, ['expiry_date', 'expirydate', 'expdate']));
              return `${br}__${code}__${exp}`;
            };

            // Read existing ageing_data to carry over Source, Status, Remarks & Qty History
            const oldAgeingSnap = await getDocs(collection(db, 'ageing_data'));
            const preservedMeta: Record<string, {
              stock_source: string;
              status: string;
              remarks: string;
              qty_history?: QtyHistoryEntry[];
              prev_qty: number;
              prev_uom: string;
              prev_date: string;
              prev_source: string;
              pending_delete?: boolean;
              delete_requested_by?: string;
              delete_requested_at?: string;
            }> = {};
            oldAgeingSnap.forEach(d => {
              const data = d.data();
              if (!data.rows) return;
              try {
                const parsedOld = JSON.parse(data.rows);
                parsedOld.forEach((oldRow: any) => {
                  const key = buildAgeingKey(oldRow);
                  if (!key || key === '____') return;
                  preservedMeta[key] = {
                    stock_source: String(oldRow.stock_source || '').trim(),
                    status: String(oldRow.status || '').trim(),
                    remarks: String(oldRow.remarks || '').trim(),
                    qty_history: Array.isArray(oldRow.qty_history) ? oldRow.qty_history : undefined,
                    prev_qty: parseFloat(getAgeingVal(oldRow, ['qty', 'quantity']) || 0) || 0,
                    prev_uom: String(getAgeingVal(oldRow, ['uom', 'unit']) || '').trim(),
                    prev_date: String(oldRow.timestamp || '').trim(),
                    prev_source: String(oldRow.source || 'System'),
                    pending_delete: Boolean(oldRow.pending_delete),
                    delete_requested_by: String(oldRow.delete_requested_by || ''),
                    delete_requested_at: String(oldRow.delete_requested_at || '')
                  };
                });
              } catch { /* ignore */ }
            });

            setProgress({ step: 'Clearing old Ageing data...', current: 10, total: 100 });
            const clearBatch = writeBatch(db);
            oldAgeingSnap.forEach(d => clearBatch.delete(d.ref));
            await clearBatch.commit();

            // Filter out blank trailing/formula rows that lack both Item Code and Description
            const validAgeingRows = json.filter((r: any) => {
              const code = String(getAgeingVal(r, ['item_code', 'itemcode', 'productcode']) || '').trim();
              const desc = String(getAgeingVal(r, ['item_description', 'itemdescription', 'description', 'productdescription']) || '').trim();
              return Boolean(code || desc);
            });

            // Write new data in chunks of 200 rows per doc
            const CHUNK_SIZE = 200;
            for (let i = 0; i < validAgeingRows.length; i += CHUNK_SIZE) {
              const chunk = validAgeingRows.slice(i, i + CHUNK_SIZE).map((r: any) => {
                const parsed = JSON.parse(JSON.stringify(r));
                const prev = preservedMeta[buildAgeingKey(parsed)];
                const rawExcelSource = String(getAgeingVal(parsed, ['stock_source', 'stocksource', 'source']) || '').trim();
                const excelStockSource = (rawExcelSource.toLowerCase() === 'system' || rawExcelSource.toLowerCase() === 'manual') ? '' : rawExcelSource;
                const excelStatus = String(getAgeingVal(parsed, ['status']) || '').trim();
                const excelRemarks = String(getAgeingVal(parsed, ['remarks', 'remark', 'notes']) || '').trim();
                const newQty = parseFloat(getAgeingVal(parsed, ['qty', 'quantity']) || 0) || 0;
                const newUom = String(getAgeingVal(parsed, ['uom', 'unit']) || '').trim();

                parsed.timestamp = cobDate;
                parsed.source = 'System';
                parsed.stock_source = excelStockSource || prev?.stock_source || '';
                parsed.status = excelStatus || prev?.status || '';
                parsed.remarks = excelRemarks || prev?.remarks || '';
                parsed.qty_history = appendQtyHistory(
                  prev?.qty_history,
                  prev ? { date: prev.prev_date, qty: prev.prev_qty, uom: prev.prev_uom, source: prev.prev_source } : null,
                  cobDate,
                  newQty,
                  newUom,
                  'S'
                );
                if (prev?.pending_delete) {
                  parsed.pending_delete = true;
                  parsed.delete_requested_by = prev.delete_requested_by || '';
                  parsed.delete_requested_at = prev.delete_requested_at || '';
                }
                return parsed;
              });
              const chunkIndex = Math.floor(i / CHUNK_SIZE);
              await setDoc(doc(collection(db, 'ageing_data'), `chunk_${chunkIndex}`), { rows: JSON.stringify(chunk) });
              setProgress({ step: 'Uploading Ageing data...', current: Math.min(i + CHUNK_SIZE, validAgeingRows.length), total: validAgeingRows.length });
            }
            await setDoc(doc(db, 'settings', 'global'), { ageingReportDate: cobDate, lastAgeingUpload: Date.now() }, { merge: true });
          }

          // === WAREHOUSE BO UPLOAD ===
          else if (category === 'Warehouse B.O.') {
            setProgress({ step: 'Clearing old Warehouse B.O. data...', current: 0, total: 100 });
            const oldWSnap = await getDocs(collection(db, 'warehouse_bo_data'));
            const wClearBatch = writeBatch(db);
            oldWSnap.forEach(d => wClearBatch.delete(d.ref));
            await wClearBatch.commit();

            // Normalize rows and convert Excel serial dates
            const formatExcelDateW = (val: any) => {
              if (!val) return '';
              if (typeof val === 'number') {
                const d = new Date((val - 25569) * 86400 * 1000);
                return d.toISOString().split('T')[0];
              }
              return String(val);
            };

            const getValueW = (row: any, keys: string[]) => {
              for (const k of keys) {
                if (row[k] !== undefined && row[k] !== null) return row[k];
              }
              const rowKeys = Object.keys(row);
              for (const k of keys) {
                const normalizedK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                const match = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedK);
                if (match && row[match] !== undefined && row[match] !== null) return row[match];
              }
              return '';
            };

            let totalQty = 0;
            const normalizedRows = json.map((row: any) => {
              const qtyVal = parseFloat(getValueW(row, ['qty', 'Qty', 'QTY']) || 0);
              totalQty += qtyVal;
              return {
                date: formatExcelDateW(getValueW(row, ['date', 'Date', 'DATE'])),
                branch_name: String(getValueW(row, ['branch_name', 'Branch Name', 'Branch', 'branch']) || ''),
                category: String(getValueW(row, ['category', 'Category', 'CATEGORY']) || ''),
                product_code: String(getValueW(row, ['product_code', 'Product Code', 'Product_Code']) || ''),
                product_description: String(getValueW(row, ['product_description', 'Product Description', 'Description']) || ''),
                uom: String(getValueW(row, ['UOM', 'uom', 'Uom']) || ''),
                qty: qtyVal,
                srs_reference: String(getValueW(row, ['srs_reference', 'SRS Reference', 'SRS No.']) || '')
              };
            });

            // Write in chunks of 200 rows per doc
            const CHUNK_SIZE = 200;
            for (let i = 0; i < normalizedRows.length; i += CHUNK_SIZE) {
              const chunk = normalizedRows.slice(i, i + CHUNK_SIZE);
              const chunkIndex = Math.floor(i / CHUNK_SIZE);
              await setDoc(doc(collection(db, 'warehouse_bo_data'), `chunk_${chunkIndex}`), { rows: JSON.stringify(chunk) });
              setProgress({ step: 'Uploading Warehouse B.O. data...', current: Math.min(i + CHUNK_SIZE, normalizedRows.length), total: normalizedRows.length });
            }
            // Stack history
            const wMonthKey = cobDate.substring(0, 7);
            await setDoc(doc(db, 'warehouse_bo_history', wMonthKey), {
              [`dates.${cobDate.replace(/-/g, '_')}`]: totalQty,
              last_updated: new Date().toISOString()
            }, { merge: true });
            await setDoc(doc(db, 'settings', 'global'), { lastWarehouseBoUpload: Date.now(), warehouseBoDate: cobDate }, { merge: true });
          }

          // === VAN BO UPLOAD ===
          else if (category === 'Van B.O.') {
            setProgress({ step: 'Clearing old Van B.O. data...', current: 0, total: 100 });
            const oldVSnap = await getDocs(collection(db, 'van_bo_data'));
            const vClearBatch = writeBatch(db);
            oldVSnap.forEach(d => vClearBatch.delete(d.ref));
            await vClearBatch.commit();

            // Normalize rows and convert Excel serial dates
            const formatExcelDate = (val: any) => {
              if (!val) return '';
              if (typeof val === 'number') {
                const d = new Date((val - 25569) * 86400 * 1000);
                return d.toISOString().split('T')[0];
              }
              return String(val);
            };

            const getValue = (row: any, keys: string[]) => {
              for (const k of keys) {
                if (row[k] !== undefined && row[k] !== null) return row[k];
              }
              // Also try case-insensitive match
              const rowKeys = Object.keys(row);
              for (const k of keys) {
                const normalizedK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                const match = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedK);
                if (match && row[match] !== undefined && row[match] !== null) return row[match];
              }
              return '';
            };

            let totalQtyVan = 0;
            const normalizedRows = json.map((row: any) => {
              const qtyVal = parseFloat(getValue(row, ['qty', 'Qty', 'QTY']) || 0);
              totalQtyVan += qtyVal;
              return {
                date: formatExcelDate(getValue(row, ['date', 'Date', 'DATE'])),
                branch_name: String(getValue(row, ['branch_name', 'Branch Name', 'Branch', 'branch']) || ''),
                van_code: String(getValue(row, ['van_code', 'Van Code', 'Van', 'van_code']) || ''),
                salesman_code: String(getValue(row, ['salesman_code', 'Salesman Code', 'Salesman_Code']) || ''),
                category: String(getValue(row, ['category', 'Category', 'CATEGORY']) || ''),
                product_code: String(getValue(row, ['product_code', 'Product Code', 'Product_Code', 'ProductCode']) || ''),
                product_description: String(getValue(row, ['product_description', 'Product Description', 'Description', 'product_description']) || ''),
                uom: String(getValue(row, ['UOM', 'uom', 'Uom']) || ''),
                qty: qtyVal
              };
            });

            // Write in chunks of 200 rows per doc (like ageing)
            const CHUNK_SIZE = 200;
            for (let i = 0; i < normalizedRows.length; i += CHUNK_SIZE) {
              const chunk = normalizedRows.slice(i, i + CHUNK_SIZE);
              const chunkIndex = Math.floor(i / CHUNK_SIZE);
              await setDoc(doc(collection(db, 'van_bo_data'), `chunk_${chunkIndex}`), { rows: JSON.stringify(chunk) });
              setProgress({ step: 'Uploading Van B.O. data...', current: Math.min(i + CHUNK_SIZE, normalizedRows.length), total: normalizedRows.length });
            }
            // Stack history
            const vMonthKey = cobDate.substring(0, 7);
            await setDoc(doc(db, 'van_bo_history', vMonthKey), {
              [`dates.${cobDate.replace(/-/g, '_')}`]: totalQtyVan,
              last_updated: new Date().toISOString()
            }, { merge: true });
            await setDoc(doc(db, 'settings', 'global'), { lastVanBoUpload: Date.now(), vanBoDate: cobDate }, { merge: true });
          }

          // === PRICELIST UPLOAD ===
          else if (category === 'Pricelist') {
            setProgress({ step: 'Clearing old Pricelist data...', current: 0, total: 100 });
            const oldPriceSnap = await getDocs(collection(db, 'reference_pricelist'));
            const pClearBatch = writeBatch(db);
            oldPriceSnap.forEach(d => pClearBatch.delete(d.ref));
            await pClearBatch.commit();

            const getValueP = (row: any, keys: string[]) => {
              for (const k of keys) {
                if (row[k] !== undefined && row[k] !== null) return row[k];
              }
              const rowKeys = Object.keys(row);
              for (const k of keys) {
                const normalizedK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                const match = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedK);
                if (match && row[match] !== undefined && row[match] !== null) return row[match];
              }
              return '';
            };

            const normalizedPrices = json.map((row: any) => ({
              product_code: String(getValueP(row, ['product_code', 'Product Code', 'ProductCode']) || ''),
              product_description: String(getValueP(row, ['product_description', 'Product Description', 'Description']) || ''),
              Case: parseFloat(getValueP(row, ['Case', 'case', 'CASE', 'CS']) || 0),
              Subcase: parseFloat(getValueP(row, ['Subcase', 'subcase', 'SUBCASE', 'SCS', 'Sub Case']) || 0),
              Piece: parseFloat(getValueP(row, ['Piece', 'piece', 'PIECE', 'PC', 'pc']) || 0)
            }));

            const CHUNK_SIZE = 200;
            for (let i = 0; i < normalizedPrices.length; i += CHUNK_SIZE) {
              const chunk = normalizedPrices.slice(i, i + CHUNK_SIZE);
              const chunkIndex = Math.floor(i / CHUNK_SIZE);
              await setDoc(doc(collection(db, 'reference_pricelist'), `chunk_${chunkIndex}`), { rows: JSON.stringify(chunk) });
              setProgress({ step: 'Uploading Pricelist...', current: Math.min(i + CHUNK_SIZE, normalizedPrices.length), total: normalizedPrices.length });
            }
            await setDoc(doc(db, 'settings', 'global'), { lastPricelistUpload: Date.now() }, { merge: true });
          }
          else if (category === 'Product ADS Reference') {
            setProgress({ step: 'Uploading Product ADS Reference...', current: 0, total: 100 });
            const compactMap: Record<string, [string, number | Record<string, number>]> = {};
            json.forEach((row: any) => {
              // Custom getValue wrapper for robustness
              const getValueP = (possibleKeys: string[]) => {
                const rowKeys = Object.keys(row);
                for (const k of possibleKeys) {
                  const normalizedK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                  const match = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedK);
                  if (match && row[match] !== undefined && row[match] !== null) return row[match];
                }
                return '';
              };

              const code = String(getValueP(['product_code', 'Product Code', 'Item Code', 'itemcode', 'item_code']) || '').trim();
              const desc = String(getValueP(['product_description', 'Product Description', 'Description', 'Item Description']) || '').trim();

              const branchAds: Record<string, number> = {};
              let hasAnyAds = false;

              Object.keys(row).forEach(k => {
                const lowerK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                // Exclude known identifier columns
                if (!['productcode', 'productdescription', 'description', 'itemcode', 'itemdescription'].includes(lowerK)) {
                  const val = parseFloat(row[k]);
                  if (!isNaN(val) && val > 0) {
                    branchAds[k.trim().toUpperCase()] = val;
                    hasAnyAds = true;
                  }
                }
              });

              if (code) {
                // Store either the branch map, or fallback to 0 if none found
                compactMap[code] = [desc, hasAnyAds ? branchAds : 0];
              }
            });
            // Store highly compactly as a single JSON string
            await setDoc(doc(db, 'reference_ads', 'all'), { data: JSON.stringify(compactMap) });
            await setDoc(doc(db, 'settings', 'global'), { lastReferenceUpload: Date.now() }, { merge: true });
          }

          // === ITEM MASTERLIST ===
          else if (category === 'Item Masterlist') {
            const masterMap: Record<string, [string, string]> = {};
            json.forEach((row: any) => {
              const cleanRow = JSON.parse(JSON.stringify(row));
              const code = String(cleanRow['product_code'] || cleanRow['Product Code'] || cleanRow['Item Code'] || '').trim();
              const desc = String(cleanRow['product_description'] || cleanRow['Description'] || cleanRow['Item Description'] || '').trim();
              const cat = String(cleanRow['category'] || cleanRow['Category'] || cleanRow['CATEGORY'] || '').trim();

              if (code) {
                masterMap[code] = [desc, cat];
              }
            });
            // Store highly compactly as a single JSON string
            await setDoc(doc(db, 'reference_masterlist', 'all'), { data: JSON.stringify(masterMap) });
            await setDoc(doc(db, 'settings', 'global'), { lastReferenceUpload: Date.now() }, { merge: true });
          }

          // === RAW DATA UPLOAD (legacy reference types) ===
          else if (!['Net Invoiced', 'CML (Customer Master List)'].includes(category)) {
            let collName = 'reference_general';
            if (category === 'VD30 Target') collName = 'vd30_targets';
            if (category === 'STT & UBA Target') collName = 'salesman_targets';
            if (category === 'Team & Service Model Reference') collName = 'reference_team_service';
            if (category === 'Channel Reference') collName = 'reference_channels';
            if (category === 'VD30 Items Reference') collName = 'reference_vd30';
            if (category === 'Geo Hierarchy Reference') collName = 'reference_geo';
            if (category === 'Customer Class') collName = 'reference_customer_classes';
            if (category === 'NPD & Promo Pack Items') collName = 'npd_promopack_items';

            const useAllDoc = ['vd30_targets', 'salesman_targets', 'reference_team_service', 'reference_vd30', 'reference_channels', 'reference_geo'].includes(collName);

            if (useAllDoc) {
              const allDocData: Record<string, any> = {};
              json.forEach((row: any) => {
                const cleanRow = JSON.parse(JSON.stringify(row));
                const safeId = String(cleanRow['salesman_code'] || cleanRow['code'] || cleanRow['product_code'] || cleanRow['Product Code'] || cleanRow['vd30_code'] || Math.random()).replace(/[^a-zA-Z0-9_]/g, '');
                allDocData[safeId] = cleanRow;
              });
              await setDoc(doc(db, collName, 'all'), allDocData, { merge: true });
              setProgress({ step: 'Uploading Raw Data to Firestore...', current: json.length, total: json.length });
            } else {
              const BATCH_SIZE = 450;
              for (let i = 0; i < json.length; i += BATCH_SIZE) {
                const batch = writeBatch(db);
                const chunk = json.slice(i, i + BATCH_SIZE);

                chunk.forEach((row: any) => {
                  const cleanRow = JSON.parse(JSON.stringify(row));
                  const safeId = String(cleanRow['salesman_code'] || cleanRow['code'] || cleanRow['product_code'] || cleanRow['Product Code'] || cleanRow['vd30_code'] || Math.random()).replace(/[^a-zA-Z0-9_]/g, '');
                  batch.set(doc(collection(db, collName), safeId), cleanRow, { merge: true });
                });

                await batch.commit();
                setProgress({ step: 'Uploading Raw Data to Firestore...', current: Math.min(i + BATCH_SIZE, json.length), total: json.length });
              }
            }
            await setDoc(doc(db, 'settings', 'global'), { lastReferenceUpload: Date.now() }, { merge: true });
          }
          setProgress({ step: 'Completed successfully', current: 100, total: 100 });
          resolve();
        } catch (err: any) {
          reject(err);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsArrayBuffer(file);
    });
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    // 50MB limit check
    if (selectedFile.size > 50 * 1024 * 1024) {
      setError('File size exceeds the maximum limit of 50MB. Please reduce the file size and try again.');
      return;
    }

    setUploading(true);
    setSuccess(false);
    setError('');
    setProgress(null);

    try {
      await processAndUpload(selectedFile, activeCategory);
      setSuccess(true);
      setSelectedFile(null);
    } catch (err: any) {
      setError(err.message || 'An error occurred during upload.');
    } finally {
      setUploading(false);
      setProgress(null);
    }
  };

  const handleClearTransactionalData = async () => {
    if (!window.confirm("WARNING: Are you absolutely sure you want to clear ALL Transactional data? This cannot be undone!")) return;
    
    const clearGamification = window.confirm("Do you also want to clear all Gamification Medals and Points (Achievements and Historical Medals)? Click OK to clear them, or Cancel to keep them.");

    setClearingType('transactional');
    setError('');
    setSuccess(false);

    try {
      // Clear collections entirely
      const collectionsToClear = [
        'dashboard_metrics',
        'dashboard_metrics_summary',
        'customer_data',
        'weekly_commitments',
        'npd_promopack_metrics',
        'tmo_summary'
      ];

      if (clearGamification) {
        collectionsToClear.push('achievements', 'historical_medals');
      }

      for (const collName of collectionsToClear) {
        const snap = await getDocs(collection(db, collName));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 450) {
          const chunk = docs.slice(i, i + 450);
          const batch = writeBatch(db);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
      }

      await setDoc(doc(db, 'settings', 'global'), {
        lastDataUpload: Date.now()
      }, { merge: true });

      alert("All transactional data successfully cleared.");
      setSuccess(true);
    } catch (err: any) {
      console.error(err);
      setError("Failed to clear data: " + err.message);
    } finally {
      setClearingType(null);
    }
  };

  const handleClearInventoryData = async () => {
    if (!window.confirm("WARNING: Are you absolutely sure you want to clear ALL Inventory Related data? This cannot be undone!")) return;
    setClearingType('inventory');
    setError('');
    setSuccess(false);

    try {
      const collectionsToClear = [
        'warehouse_bo_data',
        'van_bo_data',
        'ageing_data',
        'trade_bo_history',
        'van_bo_history',
        'warehouse_bo_history',
        'ssr_current',
        'ssr_monthly'
      ];
      for (const collName of collectionsToClear) {
        const snap = await getDocs(collection(db, collName));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 450) {
          const chunk = docs.slice(i, i + 450);
          const batch = writeBatch(db);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
      }
      await setDoc(doc(db, 'settings', 'global'), {
        lastAgeingUpload: Date.now(),
        lastWarehouseBoUpload: Date.now(),
        lastVanBoUpload: Date.now(),
        lastSsrUpload: Date.now()
      }, { merge: true });
      alert("All Inventory data successfully cleared.");
      setSuccess(true);
    } catch (err: any) {
      console.error(err);
      setError("Failed to clear Inventory data: " + err.message);
    } finally {
      setClearingType(null);
    }
  };

  const handleClearTargetData = async () => {
    if (!window.confirm("WARNING: Are you absolutely sure you want to clear ALL Target data? This cannot be undone!")) return;
    setClearingType('targets');
    setError('');
    setSuccess(false);

    try {
      const collectionsToClear = ['salesman_targets', 'vd30_targets'];
      for (const collName of collectionsToClear) {
        const snap = await getDocs(collection(db, collName));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 450) {
          const chunk = docs.slice(i, i + 450);
          const batch = writeBatch(db);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
      }
      alert("All Target data successfully cleared.");
      setSuccess(true);
    } catch (err: any) {
      console.error(err);
      setError("Failed to clear Target data: " + err.message);
    } finally {
      setClearingType(null);
    }
  };

  const handleClearReferenceData = async () => {
    if (!window.confirm("WARNING: Are you absolutely sure you want to clear ALL Reference data? This cannot be undone!")) return;
    setClearingType('references');
    setError('');
    setSuccess(false);

    try {
      const collectionsToClear = [
        'reference_team_service',
        'reference_channels',
        'reference_vd30',
        'reference_geo',
        'reference_customer_classes',
        'npd_promopack_items',
        'reference_masterlist',
        'reference_ads',
        'reference_pricelist'
      ];
      for (const collName of collectionsToClear) {
        const snap = await getDocs(collection(db, collName));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 450) {
          const chunk = docs.slice(i, i + 450);
          const batch = writeBatch(db);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
      }
      await setDoc(doc(db, 'settings', 'global'), { lastReferenceUpload: Date.now() }, { merge: true });
      alert("All Reference data successfully cleared.");
      setSuccess(true);
    } catch (err: any) {
      console.error(err);
      setError("Failed to clear Reference data: " + err.message);
    } finally {
      setClearingType(null);
    }
  };

  const handleTabClick = (tab: string) => {
    setActiveTab(tab);
    if (tab !== 'System Settings' && tab !== 'Incentives Program' && tab !== 'UI Settings') {
      setActiveCategory(uploadGroups[tab][0]);
      setSuccess(false);
      setError('');
    }
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '40px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h2>Data Management</h2>
        <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>Update platform data, configure system settings, and manage historical archives.</p>
      </div>

      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '24px',
        overflowX: 'auto',
        paddingBottom: '8px',
        borderBottom: '1px solid var(--border)'
      }}>
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => handleTabClick(tab)}
            style={{
              padding: '10px 20px',
              backgroundColor: activeTab === tab ? 'var(--bg-panel-hover)' : 'transparent',
              color: activeTab === tab ? 'var(--accent-primary)' : 'var(--text-main)',
              border: 'none',
              borderBottom: activeTab === tab ? '2px solid var(--accent-primary)' : '2px solid transparent',
              borderRadius: '8px 8px 0 0',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s ease'
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === 'Incentives Program' ? (
        <IncentiveProgramMaker />
      ) : activeTab === 'UI Settings' ? (
        <UISettingsTab />
      ) : activeTab === 'System Settings' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* System Announcement Settings */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ marginBottom: '16px', fontSize: '16px', color: 'var(--accent-primary)' }}>System Announcement</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Broadcast a global message to all users. Leave empty to clear the announcement. Optionally, provide a URL to make the announcement clickable.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="text"
                placeholder="Type a message..."
                value={systemAnnouncement}
                onChange={e => setSystemAnnouncement(e.target.value)}
                style={{ width: '100%', padding: '12px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}
              />
              <input
                type="url"
                placeholder="Link URL (e.g., https://example.com) - Optional"
                value={systemAnnouncementLink}
                onChange={e => setSystemAnnouncementLink(e.target.value)}
                style={{ width: '100%', padding: '12px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}
              />
              <button
                onClick={handleSaveAnnouncement}
                className="btn btn-primary"
                disabled={savingAnnouncement}
                style={{ alignSelf: 'flex-start', padding: '10px 24px' }}
              >
                {savingAnnouncement ? 'Saving...' : 'Broadcast Announcement'}
              </button>
            </div>
          </div>

          {/* Snapshot Zone */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ color: 'var(--accent-primary)', fontSize: '16px', marginBottom: '8px' }}>Monthly Data Snapshot</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Create a highly compressed archive of the current month's performance and references. Managers and Admins can view this historical data later.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => setShowSnapshotModal(true)}
              disabled={!!clearingType || uploading || isSnapshotting}
              style={{ padding: '12px 24px', backgroundColor: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent-primary)', border: '1px solid var(--accent-primary)', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
            >
              <Camera size={18} /> Snapshot Current Data
            </button>
          </div>

          {/* Week Date Configuration */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ color: 'var(--accent-primary)', fontSize: '16px', marginBottom: '8px' }}>Week Date Configuration</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Define the exact start and end dates (1-31) for each week. This overrides the default 7-day math. If a week (like Week 5) is disabled or merged into Week 4, simply extend Week 4's End Date and leave Week 5 blank.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[1, 2, 3, 4, 5].map((w) => (
                <div key={w} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '80px', color: 'var(--text-main)', fontSize: '14px', fontWeight: 500 }}>Week {w}</div>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="Start (e.g. 1)"
                    value={weekMapping[w.toString()]?.start || ''}
                    onChange={(e) => setWeekMapping(prev => ({ ...prev, [w.toString()]: { ...prev[w.toString()], start: e.target.value } }))}
                    style={{ width: '120px', padding: '8px 12px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', borderRadius: '6px', color: 'white' }}
                  />
                  <span style={{ color: 'var(--text-muted)' }}>to</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="End (e.g. 7)"
                    value={weekMapping[w.toString()]?.end || ''}
                    onChange={(e) => setWeekMapping(prev => ({ ...prev, [w.toString()]: { ...prev[w.toString()], end: e.target.value } }))}
                    style={{ width: '120px', padding: '8px 12px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', borderRadius: '6px', color: 'white' }}
                  />
                </div>
              ))}
              <button
                onClick={handleSaveWeekMapping}
                className="btn btn-primary"
                disabled={savingWeekMapping}
                style={{ alignSelf: 'flex-start', padding: '10px 24px', marginTop: '8px' }}
              >
                {savingWeekMapping ? 'Saving...' : 'Save Week Mapping'}
              </button>
            </div>
          </div>

          {/* Danger Zone */}
          <div className="glass-panel" style={{ padding: '24px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
            <h3 style={{ color: 'var(--accent-danger)', fontSize: '16px', marginBottom: '8px' }}>Danger Zone</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Clearing transactional data will delete all Net Invoiced metrics, customer progress, and optionally gamification medals. This is useful for starting a fresh month. Reference data, Targets, and Inventory Data will NOT be deleted.
            </p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={handleClearTransactionalData}
                disabled={!!clearingType || uploading}
                style={{ padding: '12px 24px', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid var(--accent-danger)', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
              >
                {clearingType === 'transactional' ? <Loader2 size={18} className="animate-spin" /> : <AlertCircle size={18} />}
                {clearingType === 'transactional' ? 'Clearing Data...' : 'Clear All Transactional Data'}
              </button>

              <button
                type="button"
                className="btn"
                onClick={handleClearInventoryData}
                disabled={!!clearingType || uploading}
                style={{ padding: '12px 24px', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid var(--accent-danger)', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
              >
                {clearingType === 'inventory' ? <Loader2 size={18} className="animate-spin" /> : <AlertCircle size={18} />}
                {clearingType === 'inventory' ? 'Clearing...' : 'Clear All Inventory Related Data'}
              </button>

              <button
                type="button"
                className="btn"
                onClick={handleClearTargetData}
                disabled={!!clearingType || uploading}
                style={{ padding: '12px 24px', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid var(--accent-danger)', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
              >
                {clearingType === 'targets' ? <Loader2 size={18} className="animate-spin" /> : <AlertCircle size={18} />}
                {clearingType === 'targets' ? 'Clearing...' : 'Clear All Target Data'}
              </button>

              <button
                type="button"
                className="btn"
                onClick={handleClearReferenceData}
                disabled={!!clearingType || uploading}
                style={{ padding: '12px 24px', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid var(--accent-danger)', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
              >
                {clearingType === 'references' ? <Loader2 size={18} className="animate-spin" /> : <AlertCircle size={18} />}
                {clearingType === 'references' ? 'Clearing...' : 'Clear All Reference Data'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          {/* Categories Sub-nav */}
          <div className="glass-panel" style={{ width: '250px', flexShrink: 0, padding: '16px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {uploadGroups[activeTab]?.map(cat => (
                <button
                  key={cat}
                  onClick={() => { setActiveCategory(cat); setSuccess(false); setError(''); }}
                  className="btn"
                  style={{
                    justifyContent: 'flex-start',
                    backgroundColor: activeCategory === cat ? 'var(--bg-panel-hover)' : 'transparent',
                    color: activeCategory === cat ? 'var(--accent-primary)' : 'var(--text-main)',
                    border: activeCategory === cat ? '1px solid var(--border)' : '1px solid transparent',
                    padding: '10px 12px',
                    fontSize: '13px',
                    fontWeight: activeCategory === cat ? 600 : 500,
                    borderRadius: '8px',
                    transition: 'all 0.2s'
                  }}
                >
                  <FileSpreadsheet size={16} style={{ flexShrink: 0 }} />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cat}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Upload Area */}
          <div className="glass-panel" style={{ flex: 1, minWidth: '300px', display: 'flex', flexDirection: 'column', padding: '32px' }}>
            <h3 style={{ marginBottom: '24px', fontSize: '20px', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Upload size={24} /> Upload {activeCategory}
            </h3>

            <form onSubmit={handleUpload} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{
                flex: 1,
                border: '2px dashed var(--border)',
                borderRadius: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                padding: '60px 40px',
                backgroundColor: 'rgba(0,0,0,0.2)',
                marginBottom: '24px',
                position: 'relative',
                transition: 'border 0.3s ease',
              }}
                onDragOver={(e) => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--accent-primary)'; }}
                onDragLeave={(e) => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--border)'; }}
                onDrop={(e) => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--border)'; if (e.dataTransfer.files?.[0]) setSelectedFile(e.dataTransfer.files[0]); }}
              >
                <Upload size={48} color={selectedFile ? "var(--accent-primary)" : "var(--text-muted)"} style={{ marginBottom: '16px', transition: 'color 0.3s' }} />
                <div style={{ marginBottom: '8px', fontWeight: 600, fontSize: '15px', color: selectedFile ? 'white' : 'var(--text-main)', textAlign: 'center' }}>
                  {selectedFile ? selectedFile.name : 'Click or drag file to this area to upload'}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Strictly .xlsx files only (Max 50MB)</div>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  disabled={uploading}
                  style={{ opacity: 0, position: 'absolute', width: '100%', height: '100%', cursor: uploading ? 'not-allowed' : 'pointer', top: 0, left: 0 }}
                />
              </div>

              {activeCategory === 'Stock Status Report (SSR)' && (
                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-muted)' }}>
                    SSR Snapshot Type
                  </label>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {([
                      { id: 'BOM', label: 'BOM (Beginning of Month)' },
                      { id: 'Daily', label: 'Daily SSR' },
                      { id: 'EOM', label: 'EOM (End of Month)' }
                    ] as Array<{ id: SsrUploadTag; label: string }>).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={uploading}
                        onClick={() => setSsrTag(opt.id)}
                        style={{
                          padding: '10px 16px',
                          borderRadius: '10px',
                          border: '1px solid',
                          borderColor: ssrTag === opt.id ? 'var(--accent-primary)' : 'var(--border)',
                          backgroundColor: ssrTag === opt.id ? 'rgba(59, 130, 246, 0.2)' : 'rgba(0,0,0,0.2)',
                          color: ssrTag === opt.id ? '#fff' : 'var(--text-muted)',
                          fontSize: '13px',
                          fontWeight: ssrTag === opt.id ? 600 : 500,
                          cursor: uploading ? 'not-allowed' : 'pointer',
                          transition: 'all 0.2s'
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Accepts raw ERP SSR export (Cols A–J). Live stock overwrites a single compact doc (~35 KB); BOM/EOM and daily trend are stored in 1 monthly doc with automatic 3-month retention pruning.
                  </div>
                </div>
              )}

              {DATE_PICKER_CATEGORIES.includes(activeCategory) && (
                <div style={{ marginBottom: '24px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-muted)' }}>
                    {activeCategory === 'Net Invoiced' ? 'COB Date (Closing of Business)' : 'Report / Upload Date'}
                  </label>
                  <input
                    type="date"
                    value={cobDate}
                    onChange={(e) => setCobDate(e.target.value)}
                    disabled={uploading}
                    style={{
                      width: '100%',
                      padding: '14px',
                      background: 'rgba(0,0,0,0.2)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      color: 'white',
                      colorScheme: 'dark',
                      fontSize: '14px'
                    }}
                  />
                </div>
              )}

              {progress && (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '8px', color: 'var(--text-muted)' }}>
                    <span>{progress.step}</span>
                    <span style={{ fontWeight: 600 }}>{progress.current} / {progress.total}</span>
                  </div>
                  <div style={{ width: '100%', height: '8px', backgroundColor: 'var(--bg-dark)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', backgroundColor: 'var(--accent-primary)', width: `${(progress.current / progress.total) * 100}%`, transition: 'width 0.3s ease-out' }}></div>
                  </div>
                </div>
              )}

              {error && (
                <div style={{ padding: '16px', backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--accent-danger)', borderRadius: '10px', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--accent-danger)' }}>
                  <AlertCircle size={20} />
                  <span style={{ fontWeight: 500 }}>{error}</span>
                </div>
              )}

              {success && (
                <div style={{ padding: '16px', backgroundColor: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--accent-success)', borderRadius: '10px', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--accent-success)' }}>
                  <CheckCircle size={20} />
                  <span style={{ fontWeight: 500 }}>{activeCategory} updated successfully in Firestore!</span>
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={!selectedFile || uploading || !!clearingType} style={{ width: '100%', padding: '14px', fontSize: '15px', borderRadius: '10px' }}>
                {uploading ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
                    <Loader2 size={20} className="animate-spin" /> Processing Data...
                  </div>
                ) : 'Upload Data'}
              </button>
            </form>
          </div>
        </div>
      )}

      <Modal isOpen={showSnapshotModal} onClose={() => setShowSnapshotModal(false)} title="Create Monthly Snapshot">
        <form onSubmit={handleCreateSnapshot} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            This will package the current Dashboard Metrics, Customer Performances, and current monthly Targets/References into a historical archive.
            <br /><br />
            <strong>Note:</strong> If a snapshot for this month already exists, it will be completely overwritten with the current live data.
          </p>

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Select Month to Tag
            </label>
            <input
              type="month"
              value={snapshotMonth}
              onChange={(e) => setSnapshotMonth(e.target.value)}
              disabled={isSnapshotting}
              style={{
                width: '100%',
                padding: '12px',
                background: 'rgba(0,0,0,0.2)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                color: 'white',
                colorScheme: 'dark'
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
            <button type="button" onClick={() => setShowSnapshotModal(false)} disabled={isSnapshotting} className="btn" style={{ flex: 1, justifyContent: 'center' }}>
              Cancel
            </button>
            <button type="submit" disabled={isSnapshotting || !snapshotMonth} className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
              {isSnapshotting ? <Loader2 size={18} className="animate-spin" /> : 'Confirm Snapshot'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default DataManagement;
