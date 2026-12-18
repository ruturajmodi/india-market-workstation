import React from 'react';
import { LoadingState } from './LoadingState';

interface CardProps {
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  loading?: boolean;
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  headerRight,
  loading = false,
  children,
  className = '',
}) => {
  return (
    <section className={`card ${className}`.trim()}>
      {title || headerRight ? (
        <header className="card-header">
          <div>
            {title ? <h3 className="card-title">{title}</h3> : null}
            {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
          </div>
          {headerRight ? <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{headerRight}</div> : null}
        </header>
      ) : null}
      <div className="card-body">{loading ? <LoadingState /> : children}</div>
    </section>
  );
};
