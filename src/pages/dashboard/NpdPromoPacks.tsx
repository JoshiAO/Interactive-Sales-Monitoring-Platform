import React, { useState, useMemo } from 'react';
import { BarChart3, Package, Sparkles, Gift, Tag, Boxes, Download } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useUI } from '../../contexts/UIContext';
import { useTeams } from '../../hooks/useTeams';
import { useTmoData } from '../../hooks/useTmoData';
import { useSsrData } from '../../hooks/useSsrData';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { TmoOverviewTab } from '../../components/tmo/TmoOverviewTab';
import { TmoPillarReport } from '../../components/tmo/TmoPillarReport';
import { StockStatusTab } from '../../components/tmo/StockStatusTab';
import { exportTmoReportToExcel } from '../../utils/exportTmoExcel';

type TmoTab = 'overview' | 'promo' | 'npd' | 'tradedeals' | 'priceoff' | 'ssr';

const NpdPromoPacks: React.FC = () => {
  const { role, selectedMonth } = useAuth();
  const { canAccess } = useUI();
  const availableTeams = useTeams();

  const [activeTab, setActiveTab] = useState<TmoTab>('overview');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedTeam, setSelectedTeam] = useState<string>('all');

  const isExecutive = role === 'admin' || role === 'manager';
  const hideValuation = role === 'salesman';
  const showHierarchyViews = role !== 'salesman';
  const canViewSsr = canAccess('tmo_ssr', role || '', false);

  const {
    loading: tmoLoading,
    items,
    allAnalytics,
    promoAnalytics,
    npdAnalytics,
    tradeDealAnalytics,
    priceOffAnalytics,
    availableBranches,
    cmlUniverse,
    dailyNetInvoiced,
    dailyNetInvoicedAll,
    dailyNetInvByBranch,
    cobDate,
    activeMonthKey
  } = useTmoData(selectedBranch, selectedTeam);

  const {
    loading: ssrLoading,
    rows: rawSsrRows,
    dailyTrend,
    dailyByBranch: ssrDailyByBranch,
    ssrDate,
    ssrLastTag,
    bomDate,
    eomDate,
    availTotalDays,
    lockedBranch
  } = useSsrData(activeMonthKey);

  // Filter SSR rows by global branch slicer when Admin/Manager selects a branch
  const scopedSsrRows = useMemo(() => {
    if (selectedBranch === 'all' || lockedBranch) return rawSsrRows;
    return rawSsrRows.filter(r => r.branch === selectedBranch);
  }, [rawSsrRows, selectedBranch, lockedBranch]);

  // Scoped SSR index by product_code for pillar Sell-Through bars
  const scopedSsrByProduct = useMemo(() => {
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
    }> = {};

    scopedSsrRows.forEach(r => {
      if (!map[r.product_code]) {
        map[r.product_code] = {
          onHandCs: 0, onHandPc: 0, allocCs: 0, allocPc: 0, totalCs: 0, totalValue: 0,
          bomTotalCs: 0, hasBom: false, eomTotalCs: 0, hasEom: false,
          availPct: null, minDaysToGo: null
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
    });
    return map;
  }, [scopedSsrRows]);

  // Map of "BRANCH:PRODUCT_CODE" -> MTD Sold Volume (CS) for SSR reconciliation & zero-movement alerts
  const soldByBranchSku = useMemo(() => {
    const map: Record<string, number> = {};
    items.forEach(it => {
      it.salesmen.forEach(sm => {
        const key = `${sm.branch}:${it.product_code}`;
        map[key] = (map[key] || 0) + (sm.volume || 0);
      });
    });
    return map;
  }, [items]);

  const handleExport = () => {
    exportTmoReportToExcel({
      allAnalytics,
      promoAnalytics,
      npdAnalytics,
      tradeDealAnalytics,
      priceOffAnalytics,
      ssrRows: scopedSsrRows,
      ssrByProduct: scopedSsrByProduct,
      soldByBranchSku,
      includeSsr: canViewSsr,
      hideValuation,
      monthLabel: selectedMonth && selectedMonth !== 'current' ? selectedMonth : activeMonthKey,
      branchLabel: lockedBranch || (selectedBranch === 'all' ? 'All Branches' : selectedBranch),
      teamLabel: selectedTeam === 'all' ? 'All Teams' : selectedTeam
    });
  };

  const tabs: Array<{ id: TmoTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: <BarChart3 size={15} /> },
    { id: 'promo', label: 'Promo Packs', icon: <Package size={15} />, badge: promoAnalytics.totals.activeItems },
    { id: 'npd', label: 'New Products', icon: <Sparkles size={15} />, badge: npdAnalytics.totals.activeItems },
    { id: 'tradedeals', label: 'Trade Deals', icon: <Gift size={15} />, badge: tradeDealAnalytics.totals.activeItems },
    { id: 'priceoff', label: 'Price Off', icon: <Tag size={15} />, badge: priceOffAnalytics.totals.activeItems },
    ...(canViewSsr ? [{ id: 'ssr' as TmoTab, label: 'Stock Status (SSR)', icon: <Boxes size={15} />, badge: scopedSsrRows.length }] : [])
  ];

  const effectiveTab: TmoTab = activeTab === 'ssr' && !canViewSsr ? 'overview' : activeTab;

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '32px' }}>
      {/* Header & Global Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h2 style={{ margin: 0 }}>Trade Marketing BI</h2>
          <p style={{ color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0, fontSize: '13.5px' }}>
            Promo Packs, New Products (NPD), Trade Deals, Price Off &amp; Branch Stock Status (SSR)
          </p>
        </div>

        <button
          onClick={handleExport}
          disabled={tmoLoading}
          className="btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '9px 16px', fontSize: '13px' }}
        >
          <Download size={15} /> Export TMO Report (.xlsx)
        </button>
      </div>

      {/* Global Branch & Team Slicers (Admin / Manager) */}
      {isExecutive && (
        <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Branch:</span>
            <button
              onClick={() => setSelectedBranch('all')}
              style={{
                padding: '4px 12px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer',
                border: '1px solid', borderColor: selectedBranch === 'all' ? 'var(--accent-primary)' : 'var(--border)',
                background: selectedBranch === 'all' ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
                color: selectedBranch === 'all' ? '#fff' : 'var(--text-muted)', fontWeight: selectedBranch === 'all' ? 600 : 400
              }}
            >
              All Branches
            </button>
            {availableBranches.map(b => (
              <button
                key={b}
                onClick={() => setSelectedBranch(b)}
                style={{
                  padding: '4px 12px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer',
                  border: '1px solid', borderColor: selectedBranch === b ? 'var(--accent-primary)' : 'var(--border)',
                  background: selectedBranch === b ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
                  color: selectedBranch === b ? '#fff' : 'var(--text-muted)', fontWeight: selectedBranch === b ? 600 : 400
                }}
              >
                {b}
              </button>
            ))}
          </div>

          {availableTeams.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Team:</span>
              {availableTeams.map(t => (
                <button
                  key={t}
                  onClick={() => setSelectedTeam(prev => prev === t ? 'all' : t)}
                  style={{
                    padding: '4px 11px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer',
                    border: '1px solid', borderColor: selectedTeam === t ? 'var(--accent-primary)' : 'var(--border)',
                    background: selectedTeam === t ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
                    color: selectedTeam === t ? '#fff' : 'var(--text-muted)', fontWeight: selectedTeam === t ? 600 : 400
                  }}
                >
                  {t}
                </button>
              ))}
              {selectedTeam !== 'all' && (
                <button
                  onClick={() => setSelectedTeam('all')}
                  style={{
                    padding: '4px 10px', borderRadius: '16px', border: 'none',
                    background: 'rgba(239,68,68,0.12)', color: 'var(--accent-danger)',
                    fontSize: '12px', cursor: 'pointer'
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5-Tab Bar */}
      <div style={{
        display: 'flex',
        gap: '6px',
        marginBottom: '20px',
        overflowX: 'auto',
        paddingBottom: '6px',
        borderBottom: '1px solid var(--border)'
      }}>
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '7px',
              padding: '10px 16px',
              backgroundColor: effectiveTab === t.id ? 'var(--bg-panel-hover)' : 'transparent',
              color: effectiveTab === t.id ? 'var(--accent-primary)' : 'var(--text-main)',
              border: 'none',
              borderBottom: effectiveTab === t.id ? '2px solid var(--accent-primary)' : '2px solid transparent',
              borderRadius: '8px 8px 0 0',
              fontWeight: effectiveTab === t.id ? 600 : 500,
              fontSize: '13.5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s'
            }}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span style={{
                padding: '1px 7px', borderRadius: '10px', fontSize: '11px',
                background: effectiveTab === t.id ? 'rgba(59,130,246,0.22)' : 'rgba(255,255,255,0.08)',
                color: effectiveTab === t.id ? 'var(--accent-primary)' : 'var(--text-muted)'
              }}>
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tmoLoading || (effectiveTab === 'ssr' && ssrLoading) ? (
        <PageSkeleton />
      ) : (
        <>
          {effectiveTab === 'overview' && (
            <TmoOverviewTab
              allAnalytics={allAnalytics}
              promoAnalytics={promoAnalytics}
              npdAnalytics={npdAnalytics}
              tradeDealAnalytics={tradeDealAnalytics}
              priceOffAnalytics={priceOffAnalytics}
              cmlUniverse={cmlUniverse}
              ssrRows={scopedSsrRows}
              dailyTrend={dailyTrend}
              ssrDailyByBranch={ssrDailyByBranch}
              dailyNetInvoiced={dailyNetInvoiced}
              dailyNetInvoicedAll={dailyNetInvoicedAll}
              dailyNetInvByBranch={dailyNetInvByBranch}
              selectedBranch={lockedBranch || selectedBranch}
              soldByBranchSku={soldByBranchSku}
              hideValuation={hideValuation}
              canViewSsr={canViewSsr}
              onJumpToTab={setActiveTab}
            />
          )}

          {effectiveTab === 'promo' && (
            <TmoPillarReport
              pillar="PROMOPACK"
              title="Promo Packs & Bundles Report"
              valueLabel="Value (STT)"
              accentColor="#fb923c"
              analytics={promoAnalytics}
              cmlUniverse={cmlUniverse}
              ssrByProduct={scopedSsrByProduct}
              cobDate={cobDate}
              hideValuation={hideValuation}
              showHierarchyViews={showHierarchyViews}
            />
          )}

          {effectiveTab === 'npd' && (
            <TmoPillarReport
              pillar="NPD"
              title="New Products (NPD) Report"
              valueLabel="Value (STT)"
              accentColor="#10b981"
              analytics={npdAnalytics}
              cmlUniverse={cmlUniverse}
              ssrByProduct={scopedSsrByProduct}
              cobDate={cobDate}
              hideValuation={hideValuation}
              showHierarchyViews={showHierarchyViews}
            />
          )}

          {effectiveTab === 'tradedeals' && (
            <TmoPillarReport
              pillar="TRADEDEALS"
              title="Trade Deals Report (Free Goods)"
              valueLabel="Free Goods Value"
              accentColor="#a855f7"
              analytics={tradeDealAnalytics}
              cmlUniverse={cmlUniverse}
              ssrByProduct={scopedSsrByProduct}
              cobDate={cobDate}
              hideValuation={hideValuation}
              showHierarchyViews={showHierarchyViews}
            />
          )}

          {effectiveTab === 'priceoff' && (
            <TmoPillarReport
              pillar="PRICEOFF"
              title="Price Off Report"
              valueLabel="Value (STT)"
              accentColor="#06b6d4"
              analytics={priceOffAnalytics}
              cmlUniverse={cmlUniverse}
              ssrByProduct={scopedSsrByProduct}
              cobDate={cobDate}
              hideValuation={hideValuation}
              showHierarchyViews={showHierarchyViews}
            />
          )}

          {effectiveTab === 'ssr' && canViewSsr && (
            <StockStatusTab
              rows={scopedSsrRows}
              soldByBranchSku={soldByBranchSku}
              ssrDate={ssrDate}
              ssrLastTag={ssrLastTag}
              bomDate={bomDate}
              eomDate={eomDate}
              availTotalDays={availTotalDays}
              lockedBranch={lockedBranch}
              hideValuation={hideValuation}
              globalBranch={selectedBranch}
            />
          )}
        </>
      )}
    </div>
  );
};

export default NpdPromoPacks;
