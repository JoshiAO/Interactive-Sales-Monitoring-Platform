import React, { useState, useEffect } from 'react';
import { Save, Eraser } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { AgeingRow } from '../../hooks/useAgeingData';

interface AgeingRemarksModalProps {
  isOpen: boolean;
  onClose: () => void;
  row: AgeingRow | null;
  canEdit: boolean;
  onSave: (remarks: string) => void;
}

export const AgeingRemarksModal: React.FC<AgeingRemarksModalProps> = ({
  isOpen,
  onClose,
  row,
  canEdit,
  onSave
}) => {
  const [text, setText] = useState('');

  useEffect(() => {
    if (isOpen && row) {
      setText(row.remarks || '');
    }
  }, [isOpen, row]);

  if (!row) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={canEdit ? 'Edit Remarks' : 'Remarks'} maxWidth="540px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ padding: '12px 14px', background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border)', borderRadius: '10px', fontSize: '12.5px' }}>
          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{row.item_description}</div>
          <div style={{ color: 'var(--text-muted)', marginTop: '4px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'monospace' }}>{row.item_code}</span>
            <span>Branch: <strong>{row.branch}</strong></span>
            <span>Expiry: <strong>{row.expiry_date || '-'}</strong></span>
            <span>Qty: <strong>{row.qty} {row.uom}</strong></span>
          </div>
        </div>

        {canEdit ? (
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>
              Remarks / Action Notes
            </label>
            <textarea
              rows={5}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Enter remarks (e.g., allocated to Team SEC for push, scheduled for pull-out on Friday)..."
              autoFocus
              style={{
                width: '100%',
                minHeight: '120px',
                padding: '10px 12px',
                background: 'rgba(0,0,0,0.28)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                color: 'var(--text-main)',
                fontSize: '13.5px',
                lineHeight: 1.5,
                resize: 'vertical'
              }}
            />
            <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right' }}>
              {text.length} characters · Click "Upload Edits" after saving to publish to Firestore
            </div>
          </div>
        ) : (
          <div style={{
            padding: '14px',
            background: 'rgba(0,0,0,0.25)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            fontSize: '13.5px',
            lineHeight: 1.6,
            color: text ? 'var(--text-main)' : 'var(--text-muted)',
            whiteSpace: 'pre-wrap',
            minHeight: '80px'
          }}>
            {text || 'No remarks.'}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: canEdit ? 'space-between' : 'flex-end', alignItems: 'center', gap: '10px', paddingTop: '6px' }}>
          {canEdit && (
            <button
              type="button"
              onClick={() => setText('')}
              disabled={!text}
              className="btn"
              style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', padding: '7px 12px', fontSize: '12.5px', minHeight: '36px' }}
            >
              <Eraser size={14} /> Clear
            </button>
          )}
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              className="btn"
              style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', padding: '7px 14px', fontSize: '13px', minHeight: '36px' }}
            >
              {canEdit ? 'Cancel' : 'Close'}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => { onSave(text.trim()); onClose(); }}
                className="btn btn-primary"
                style={{ padding: '7px 16px', fontSize: '13px', minHeight: '36px' }}
              >
                <Save size={14} /> Save Remark
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

