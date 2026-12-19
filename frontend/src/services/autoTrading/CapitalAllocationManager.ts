import {
  AutoCapitalConfig,
  CapitalAllocationSnapshot,
} from '../../types/autoTrading';
import { PaperOrder, PaperPosition } from '../../types/trading';

export class CapitalAllocationManager {
  /**
   * Computes exact available capital:
   * Available Capital = Total Capital - Reserved Capital (open positions + pending orders) - Other Reserves
   */
  public computeSnapshot(
    config: AutoCapitalConfig,
    positions: PaperPosition[],
    orders: PaperOrder[],
    cumulativeRealizedNetPnl = 0
  ): CapitalAllocationSnapshot {
    const totalCapital = Math.max(0, Number((config.totalTradingCapital + cumulativeRealizedNetPnl).toFixed(2)));

    const openPositions = positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT');
    const reservedForOpenPositions = Number(
      openPositions.reduce((acc, p) => acc + p.averageEntry * p.openQuantity, 0).toFixed(2)
    );

    const pendingOrders = orders.filter((o) => o.status === 'PENDING');
    const reservedForPendingOrders = Number(
      pendingOrders.reduce((acc, o) => acc + o.requestedPrice * o.quantity, 0).toFixed(2)
    );

    const otherRequiredReserves = Math.max(0, Number(config.otherRequiredReserves.toFixed(2)));
    const totalReservedCapital = Number(
      (reservedForOpenPositions + reservedForPendingOrders).toFixed(2)
    );

    const availableCapitalForNewEntries = Math.max(
      0,
      Number((totalCapital - totalReservedCapital - otherRequiredReserves).toFixed(2))
    );

    const maxAllocationPerTradeRs = Number(
      ((totalCapital * Math.max(1, Math.min(100, config.maxAllocationPctPerTrade))) / 100).toFixed(2)
    );
    const maxRiskPerTradeRs = Number(
      ((totalCapital * Math.max(0.1, Math.min(10, config.maxRiskPctPerTrade))) / 100).toFixed(2)
    );

    return {
      totalCapital,
      reservedForOpenPositions,
      reservedForPendingOrders,
      otherRequiredReserves,
      totalReservedCapital,
      availableCapitalForNewEntries,
      maxAllocationPerTradeRs,
      maxRiskPerTradeRs,
    };
  }

  /**
   * Computes capital-aware & risk-aware quantity rounded DOWN to valid trading lotSize.
   * Rejects trade if even 1 minimum lot exceeds configured risk or allocation limits.
   */
  public calculatePositionSize(params: {
    entryPrice: number;
    stopLoss: number;
    lotSize?: number;
    config: AutoCapitalConfig;
    snapshot: CapitalAllocationSnapshot;
  }): {
    allowed: boolean;
    quantity: number;
    capitalRequired: number;
    riskRequired: number;
    reason?: string;
  } {
    const { entryPrice, stopLoss, config, snapshot } = params;
    const lotSize = Math.max(1, Math.floor(params.lotSize ?? 1));

    if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
      return { allowed: false, quantity: 0, capitalRequired: 0, riskRequired: 0, reason: 'Invalid entry price.' };
    }

    const riskPerUnit = Math.abs(entryPrice - stopLoss);
    if (!Number.isFinite(riskPerUnit) || riskPerUnit <= 0) {
      return { allowed: false, quantity: 0, capitalRequired: 0, riskRequired: 0, reason: 'Invalid stop-loss distance.' };
    }

    const maxCapitalCap = Math.min(
      snapshot.availableCapitalForNewEntries,
      snapshot.maxAllocationPerTradeRs,
      (snapshot.totalCapital * config.maxInstrumentExposurePct) / 100
    );

    if (maxCapitalCap <= 0) {
      return {
        allowed: false,
        quantity: 0,
        capitalRequired: 0,
        riskRequired: 0,
        reason: 'No available capital for new entries after reserves.',
      };
    }

    // Separate risk calculation from capital allocation (never conflate the two)
    const rawQtyByRisk = Math.floor(snapshot.maxRiskPerTradeRs / riskPerUnit);
    const rawQtyByCapital = Math.floor(maxCapitalCap / entryPrice);
    const rawQty = Math.min(rawQtyByRisk, rawQtyByCapital);

    // Round down to valid trading lot size
    const roundedQty = Math.floor(rawQty / lotSize) * lotSize;

    if (roundedQty < lotSize) {
      const minLotRisk = Number((riskPerUnit * lotSize).toFixed(2));
      const minLotCost = Number((entryPrice * lotSize).toFixed(2));
      const reason =
        minLotRisk > snapshot.maxRiskPerTradeRs
          ? `Minimum lot (${lotSize}) risk ₹${minLotRisk} exceeds max risk per trade ₹${snapshot.maxRiskPerTradeRs}.`
          : `Minimum lot (${lotSize}) cost ₹${minLotCost} exceeds available/allocated capital ₹${maxCapitalCap.toFixed(0)}.`;
      return {
        allowed: false,
        quantity: 0,
        capitalRequired: minLotCost,
        riskRequired: minLotRisk,
        reason,
      };
    }

    return {
      allowed: true,
      quantity: roundedQty,
      capitalRequired: Number((roundedQty * entryPrice).toFixed(2)),
      riskRequired: Number((roundedQty * riskPerUnit).toFixed(2)),
    };
  }
}

export const capitalAllocationManager = new CapitalAllocationManager();
