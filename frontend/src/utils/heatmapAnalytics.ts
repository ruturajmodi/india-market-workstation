import { HeatmapFilterMode, StockHeatmapItem, TopMoverPanelId } from '../types/market';

export interface StockFilterParams {
  mode: HeatmapFilterMode;
  sectorId?: string;
  watchlistSymbols?: string[];
  searchQuery?: string;
}

export function filterHeatmapStocks(
  stocks: StockHeatmapItem[],
  params: StockFilterParams
): StockHeatmapItem[] {
  const query = (params.searchQuery || '').trim().toUpperCase();
  const wlSet = new Set((params.watchlistSymbols || []).map((s) => s.toUpperCase().trim()));

  return stocks.filter((stock) => {
    if (query) {
      const matchSym = stock.symbol.toUpperCase().includes(query);
      const matchName = stock.name.toUpperCase().includes(query);
      const matchSec = stock.sectorName.toUpperCase().includes(query);
      if (!matchSym && !matchName && !matchSec) return false;
    }

    switch (params.mode) {
      case 'NIFTY_50':
        return stock.universes.includes('NIFTY_50');
      case 'NIFTY_100':
        return stock.universes.includes('NIFTY_100');
      case 'NIFTY_200':
        return stock.universes.includes('NIFTY_200');
      case 'NIFTY_500':
        return stock.universes.includes('NIFTY_500');
      case 'FNO':
        return stock.isFno;
      case 'SECTOR':
        return !params.sectorId || stock.sectorId === params.sectorId;
      case 'WATCHLIST':
        return wlSet.has(stock.symbol.toUpperCase());
      default:
        return true;
    }
  });
}

export function rankTopMovers(
  stocks: StockHeatmapItem[],
  panelId: TopMoverPanelId,
  limit = 5
): StockHeatmapItem[] {
  const copy = [...stocks];
  switch (panelId) {
    case 'gainers':
      return copy.sort((a, b) => b.changePercent - a.changePercent).slice(0, limit);
    case 'losers':
      return copy.sort((a, b) => a.changePercent - b.changePercent).slice(0, limit);
    case 'volume':
      return copy.sort((a, b) => b.volume - a.volume).slice(0, limit);
    case 'value':
      return copy.sort((a, b) => b.tradedValueCr - a.tradedValueCr).slice(0, limit);
    case 'unusual_volume':
      return copy.sort((a, b) => b.volumeRatio - a.volumeRatio).slice(0, limit);
    case 'rs_top':
      return copy.sort((a, b) => b.relativeStrength - a.relativeStrength).slice(0, limit);
    case 'rs_weak':
      return copy.sort((a, b) => a.relativeStrength - b.relativeStrength).slice(0, limit);
    default:
      return copy.slice(0, limit);
  }
}

export function formatIndianVolume(vol: number): string {
  if (vol >= 1e7) return `${(vol / 1e7).toFixed(2)} Cr`;
  if (vol >= 1e5) return `${(vol / 1e5).toFixed(2)} L`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(1)} K`;
  return String(vol);
}

export function formatCrores(cr: number): string {
  return `₹${cr.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}
