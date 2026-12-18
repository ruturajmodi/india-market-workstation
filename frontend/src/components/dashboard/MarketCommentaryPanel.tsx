import React from 'react';
import { Info } from 'lucide-react';
import { CommentaryItem, DataFreshness } from '../../types/market';
import { Card } from '../common/Card';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface MarketCommentaryPanelProps {
  items: CommentaryItem[];
  freshness: DataFreshness;
}

function biasToTone(bias: CommentaryItem['bias']): 'positive' | 'negative' | 'warning' | 'neutral' {
  switch (bias) {
    case 'BULLISH':
      return 'positive';
    case 'BEARISH':
      return 'negative';
    case 'CAUTION':
      return 'warning';
    default:
      return 'neutral';
  }
}

export const MarketCommentaryPanel: React.FC<MarketCommentaryPanelProps> = ({ items, freshness }) => {
  return (
    <Card
      title="Rule-Based Market Overview"
      subtitle="Computed deterministically from active VWAP, EMA, VIX, breadth, sector and FII/DII inputs."
      headerRight={<StatusBadge label={freshness} tone={freshnessToTone(freshness)} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((item) => (
          <div key={item.id} className="commentary-item">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}>
              <span className="mono" style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)' }}>
                {item.category}
              </span>
              <StatusBadge label={item.bias} tone={biasToTone(item.bias)} />
            </div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{item.headline}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{item.evidence}</div>
          </div>
        ))}

        <div className="disclaimer-strip">
          <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Descriptive rule-based market context derived strictly from loaded numbers — never treat commentary as a standalone trade signal.
          </span>
        </div>
      </div>
    </Card>
  );
};
