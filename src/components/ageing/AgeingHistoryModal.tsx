import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { normalizeQtyHistory, type AgeingRow, type QtyHistoryEntry } from '../../hooks/useAgeingData';

interface AgeingHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  row: AgeingRow | null;
}

export const AgeingHistoryModal: React.FC<AgeingHistoryModalProps> = ({ isOpen, onClose, row }) => {
  const entries = useMemo(() => {
    if (!row) return [];
    const normalized = normalizeQtyHistory(row.qty_history);
    const list: QtyHistoryEntry[] = normalized.length > 0
      ? normalized
      : [[row.timestamp || 'Current', row.qty, row.uom || '', row.source === 'Manual' ? 'M' : 'S']];

    return list.map((e, idx) => {
      const prevQty = idx > 0 ? Number(list[idx - 1][1]) || 0 : null;
      const qty = Number(e[1]) || 0;
      const delta = prevQty !== null ? qty - prevQty : null;
      return {
        date: String(e[0] || '-'),
        label: String(e[0] || '-').length === 10 ? String(e[0]).slice(5) : String(e[0] || '-'),
        qty,
        uom: String(e[2] || row.uom || ''),
        origin: e[3] === 'M' ? 'Manual Edit' : 'System Upload',
        isManual: e[3] === 'M',
        delta
      };
    });
  }, [row]);

  if (!row) return null;

  const firstQty = entries[0]?.qty ?? row.qty;
  const currentQty = entries[entries.length - 1]?.qty ?? row.qty;
  const netDelta = currentQty - firstQty;
  const depletionPct = firstQty > 0 ? ((firstQty - currentQty) / firstQty) * 100 : 0;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Quantity Movement History" maxWidth="680px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Item Header */}
        <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px', fontSize: '12.5px' }}>
          <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-main)' }}>{row.item_description}</div>
          <div style={{ color: 'var(--text-muted)', marginTop: '4px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'monospace' }}>{row.item_code}</span>
            <span>Branch: <strong>{row.branch}</strong></span>
            <span>Expiry: <strong>{row.expiry_date || '-'}</strong></span>
            <span>Days to Go: <strong style={{ color: row.days_to_go === 'Expired' ? 'var(--accent-danger)' : 'var(--text-main)' }}>{row.days_to_go}</strong></span>
          </div>
        </div>

        {/* Movement KPI Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '10px' }}>
          <div style={{ padding: '10px 12px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Initial Recorded</div>
            <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>{firstQty.toLocaleString()} <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>{entries[0]?.uom}</span></div>
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Current Qty</div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--accent-primary)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>{currentQty.toLocaleString()} <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>{row.uom}</span></div>
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Net Movement</div>
            <div style={{
              fontSize: '18px', fontWeight: 700, marginTop: '2px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontVariantNumeric: 'tabular-nums',
              color: netDelta < 0 ? '#10b981' : netDelta > 0 ? '#f59e0b' : 'var(--text-muted)'
            }}>
              {netDelta < 0 ? <TrendingDown size={16} /> : netDelta > 0 ? <TrendingUp size={16} /> : <Minus size={16} />}
              {netDelta > 0 ? `+${netDelta.toLocaleString()}` : netDelta.toLocaleString()}
            </div>
          </div>
          <div style={{ padding: '10px 12px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Depletion</div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: depletionPct > 0 ? '#10b981' : 'var(--text-muted)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
              {entries.length < 2 ? 'Baseline' : `${depletionPct.toFixed(1)}%`}
            </div>
          </div>
        </div>

        {/* Trend Chart (shown when 2+ snapshots exist) */}
        {entries.length >= 2 && (
          <div style={{ background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px' }}>Quantity Trend</div>
            <div style={{ width: '100%', height: '165px' }}>
              <ResponsiveContainer>
                <AreaChart data={entries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(val: any) => [`${Number(val).toLocaleString()} ${row.uom}`, 'Qty']}
                  />
                  <Area type="monotone" dataKey="qty" stroke="#3b82f6" fill="rgba(59,130,246,0.2)" strokeWidth={2.5} dot={{ r: 4 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Chronological Table */}
        <div style={{ background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, background: '#111c32', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 600 }}>Date</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 600 }}>Type</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>Qty</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 600 }}>UOM</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>Movement</th>
                </tr>
              </thead>
              <tbody>
                {[...entries].reverse().map((e, idx) => (
                  <tr key={`${e.date}_${idx}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                    <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontSize: '12px' }}>{e.date}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{
                        fontSize: '10.5px', fontWeight: 600, padding: '2px 7px', borderRadius: '10px',
                        background: e.isManual ? 'rgba(245,158,11,0.16)' : 'rgba(16,185,129,0.16)',
                        color: e.isManual ? '#fbbf24' : '#34d399'
                      }}>
                        {e.origin}
                      </span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{e.qty.toLocaleString()}</td>
                    <td style={{ padding: '9px 12px', color: 'var(--text-muted)' }}>{e.uom || '-'}</td>
                    <td style={{
                      padding: '9px 12px', textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums',
                      color: e.delta === null ? 'var(--text-muted)' : e.delta < 0 ? '#10b981' : e.delta > 0 ? '#f59e0b' : 'var(--text-muted)'
                    }}>
                      {e.delta === null ? 'Baseline' : e.delta === 0 ? 'No change' : e.delta < 0 ? `↓ ${e.delta.toLocaleString()}` : `↑ +${e.delta.toLocaleString()}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Stores up to 15 snapshots per item across uploads &amp; manual edits.</span>
          <button type="button" onClick={onClose} className="btn" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', padding: '6px 16px', fontSize: '12.5px', minHeight: '34px' }}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
};

