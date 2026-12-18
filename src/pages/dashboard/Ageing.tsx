import React, { useState, useMemo } from 'react';
import { Search, Loader2, ChevronUp, ChevronDown, ChevronsUpDown, Edit2, Trash2, Plus, Upload, X, Download, Settings, MessageSquareText, History, Check, RotateCcw, AlertTriangle } from 'lucide-react';
import { useAgeingData, useAgeingOptions, appendQtyHistory, type AgeingRow } from '../../hooks/useAgeingData';
import { useAuth } from '../../contexts/AuthContext';
import AgeingItemModal from '../../components/ageing/AgeingItemModal';
import { AgeingOptionsModal } from '../../components/ageing/AgeingOptionsModal';
import { AgeingRemarksModal } from '../../components/ageing/AgeingRemarksModal';
import { AgeingHistoryModal } from '../../components/ageing/AgeingHistoryModal';
import { collection, writeBatch, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { exportAgeingToExcel } from '../../utils/exportAgeingExcel';

type SortKey = keyof AgeingRow | '';
type SortDir = 'asc' | 'desc' | 'none';

const COLUMNS: Array<{ key: keyof AgeingRow; label: string; align?: 'right' }> = [
  { key: 'branch', label: 'Branch' },
  { key: 'category', label: 'Category' },
  { key: 'item_code', label: 'Item Code' },
  { key: 'item_description', label: 'Description' },
  { key: 'ads', label: 'ADS', align: 'right' },
  { key: 'production_date', label: 'Prod. Date' },
  { key: 'expiry_date', label: 'Expiry Date' },
  { key: 'qty', label: 'Qty', align: 'right' },
  { key: 'uom', label: 'UOM' },
  { key: 'days_to_go', label: 'Days to Go (-5d)' , align: 'right' },
  { key: 'idl', label: 'IDL', align: 'right' },
  { key: 'timestamp', label: 'Timestamp' },
  { key: 'stock_source', label: 'Source' },
  { key: 'status', label: 'Status' },
  { key: 'remarks', label: 'Remarks' }
];

const PAGE_SIZE = 50;

const Ageing: React.FC = () => {
  const { role, name, currentUser, branch: userBranch } = useAuth();
  const { loading, rows, reportDate, refresh } = useAgeingData();
  const { options: ageingOptions } = useAgeingOptions();
  const normalizedUserBranch = (userBranch || '').trim().toUpperCase();
  const isWarehouseSupervisor = role === 'warehouse_supervisor';
  const matchesUserBranch = (rowBranch?: string) =>
    normalizedUserBranch.length > 0 && (rowBranch || '').trim().toUpperCase() === normalizedUserBranch;
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [pendingDeleteOnly, setPendingDeleteOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('');
  const [sortDir, setSortDir] = useState<SortDir>('none');
  const [page, setPage] = useState(1);

  // Local Edits State
  const [localRows, setLocalRows] = useState<AgeingRow[]>([]);
  const [hasEdits, setHasEdits] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{row: AgeingRow, originalIndex: number} | null>(null);
  const [isOptionsModalOpen, setIsOptionsModalOpen] = useState(false);
  const [remarksModalTarget, setRemarksModalTarget] = useState<{ row: AgeingRow; originalIndex: number } | null>(null);
  const [historyModalRow, setHistoryModalRow] = useState<AgeingRow | null>(null);

  const statusColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    ageingOptions.statuses.forEach(s => {
      map[s.label] = s.color;
    });
    return map;
  }, [ageingOptions.statuses]);

  React.useEffect(() => {
    if (!hasEdits) {
      setLocalRows(rows);
    }
  }, [rows, hasEdits]);

  const scopedRows = useMemo(() => {
    if (!isWarehouseSupervisor) return localRows;
    if (!normalizedUserBranch) return [];
    return localRows.filter(r => (r.branch || '').trim().toUpperCase() === normalizedUserBranch);
  }, [localRows, isWarehouseSupervisor, normalizedUserBranch]);

  const branches = useMemo(() =>
    Array.from(new Set(scopedRows.map(r => r.branch).filter(Boolean))).sort(), [scopedRows]);
  const categories = useMemo(() =>
    Array.from(new Set(scopedRows.map(r => r.category).filter(Boolean))).sort(), [scopedRows]);
  const itemCategoryMap = useMemo(() => {
    const map: Record<string, string> = {};
    localRows.forEach(r => {
      if (r.item_code && r.category) {
        map[r.item_code] = r.category;
      }
    });
    return map;
  }, [localRows]);

  const pendingDeleteCount = useMemo(
    () => scopedRows.filter(r => r.pending_delete).length,
    [scopedRows]
  );

  const filtered = useMemo(() => {
    // Map with original index so we can accurately edit/delete
    let result = localRows.map((row, index) => ({ row, index })).filter(({ row: r }) => {
      if (isWarehouseSupervisor && (!normalizedUserBranch || (r.branch || '').trim().toUpperCase() !== normalizedUserBranch)) {
        return false;
      }
      if (pendingDeleteOnly && !r.pending_delete) return false;
      const matchSearch =
        r.item_code?.toLowerCase().includes(search.toLowerCase()) ||
        r.item_description?.toLowerCase().includes(search.toLowerCase());
      const matchBranch = isWarehouseSupervisor || branchFilter === 'all' || r.branch === branchFilter;
      const matchCategory = categoryFilter === 'all' || r.category === categoryFilter;
      return matchSearch && matchBranch && matchCategory;
    });

    if (sortKey && sortDir !== 'none') {
      result = [...result].sort((aObj, bObj) => {
        const av = aObj.row[sortKey as keyof AgeingRow];
        const bv = bObj.row[sortKey as keyof AgeingRow];
        let cmp = 0;

        if (sortKey === 'days_to_go') {
          const aVal = av === 'Expired' ? -1 : Number(av);
          const bVal = bv === 'Expired' ? -1 : Number(bv);
          cmp = aVal - bVal;
        } else if (typeof av === 'number' && typeof bv === 'number') {
          cmp = av - bv;
        } else {
          cmp = String(av || '').localeCompare(String(bv || ''));
        }
        
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return result;
  }, [localRows, isWarehouseSupervisor, normalizedUserBranch, search, branchFilter, categoryFilter, pendingDeleteOnly, sortKey, sortDir]);

  const paged = useMemo(() => filtered.slice(0, page * PAGE_SIZE), [filtered, page]);

  const handleSort = (key: keyof AgeingRow) => {
    if (sortKey !== key) { setSortKey(key); setSortDir('asc'); }
    else if (sortDir === 'asc') setSortDir('desc');
    else if (sortDir === 'desc') { setSortKey(''); setSortDir('none'); }
  };

  const SortIcon: React.FC<{ col: keyof AgeingRow }> = ({ col }) => {
    if (sortKey !== col) return <ChevronsUpDown size={12} style={{ marginLeft: '4px', opacity: 0.3 }} />;
    return sortDir === 'asc'
      ? <ChevronUp size={12} style={{ marginLeft: '4px', color: 'var(--accent-primary)' }} />
      : <ChevronDown size={12} style={{ marginLeft: '4px', color: 'var(--accent-primary)' }} />;
  };

  const SlicerRow: React.FC<{ options: string[], selected: string, onSelect: (val: string) => void, label: string }> = ({ options, selected, onSelect, label }) => (
    <div className="hide-scrollbar" style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '8px', width: '100%', alignItems: 'center' }}>
      <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap', marginRight: '4px' }}>
        {label}:
      </span>
      {selected !== 'all' && (
        <>
          <button
            onClick={() => onSelect('all')}
            style={{
              padding: '6px 14px', borderRadius: '16px', border: 'none', whiteSpace: 'nowrap',
              backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)',
              fontSize: '12px', cursor: 'pointer', flexShrink: 0
            }}
          >
            Clear
          </button>
          <div style={{ width: '1px', backgroundColor: 'var(--border)', margin: '0 4px', flexShrink: 0, height: '24px' }} />
        </>
      )}
      {options.map(o => (
        <button
          key={o}
          onClick={() => onSelect(o)}
          style={{
            padding: '6px 14px', borderRadius: '16px', border: '1px solid', whiteSpace: 'nowrap',
            borderColor: selected === o ? 'var(--accent-primary)' : 'var(--border)',
            backgroundColor: selected === o ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
            color: selected === o ? '#fff' : 'var(--text-muted)',
            fontSize: '12px', cursor: 'pointer', transition: 'all 0.2s', flexShrink: 0
          }}
        >
          {o}
        </button>
      ))}
    </div>
  );

  const handleDelete = (index: number) => {
    if (isWarehouseSupervisor && !matchesUserBranch(localRows[index]?.branch)) return;
    if (role === 'admin') {
      const newRows = [...localRows];
      newRows.splice(index, 1);
      setLocalRows(newRows);
      setHasEdits(true);
      return;
    }
    // Warehouse Supervisor: flag item for Admin deletion approval instead of deleting
    const todayStr = new Date().toISOString().split('T')[0];
    const requester = name || currentUser?.email || 'Warehouse Supervisor';
    setLocalRows(prev => prev.map((r, i) =>
      i === index
        ? {
            ...r,
            pending_delete: true,
            delete_requested_by: requester,
            delete_requested_at: todayStr,
            _is_new_or_edited: true
          }
        : r
    ));
    setHasEdits(true);
  };

  const handleCancelOrRejectDelete = (index: number) => {
    if (isWarehouseSupervisor && !matchesUserBranch(localRows[index]?.branch)) return;
    setLocalRows(prev => prev.map((r, i) =>
      i === index
        ? {
            ...r,
            pending_delete: false,
            delete_requested_by: '',
            delete_requested_at: '',
            _is_new_or_edited: true
          }
        : r
    ));
    setHasEdits(true);
  };

  const handleApproveAllDeletions = () => {
    if (role !== 'admin' || pendingDeleteCount === 0) return;
    if (!window.confirm(`Approve permanent deletion of ${pendingDeleteCount} flagged ageing item(s)? Remember to click "Upload Edits" to save.`)) return;
    setLocalRows(prev => prev.filter(r => !r.pending_delete));
    setPendingDeleteOnly(false);
    setHasEdits(true);
  };

  const handleInlineFieldChange = (originalIndex: number, field: 'stock_source' | 'status' | 'remarks', value: string) => {
    if (isWarehouseSupervisor && !matchesUserBranch(localRows[originalIndex]?.branch)) return;
    setLocalRows(prev => prev.map((r, i) =>
      i === originalIndex ? { ...r, [field]: value, _is_new_or_edited: true } : r
    ));
    setHasEdits(true);
  };

  const handleSaveModal = (item: AgeingRow) => {
    if (isWarehouseSupervisor && !normalizedUserBranch) return;
    const newRows = [...localRows];
    // Use the current date if the item is edited, while preserving stock_source, status, remarks & qty_history
    const todayStr = new Date().toISOString().split('T')[0];
    const existing = editingItem ? newRows[editingItem.originalIndex] : null;
    if (isWarehouseSupervisor && existing && !matchesUserBranch(existing.branch)) return;
    const nextHistory = appendQtyHistory(
      existing?.qty_history,
      existing ? { date: existing.timestamp, qty: existing.qty, uom: existing.uom, source: existing.source } : null,
      todayStr,
      Number(item.qty) || 0,
      item.uom || '',
      'M'
    );
    const editedItem = {
      ...item,
      branch: isWarehouseSupervisor ? normalizedUserBranch : item.branch,
      stock_source: item.stock_source ?? existing?.stock_source ?? '',
      status: item.status ?? existing?.status ?? '',
      remarks: item.remarks ?? existing?.remarks ?? '',
      qty_history: nextHistory,
      pending_delete: existing?.pending_delete ?? false,
      delete_requested_by: existing?.delete_requested_by ?? '',
      delete_requested_at: existing?.delete_requested_at ?? '',
      timestamp: todayStr,
      source: 'Manual',
      _is_new_or_edited: true
    };
    if (editingItem) {
      newRows[editingItem.originalIndex] = editedItem;
    } else {
      newRows.push(editedItem); // Add to bottom
    }
    setLocalRows(newRows);
    setHasEdits(true);
    setIsModalOpen(false);
    setEditingItem(null);
  };

  const handleUploadEdits = async () => {
    if (!hasEdits) return;
    if (isWarehouseSupervisor && !normalizedUserBranch) return;
    setUploading(true);
    try {
      const snapshot = await getDocs(collection(db, 'ageing_data'));

      let rowsToSave: AgeingRow[];
      if (isWarehouseSupervisor && normalizedUserBranch) {
        // Re-read the latest rows from Firestore so other branches' data/concurrent edits are never overwritten
        const freshRows: AgeingRow[] = [];
        const sortedDocs = [...snapshot.docs].sort((a, b) => {
          const aIdx = parseInt(a.id.replace('chunk_', ''), 10);
          const bIdx = parseInt(b.id.replace('chunk_', ''), 10);
          return (isNaN(aIdx) ? 0 : aIdx) - (isNaN(bIdx) ? 0 : bIdx);
        });
        sortedDocs.forEach(d => {
          const data = d.data();
          if (data.rows) {
            try {
              const parsed = JSON.parse(data.rows);
              if (Array.isArray(parsed)) freshRows.push(...parsed);
            } catch {
              // ignore malformed chunk
            }
          }
        });

        const editedBranchRows = localRows
          .filter(r => matchesUserBranch(r.branch))
          .map(({ _is_new_or_edited, ...rest }) => ({
            ...rest,
            branch: normalizedUserBranch
          }));

        // Preserve non-matching branch rows in place and append any newly added items for this branch at the bottom
        const merged: AgeingRow[] = [];
        let branchCursor = 0;
        freshRows.forEach(row => {
          if (matchesUserBranch(row.branch)) {
            if (branchCursor < editedBranchRows.length) {
              merged.push(editedBranchRows[branchCursor++]);
            }
          } else {
            merged.push(row);
          }
        });
        while (branchCursor < editedBranchRows.length) {
          merged.push(editedBranchRows[branchCursor++]);
        }
        rowsToSave = merged;
      } else {
        rowsToSave = localRows.map(({ _is_new_or_edited, ...rest }) => rest);
      }

      const batch = writeBatch(db);
      snapshot.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();

      const CHUNK_SIZE = 2000;
      for (let i = 0; i < rowsToSave.length; i += CHUNK_SIZE) {
        const chunk = rowsToSave.slice(i, i + CHUNK_SIZE);
        const chunkIndex = Math.floor(i / CHUNK_SIZE);
        await setDoc(doc(collection(db, 'ageing_data'), `chunk_${chunkIndex}`), { rows: JSON.stringify(chunk) });
      }
      await setDoc(doc(db, 'settings', 'global'), { lastAgeingUpload: Date.now() }, { merge: true });
      await refresh();
      setHasEdits(false);
      alert('Edits uploaded successfully.');
    } catch (err) {
      console.error('Error uploading ageing edits:', err);
      alert('Failed to upload edits.');
    } finally {
      setUploading(false);
    }
  };

  const handleExport = () => {
    const activeCol = COLUMNS.find(c => c.key === sortKey);
    const sortLabel = activeCol && sortDir !== 'none'
      ? `${activeCol.label} (${sortDir === 'asc' ? 'Asc' : 'Desc'})`
      : undefined;

    exportAgeingToExcel({
      rows: filtered.map(f => f.row),
      reportDate,
      branchFilter: isWarehouseSupervisor ? (normalizedUserBranch || 'Unassigned') : branchFilter,
      categoryFilter,
      search,
      sortLabel,
      statusColorMap,
      sourceOptions: ageingOptions.sources,
      statusOptions: ageingOptions.statuses.map(s => s.label)
    });
  };

  const canEdit = role === 'admin' || (isWarehouseSupervisor && normalizedUserBranch.length > 0);

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2>Ageing Report</h2>
            {isWarehouseSupervisor && (
              <span style={{
                fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '12px',
                background: normalizedUserBranch ? 'rgba(59, 130, 246, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                color: normalizedUserBranch ? 'var(--accent-primary)' : '#f87171',
                border: `1px solid ${normalizedUserBranch ? 'rgba(59, 130, 246, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`
              }}>
                {normalizedUserBranch ? `Branch: ${normalizedUserBranch}` : 'No Branch Assigned'}
              </span>
            )}
          </div>
          {reportDate && (
            <p style={{ marginTop: '6px', fontSize: '14px', color: 'var(--text-muted)' }}>
              Report Date:{' '}
              <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>{reportDate}</span>
            </p>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '6px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span>Showing <strong style={{ color: 'var(--text-main)' }}>{filtered.length.toLocaleString()}</strong> rows</span>
            <button onClick={handleExport} style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', padding: '2px' }} title="Export filtered & sorted rows to Excel">
              <Download size={14} />
            </button>
            {role === 'admin' && (
              <button
                onClick={() => setIsOptionsModalOpen(true)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                title="Configure Source & Status Dropdown Options"
              >
                <Settings size={14} />
              </button>
            )}
          </div>
          {hasEdits && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setLocalRows(rows); setHasEdits(false); }} className="btn" style={{ padding: '6px 12px', fontSize: '12px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid var(--accent-danger)' }}>
                <X size={14} style={{ marginRight: '4px' }} /> Revert Edits
              </button>
              <button onClick={handleUploadEdits} disabled={uploading} className="btn" style={{ padding: '6px 12px', fontSize: '12px', background: 'var(--accent-primary)', color: 'white', border: 'none' }}>
                {uploading ? <Loader2 size={14} className="animate-spin" style={{ marginRight: '4px' }} /> : <Upload size={14} style={{ marginRight: '4px' }} />}
                Upload Edits
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters & Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '250px', maxWidth: '400px' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search by item code or description..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              style={{
                width: '100%', padding: '10px 12px 10px 36px', boxSizing: 'border-box',
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)',
                borderRadius: '8px', color: 'white', fontSize: '14px'
              }}
            />
          </div>
          {canEdit && (
            <button 
              onClick={() => { setEditingItem(null); setIsModalOpen(true); }}
              className="btn btn-primary" 
              style={{ padding: '10px 16px' }}
            >
              <Plus size={16} style={{ marginRight: '6px' }} /> Add Item
            </button>
          )}
        </div>
        
        {!isWarehouseSupervisor && branches.length > 0 && (
          <SlicerRow options={branches} selected={branchFilter} onSelect={v => { setBranchFilter(v); setPage(1); }} label="Branches" />
        )}
        {categories.length > 0 && (
          <SlicerRow options={categories} selected={categoryFilter} onSelect={v => { setCategoryFilter(v); setPage(1); }} label="Categories" />
        )}

        {/* Pending Deletions Banner */}
        {canEdit && pendingDeleteCount > 0 && (
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.38)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#fca5a5' }}>
              <AlertTriangle size={16} color="#ef4444" />
              <span>
                <strong style={{ color: '#fff' }}>{pendingDeleteCount}</strong> ageing {pendingDeleteCount === 1 ? 'item' : 'items'} flagged for deletion
                {role === 'admin' ? ' — review and approve or reject below.' : ' — awaiting Admin approval.'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => { setPendingDeleteOnly(prev => !prev); setPage(1); }}
                style={{
                  padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                  border: '1px solid rgba(239, 68, 68, 0.5)',
                  background: pendingDeleteOnly ? '#ef4444' : 'rgba(239, 68, 68, 0.15)',
                  color: '#fff'
                }}
              >
                {pendingDeleteOnly ? 'Show All Items' : `Show Flagged (${pendingDeleteCount})`}
              </button>
              {role === 'admin' && (
                <button
                  type="button"
                  onClick={handleApproveAllDeletions}
                  style={{
                    padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                    border: 'none', background: '#10b981', color: '#fff',
                    display: 'inline-flex', alignItems: 'center', gap: '5px'
                  }}
                >
                  <Check size={14} /> Approve All Deletions
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      {loading ? <PageSkeleton /> : (
        <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', background: 'rgba(0,0,0,0.3)' }}>
                  {COLUMNS.map(col => (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      style={{
                        padding: '12px 14px',
                        textAlign: col.align || 'left',
                        color: sortKey === col.key ? 'var(--accent-primary)' : 'var(--text-muted)',
                        fontWeight: 600, cursor: 'pointer', userSelect: 'none',
                        whiteSpace: 'nowrap', position: 'sticky', top: 0,
                        background: 'rgba(15, 23, 42, 0.95)'
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                        {col.label}<SortIcon col={col.key} />
                      </span>
                    </th>
                  ))}
                  {canEdit && <th style={{ padding: '12px 14px', textAlign: 'right', position: 'sticky', top: 0, background: 'rgba(15, 23, 42, 0.95)' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {paged.map(({row, index}) => (
                  <tr
                    key={index}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                      backgroundColor: row.pending_delete
                        ? 'rgba(239, 68, 68, 0.14)'
                        : row._is_new_or_edited
                          ? 'rgba(59, 130, 246, 0.1)'
                          : index % 2 === 0
                            ? 'transparent'
                            : 'rgba(255,255,255,0.02)',
                      transition: 'background 0.15s',
                      boxShadow: row.pending_delete
                        ? 'inset 4px 0 0 #ef4444'
                        : row._is_new_or_edited
                          ? 'inset 4px 0 0 var(--accent-primary)'
                          : 'none'
                    }}
                    title={
                      row.pending_delete
                        ? `Deletion requested${row.delete_requested_by ? ` by ${row.delete_requested_by}` : ''}${row.delete_requested_at ? ` on ${row.delete_requested_at}` : ''}`
                        : row._is_new_or_edited
                          ? 'Pending Upload'
                          : ''
                    }
                  >
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>{row.branch}</td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>{row.category}</td>
                    <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: '12px' }}>{row.item_code}</td>
                    <td style={{ padding: '10px 14px', maxWidth: '240px' }}>
                      <div>{row.item_description}</div>
                      {row.pending_delete && (
                        <div style={{ marginTop: '4px', display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '8px',
                            background: 'rgba(239, 68, 68, 0.22)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.45)',
                            letterSpacing: '0.03em'
                          }}>
                            PENDING DELETE
                          </span>
                          {row.delete_requested_by && (
                            <span style={{ fontSize: '10.5px', color: '#fca5a5' }}>
                              by {row.delete_requested_by}{row.delete_requested_at ? ` · ${row.delete_requested_at}` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}>{row.ads.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>{row.production_date}</td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: row.days_to_go === 'Expired' ? 'var(--accent-danger)' : (row.days_to_go as number) <= 30 ? 'var(--accent-danger)' : (row.days_to_go as number) <= 60 ? '#fb923c' : 'inherit' }}>
                      {row.expiry_date}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {(() => {
                        const hist = Array.isArray(row.qty_history) ? row.qty_history : [];
                        const hasDelta = hist.length >= 2;
                        const delta = hasDelta ? (Number(hist[hist.length - 1][1]) - Number(hist[hist.length - 2][1])) : null;
                        return (
                          <button
                            type="button"
                            onClick={() => setHistoryModalRow(row)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: '3px 6px',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              color: 'var(--text-main)',
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums'
                            }}
                            title="Click to view quantity movement history"
                          >
                            <span>{row.qty.toLocaleString()}</span>
                            {delta !== null && (
                              <span style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: '8px',
                                background: delta < 0 ? 'rgba(16, 185, 129, 0.16)' : delta > 0 ? 'rgba(245, 158, 11, 0.18)' : 'rgba(255, 255, 255, 0.06)',
                                color: delta < 0 ? '#34d399' : delta > 0 ? '#fbbf24' : 'var(--text-muted)'
                              }}>
                                {delta < 0 ? `↓${delta}` : delta > 0 ? `↑+${delta}` : '=0'}
                              </span>
                            )}
                            <History size={12} style={{ opacity: hasDelta ? 0.8 : 0.35, color: hasDelta ? 'var(--accent-primary)' : 'var(--text-muted)' }} />
                          </button>
                        );
                      })()}
                    </td>
                    <td style={{ padding: '10px 14px' }}>{row.uom}</td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: row.days_to_go === 'Expired' ? 'var(--accent-danger)' : (row.days_to_go as number) <= 30 ? '#fb923c' : 'var(--accent-success)' }}>
                      {row.days_to_go}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                      {typeof row.idl === 'number' ? row.idl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : !isNaN(parseFloat(String(row.idl))) ? parseFloat(String(row.idl)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : row.idl}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{row.timestamp || '-'}</span>
                        {row.source && (
                          <span style={{ 
                            fontSize: '9px', 
                            padding: '2px 6px', 
                            borderRadius: '12px', 
                            background: row.source === 'System' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                            color: row.source === 'System' ? '#10b981' : '#f59e0b',
                            textTransform: 'uppercase',
                            fontWeight: 600
                          }}>
                            {row.source}
                          </span>
                        )}
                      </div>
                    </td>
                    {/* Source Column */}
                    <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                      {canEdit ? (
                        <select
                          value={row.stock_source || ''}
                          onChange={e => handleInlineFieldChange(index, 'stock_source', e.target.value)}
                          style={{
                            width: 'auto', minWidth: '130px', maxWidth: '165px', height: '32px', minHeight: '32px',
                            padding: '4px 8px', fontSize: '12px', background: 'rgba(0,0,0,0.28)',
                            border: '1px solid var(--border)', borderRadius: '6px',
                            color: row.stock_source ? 'var(--text-main)' : 'var(--text-muted)',
                            colorScheme: 'dark'
                          }}
                        >
                          <option value="" style={{ background: '#0f172a', color: '#94a3b8' }}>-- Select --</option>
                          {row.stock_source && !ageingOptions.sources.includes(row.stock_source) && (
                            <option value={row.stock_source} style={{ background: '#0f172a', color: '#f8fafc' }}>{row.stock_source}</option>
                          )}
                          {ageingOptions.sources.map(src => (
                            <option key={src} value={src} style={{ background: '#0f172a', color: '#f8fafc' }}>{src}</option>
                          ))}
                        </select>
                      ) : (
                        <span style={{ color: row.stock_source ? 'var(--text-main)' : 'var(--text-muted)', fontSize: '12.5px' }}>
                          {row.stock_source || '-'}
                        </span>
                      )}
                    </td>
                    {/* Status Column */}
                    <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                      {(() => {
                        const statusColor = row.status ? (statusColorMap[row.status] || '#3b82f6') : '';
                        if (canEdit) {
                          return (
                            <select
                              value={row.status || ''}
                              onChange={e => handleInlineFieldChange(index, 'status', e.target.value)}
                              style={{
                                width: 'auto', minWidth: '140px', maxWidth: '185px', height: '32px', minHeight: '32px',
                                padding: '4px 8px', fontSize: '12px', fontWeight: row.status ? 600 : 400,
                                background: statusColor ? `${statusColor}20` : 'rgba(0,0,0,0.28)',
                                border: `1px solid ${statusColor ? `${statusColor}66` : 'var(--border)'}`,
                                borderRadius: '6px',
                                color: statusColor || 'var(--text-muted)'
                              }}
                            >
                              <option value="" style={{ background: '#0f172a', color: '#94a3b8' }}>-- Select --</option>
                              {row.status && !ageingOptions.statuses.some(s => s.label === row.status) && (
                                <option value={row.status} style={{ background: '#0f172a', color: '#f8fafc' }}>{row.status}</option>
                              )}
                              {ageingOptions.statuses.map(st => (
                                <option key={st.label} value={st.label} style={{ background: '#0f172a', color: st.color }}>{st.label}</option>
                              ))}
                            </select>
                          );
                        }
                        if (!row.status) return <span style={{ color: 'var(--text-muted)' }}>-</span>;
                        return (
                          <span style={{
                            fontSize: '11px', fontWeight: 600, padding: '3px 9px', borderRadius: '10px',
                            background: `${statusColor}22`, color: statusColor, border: `1px solid ${statusColor}55`
                          }}>
                            {row.status}
                          </span>
                        );
                      })()}
                    </td>
                    {/* Remarks Column */}
                    <td style={{ padding: '8px 12px', maxWidth: '210px' }}>
                      <button
                        type="button"
                        onClick={() => (canEdit || row.remarks) && setRemarksModalTarget({ row, originalIndex: index })}
                        style={{
                          background: row.remarks ? 'rgba(255,255,255,0.04)' : 'transparent',
                          border: row.remarks ? '1px solid rgba(255,255,255,0.08)' : (canEdit ? '1px dashed rgba(255,255,255,0.12)' : 'none'),
                          borderRadius: '6px',
                          padding: '5px 8px',
                          color: row.remarks ? 'var(--text-main)' : 'var(--text-muted)',
                          cursor: (canEdit || row.remarks) ? 'pointer' : 'default',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          maxWidth: '195px',
                          fontSize: '12px',
                          textAlign: 'left'
                        }}
                        title={row.remarks || (canEdit ? 'Click to add remarks' : '')}
                      >
                        <MessageSquareText size={13} style={{ flexShrink: 0, opacity: row.remarks ? 0.9 : 0.45, color: row.remarks ? 'var(--accent-primary)' : 'inherit' }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {row.remarks || (canEdit ? 'Add remark...' : '-')}
                        </span>
                      </button>
                    </td>
                    {canEdit && (
                      <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button onClick={() => { setEditingItem({row, originalIndex: index}); setIsModalOpen(true); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }} title="Edit">
                          <Edit2 size={16} />
                        </button>
                        {row.pending_delete ? (
                          role === 'admin' ? (
                            <>
                              <button
                                onClick={() => handleDelete(index)}
                                style={{ background: 'rgba(16, 185, 129, 0.18)', border: '1px solid rgba(16, 185, 129, 0.45)', borderRadius: '6px', color: '#34d399', cursor: 'pointer', padding: '4px 6px', marginLeft: '6px' }}
                                title="Approve Deletion (Removes Item)"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                onClick={() => handleCancelOrRejectDelete(index)}
                                style={{ background: 'rgba(255, 255, 255, 0.06)', border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 6px', marginLeft: '4px' }}
                                title="Reject Deletion Request (Keep Item)"
                              >
                                <RotateCcw size={14} />
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => handleCancelOrRejectDelete(index)}
                              style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '6px', color: '#fca5a5', cursor: 'pointer', padding: '4px 6px', marginLeft: '6px' }}
                              title="Cancel Deletion Request"
                            >
                              <RotateCcw size={14} />
                            </button>
                          )
                        ) : (
                          <button
                            onClick={() => handleDelete(index)}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-danger)', cursor: 'pointer', padding: '4px', marginLeft: '4px' }}
                            title={role === 'admin' ? 'Delete Item' : 'Request Deletion (Requires Admin Approval)'}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {paged.length === 0 && (
                  <tr><td colSpan={canEdit ? 16 : 15} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isWarehouseSupervisor && !normalizedUserBranch
                      ? 'No branch is assigned to your account. Please contact your Admin.'
                      : isWarehouseSupervisor
                        ? `No ageing items found for branch ${normalizedUserBranch}.`
                        : 'No data found. Upload an Ageing Report in the Data page.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Load more */}
          {paged.length < filtered.length && (
            <div style={{ padding: '16px', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
              <button
                onClick={() => setPage(p => p + 1)}
                className="btn"
                style={{ padding: '8px 24px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.2)' }}
              >
                Load More ({filtered.length - paged.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {isModalOpen && (
        <AgeingItemModal
          initialData={editingItem?.row}
          existingBranches={branches}
          existingCategories={categories}
          itemCategoryMap={itemCategoryMap}
          onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
          onSave={handleSaveModal}
        />
      )}

      <AgeingRemarksModal
        isOpen={!!remarksModalTarget}
        onClose={() => setRemarksModalTarget(null)}
        row={remarksModalTarget?.row || null}
        canEdit={canEdit}
        onSave={(remarks) => {
          if (remarksModalTarget) {
            handleInlineFieldChange(remarksModalTarget.originalIndex, 'remarks', remarks);
          }
        }}
      />

      <AgeingHistoryModal
        isOpen={!!historyModalRow}
        onClose={() => setHistoryModalRow(null)}
        row={historyModalRow}
      />

      {role === 'admin' && (
        <AgeingOptionsModal
          isOpen={isOptionsModalOpen}
          onClose={() => setIsOptionsModalOpen(false)}
          currentOptions={ageingOptions}
        />
      )}
    </div>
  );
};

export default Ageing;
