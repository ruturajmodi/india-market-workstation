import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { SCANNER_FILTER_CATALOG } from '../../config/appConfig';
import { ScannerEvaluatedRow, ScannerFilterId, ScannerFilterMeta } from '../../types/market';

interface PredefinedFiltersBarProps {
  baseRows: ScannerEvaluatedRow[];
  selectedFilters: ScannerFilterId[];
  matchMode: 'ALL' | 'ANY';
  onToggleFilter: (id: ScannerFilterId) => void;
  onChangeMatchMode: (mode: 'ALL' | 'ANY') => void;
  onClearFilters: () => void;
}

const CATEGORY_ORDER: ScannerFilterMeta['category'][] = [
  'VWAP',
  'EMA',
  'ORB',
  'VOLUME',
  'MOMENTUM',
  'STRUCTURE',
  'CANDLESTICK',
];

export const PredefinedFiltersBar: React.FC<PredefinedFiltersBarProps> = ({
  baseRows,
  selectedFilters,
  matchMode,
  onToggleFilter,
  onChangeMatchMode,
  onClearFilters,
}) => {
  const countsByFilter = useMemo(() => {
    const counts = new Map<ScannerFilterId, number>();
    for (const row of baseRows) {
      for (const fId of row.matchedFilters) {
        counts.set(fId, (counts.get(fId) || 0) + 1);
      }
    }
    return counts;
  }, [baseRows]);

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      filters: SCANNER_FILTER_CATALOG.filter((f) => f.category === cat),
    }));
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13 }}>Predefined Technical Filters (19)</strong>
          <div className="tf-bar" role="group" aria-label="Filter combination logic">
            <button
              type="button"
              className={`tf-btn ${matchMode === 'ALL' ? 'active' : ''}`}
              onClick={() => onChangeMatchMode('ALL')}
              title="Stock must satisfy ALL selected predefined filters"
            >
              Match ALL
            </button>
            <button
              type="button"
              className={`tf-btn ${matchMode === 'ANY' ? 'active' : ''}`}
              onClick={() => onChangeMatchMode('ANY')}
              title="Stock matches if it satisfies ANY selected predefined filter"
            >
              Match ANY
            </button>
          </div>
        </div>

        {selectedFilters.length > 0 ? (
          <button type="button" className="btn btn-sm" onClick={onClearFilters}>
            <X size={13} />
            Clear ({selectedFilters.length})
          </button>
        ) : null}
      </div>

      <div className="scanner-filter-groups">
        {grouped.map((group) => (
          <div key={group.category} className="scanner-filter-group">
            <span className="scanner-cat-label mono">{group.category}</span>
            <div className="scanner-chip-row">
              {group.filters.map((f) => {
                const active = selectedFilters.includes(f.id);
                const count = countsByFilter.get(f.id) || 0;
                const biasDot =
                  f.bias === 'BULLISH'
                    ? 'var(--market-up)'
                    : f.bias === 'BEARISH'
                    ? 'var(--market-down)'
                    : 'var(--status-info)';

                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`scanner-chip ${active ? 'active' : ''}`}
                    onClick={() => onToggleFilter(f.id)}
                    title={f.description}
                  >
                    <span className="indicator-dot" style={{ backgroundColor: biasDot }} />
                    <span>{f.label}</span>
                    <span className="scanner-chip-count mono">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
