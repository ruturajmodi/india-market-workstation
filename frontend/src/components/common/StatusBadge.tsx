import React from 'react';
import { DataFreshness } from '../../types/market';

export type BadgeTone = 'positive' | 'negative' | 'warning' | 'info' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  title?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'neutral', title }) => {
  return (
    <span className={`badge ${tone}`} title={title}>
      {label}
    </span>
  );
};

export function freshnessToTone(freshness: DataFreshness): BadgeTone {
  switch (freshness) {
    case 'LIVE':
      return 'positive';
    case 'DELAYED':
      return 'warning';
    case 'CACHED':
      return 'info';
    case 'DEMO':
      return 'warning';
    case 'UNAVAILABLE':
    default:
      return 'negative';
  }
}
