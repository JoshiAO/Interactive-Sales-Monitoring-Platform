import React, { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Save, RotateCcw, Loader2 } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Modal } from '../ui/Modal';
import {
  DEFAULT_AGEING_OPTIONS,
  type AgeingOptionsConfig,
  type AgeingStatusOption
} from '../../hooks/useAgeingData';

interface AgeingOptionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentOptions: AgeingOptionsConfig;
}

const STATUS_COLORS = [
  '#3b82f6', // blue
  '#10b981', // green
  '#f59e0b', // amber
  '#fb923c', // orange
  '#ef4444', // red
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#94a3b8'  // slate
];

export const AgeingOptionsModal: React.FC<AgeingOptionsModalProps> = ({
  isOpen,
  onClose,
  currentOptions
}) => {
  const [sources, setSources] = useState<string[]>(currentOptions.sources);
  const [statuses, setStatuses] = useState<AgeingStatusOption[]>(currentOptions.statuses);
  const [newSource, setNewSource] = useState('');
  const [newStatusLabel, setNewStatusLabel] = useState('');
  const [newStatusColor, setNewStatusColor] = useState(STATUS_COLORS[0]);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setSources([...currentOptions.sources]);
      setStatuses(currentOptions.statuses.map(s => ({ ...s })));
      setNewSource('');
      setNewStatusLabel('');
      setNewStatusColor(STATUS_COLORS[0]);
    }
  }, [isOpen, currentOptions]);

  const handleAddSource = () => {
    const trimmed = newSource.trim();
    if (!trimmed) return;
    if (sources.some(s => s.toLowerCase() === trimmed.toLowerCase())) return;
    setSources(prev => [...prev, trimmed]);
    setNewSource('');
  };

  const handleAddStatus = () => {
    const trimmed = newStatusLabel.trim();
    if (!trimmed) return;
    if (statuses.some(s => s.label.toLowerCase() === trimmed.toLowerCase())) return;
    setStatuses(prev => [...prev, { label: trimmed, color: newStatusColor }]);
    setNewStatusLabel('');
  };

  const moveItem = <T,>(list: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return list;
    const copy = [...list];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    return copy;
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleanSources = sources.map(s => s.trim()).filter(Boolean);
      const cleanStatuses = statuses
        .map(s => ({ label: s.label.trim(), color: s.color || STATUS_COLORS[0] }))
        .filter(s => s.label);

      await setDoc(doc(db, 'settings', 'ageing_options'), {
        sources: cleanSources,
        statuses: cleanStatuses,
        updated_at: Date.now()
      });
      onClose();
    } catch (err: any) {
      console.error('Failed to save ageing options:', err);
      alert('Failed to save options: ' + (err?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setSources([...DEFAULT_AGEING_OPTIONS.sources]);
    setStatuses(DEFAULT_AGEING_OPTIONS.statuses.map(s => ({ ...s })));
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Ageing Dropdown Settings (Admin)" maxWidth="920px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
          Customize the dropdown choices for <strong>Source</strong> and <strong>Status</strong> columns on the Ageing Report. Changes apply immediately for Admin and Warehouse Supervisor.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', alignItems: 'stretch' }}>
          {/* LEFT: SOURCE OPTIONS */}
          <div style={{ background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '12px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: '14px' }}>Source Options</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{sources.length} items</span>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                placeholder="Add new source..."
                value={newSource}
                onChange={e => setNewSource(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddSource(); } }}
                style={{ flex: 1, height: '36px', minHeight: '36px', padding: '6px 10px', fontSize: '13px', background: 'rgba(0,0,0,0.28)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}
              />
              <button
                type="button"
                onClick={handleAddSource}
                className="btn btn-primary"
                style={{ height: '36px', minHeight: '36px', padding: '0 12px', fontSize: '12.5px', flexShrink: 0 }}
              >
                <Plus size={14} /> Add
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '320px', overflowY: 'auto' }}>
              {sources.map((src, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px' }}>
                  <input
                    type="text"
                    value={src}
                    onChange={e => setSources(prev => prev.map((v, i) => i === idx ? e.target.value : v))}
                    style={{ flex: 1, height: '30px', minHeight: '30px', padding: '4px 8px', fontSize: '12.5px', background: 'transparent', border: '1px solid transparent', borderRadius: '6px', color: 'var(--text-main)' }}
                  />
                  <button type="button" onClick={() => setSources(prev => moveItem(prev, idx, -1))} disabled={idx === 0} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 1, padding: '4px' }} title="Move Up">
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" onClick={() => setSources(prev => moveItem(prev, idx, 1))} disabled={idx === sources.length - 1} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: idx === sources.length - 1 ? 'default' : 'pointer', opacity: idx === sources.length - 1 ? 0.3 : 1, padding: '4px' }} title="Move Down">
                    <ArrowDown size={13} />
                  </button>
                  <button type="button" onClick={() => setSources(prev => prev.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: 'var(--accent-danger)', cursor: 'pointer', padding: '4px' }} title="Delete">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {sources.length === 0 && (
                <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>No source options yet.</div>
              )}
            </div>
          </div>

          {/* RIGHT: STATUS OPTIONS */}
          <div style={{ background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '12px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: '14px' }}>Status Options</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{statuses.length} items</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="Add new status..."
                  value={newStatusLabel}
                  onChange={e => setNewStatusLabel(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddStatus(); } }}
                  style={{ flex: 1, height: '36px', minHeight: '36px', padding: '6px 10px', fontSize: '13px', background: 'rgba(0,0,0,0.28)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}
                />
                <button
                  type="button"
                  onClick={handleAddStatus}
                  className="btn btn-primary"
                  style={{ height: '36px', minHeight: '36px', padding: '0 12px', fontSize: '12.5px', flexShrink: 0 }}
                >
                  <Plus size={14} /> Add
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Badge color:</span>
                {STATUS_COLORS.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewStatusColor(c)}
                    style={{
                      width: '18px', height: '18px', borderRadius: '50%', background: c, border: newStatusColor === c ? '2px solid #fff' : '2px solid transparent',
                      cursor: 'pointer', padding: 0, flexShrink: 0
                    }}
                    title={c}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '295px', overflowY: 'auto' }}>
              {statuses.map((st, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (STATUS_COLORS.indexOf(st.color) + 1) % STATUS_COLORS.length;
                      setStatuses(prev => prev.map((v, i) => i === idx ? { ...v, color: STATUS_COLORS[nextIdx] } : v));
                    }}
                    style={{ width: '16px', height: '16px', borderRadius: '50%', background: st.color || STATUS_COLORS[0], border: '1px solid rgba(255,255,255,0.35)', cursor: 'pointer', flexShrink: 0, padding: 0 }}
                    title="Click to cycle badge color"
                  />
                  <input
                    type="text"
                    value={st.label}
                    onChange={e => setStatuses(prev => prev.map((v, i) => i === idx ? { ...v, label: e.target.value } : v))}
                    style={{ flex: 1, height: '30px', minHeight: '30px', padding: '4px 8px', fontSize: '12.5px', background: 'transparent', border: '1px solid transparent', borderRadius: '6px', color: st.color || 'var(--text-main)', fontWeight: 600 }}
                  />
                  <button type="button" onClick={() => setStatuses(prev => moveItem(prev, idx, -1))} disabled={idx === 0} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 1, padding: '4px' }} title="Move Up">
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" onClick={() => setStatuses(prev => moveItem(prev, idx, 1))} disabled={idx === statuses.length - 1} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: idx === statuses.length - 1 ? 'default' : 'pointer', opacity: idx === statuses.length - 1 ? 0.3 : 1, padding: '4px' }} title="Move Down">
                    <ArrowDown size={13} />
                  </button>
                  <button type="button" onClick={() => setStatuses(prev => prev.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: 'var(--accent-danger)', cursor: 'pointer', padding: '4px' }} title="Delete">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {statuses.length === 0 && (
                <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>No status options yet.</div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
          <button type="button" onClick={handleResetDefaults} disabled={saving} className="btn" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', padding: '8px 14px', fontSize: '13px', minHeight: '38px' }}>
            <RotateCcw size={14} /> Reset Defaults
          </button>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button type="button" onClick={onClose} disabled={saving} className="btn" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', padding: '8px 16px', fontSize: '13px', minHeight: '38px' }}>
              Cancel
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary" style={{ padding: '8px 18px', fontSize: '13px', minHeight: '38px' }}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save Settings
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

