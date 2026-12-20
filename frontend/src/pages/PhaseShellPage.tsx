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
      headerRight={<StatusBadge label="ACTIVE MODULE" tone="info" />}
    >
      <EmptyState
        icon={<Layers size={28} />}
        title={`${navItem.label} Module`}
        description="Use the main navigation bar to open this module directly."
        action={
          <button type="button" className="btn btn-primary" onClick={onReturnToDashboard}>
            Back to Dashboard
          </button>
        }
      />
    </Card>
  );
};
