import React from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { PwaLifecycleState } from '../../hooks/usePwaLifecycle';

interface PwaBannersProps {
  isOnline: boolean;
  pwa: PwaLifecycleState;
}

export const PwaBanners: React.FC<PwaBannersProps> = ({ isOnline, pwa }) => {
  return (
    <div className="banner-stack">
      {!isOnline ? (
        <div className="system-banner warn" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <WifiOff size={15} />
            <strong>Offline Shell Active:</strong> Network disconnected. Live market data is paused; cached prices will never be shown as current.
          </span>
        </div>
      ) : null}

      {pwa.updateAvailable ? (
        <div className="system-banner info" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <RefreshCw size={15} />
            A new version of India Market Workstation is ready. Updating preserves your local IndexedDB data.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void pwa.applyUpdate()}>
              Update Now
            </button>
            <button type="button" className="btn btn-sm" onClick={pwa.dismissUpdate}>
              Later
            </button>
          </div>
        </div>
      ) : null}

      {pwa.canInstall ? (
        <div className="system-banner info" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Download size={15} />
            Install Market Desk as a standalone app on this device for fast full-screen access.
          </span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void pwa.promptInstall()}>
            Install App
          </button>
        </div>
      ) : null}
    </div>
  );
};
