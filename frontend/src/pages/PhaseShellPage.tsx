import React from 'react';
import { Layers } from 'lucide-react';
import { NavItem } from '../types/navigation';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';

interface PhaseShellPageProps {
  navItem: NavItem;
  onReturnToDashboard: () => void;
}

export const PhaseShellPage: React.FC<PhaseShellPageProps> = ({ navItem, onReturnToDashboard }) => {
  return (
    <Card
      title={navItem.label}
      subtitle={navItem.description}
      headerRight={<StatusBadge label={`Scheduled: Phase ${navItem.phase}`} tone="info" />}
    >
      <EmptyState
        icon={<Layers size={28} />}
        title={`${navItem.label} Module Ready for Phase ${navItem.phase}`}
        description={`Phase 0 establishes the responsive shell, routing, IndexedDB persistence, IST session engine, reusable charts/tables, and market-data adapter layer. No dummy data or fake buttons are displayed here prior to Phase ${navItem.phase} implementation.`}
        action={
          <button type="button" className="btn btn-primary" onClick={onReturnToDashboard}>
            Back to Phase 0 Diagnostics
          </button>
        }
      />
    </Card>
  );
};
