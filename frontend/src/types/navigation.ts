export type NavRouteId =
  | 'dashboard'
  | 'markets'
  | 'heatmap'
  | 'scanner'
  | 'analysis'
  | 'signals'
  | 'auto_trading'
  | 'positions'
  | 'options'
  | 'backtesting'
  | 'news'
  | 'analytics'
  | 'settings';

export interface NavItem {
  id: NavRouteId;
  label: string;
  shortLabel: string;
  phase: number;
  description: string;
  mobilePrimary?: boolean;
}
