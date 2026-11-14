import React from 'react';

interface CardProps {
  title: string | React.ReactNode;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: { value: number; label: string };
}

export const Card: React.FC<CardProps> = ({ title, value, subtitle, icon, trend }) => {
  return (
    <div 
      className="glass-panel interactive" 
      style={{ 
        padding: '16px', 
        containerType: 'inline-size', 
        minHeight: '108px', 
        display: 'flex', 
        flexDirection: 'column', 
        justifyContent: 'space-between' 
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px', gap: '8px' }}>
        <h4 style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: '13px', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h4>
        {icon && <div style={{ color: 'var(--accent-primary)', flexShrink: 0 }}>{icon}</div>}
      </div>
      <div 
        title={String(value)}
        style={{ 
          fontSize: 'clamp(15px, 11cqi, 26px)', 
          fontWeight: 600, 
          color: 'var(--text-main)', 
          marginBottom: '6px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}
      >
        {value}
      </div>
      {(subtitle || trend) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '11px', marginTop: 'auto' }}>
          {trend && (
            <span style={{ color: trend.value >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)', fontWeight: 600 }}>
              {trend.value >= 0 ? '+' : ''}{trend.value}%
            </span>
          )}
          {subtitle && <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</span>}
        </div>
      )}
    </div>
  );
};
