import React from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action, icon }) => {
  return (
    <div className="empty-state">
      <div style={{ color: 'var(--text-muted)' }}>{icon || <Inbox size={26} />}</div>
      <h4 className="empty-state-title">{title}</h4>
      <p className="empty-state-desc">{description}</p>
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
};
