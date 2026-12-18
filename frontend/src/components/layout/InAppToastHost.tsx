import React, { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { notificationService } from '../../services/notificationService';
import { InAppToastMessage } from '../../types/newsAlerts';

export const InAppToastHost: React.FC = () => {
  const [toasts, setToasts] = useState<InAppToastMessage[]>([]);

  useEffect(() => {
    return notificationService.subscribeToasts(setToasts);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-host" aria-live="polite" aria-label="In-App Alert Notifications">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-card ${t.severity}`}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flex: 1 }}>
            <Bell size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 12.5, display: 'block' }}>{t.title}</strong>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{t.message}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={() => notificationService.dismissToast(t.id)}
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
};
