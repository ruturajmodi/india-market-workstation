import React from 'react';

interface LoadingStateProps {
  lines?: number;
  label?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ lines = 3, label = 'Loading...' }) => {
  return (
    <div aria-busy="true" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="skeleton-bar"
          style={{ width: idx === lines - 1 ? '65%' : '100%' }}
        />
      ))}
    </div>
  );
};
