import {
  AutoCapitalConfig,
  CapitalAllocationSnapshot,
  PositionSizingCheck,
  PositionSizingRequest,
  PositionSizingResult,
  WeeklyLossStatus,
} from '../../types/autoTrading';
import { PaperOrder, PaperPosition, TradeJournalEntry } from '../../types/trading';
import { calculateIndianEquityCharges } from '../../utils/paperTradingEngine';

function getIstIsoWeekKey(isoOrDate: string | Date): string {
  const ms = typeof isoOrDate === 'string' ? Date.parse(isoOrDate) : isoOrDate.getTime();
  const istMs = (Number.isNaN(ms) ? Date.now() : ms) + 19800 * 1000;
  const d = new Date(istMs);
  const utcDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export class CapitalAllocationManager {
  /**
   * Phase 12B: Exact Capital Availability
   * Available Capital = Total Capital - Reserved Capital (open positions + pending orders) - Other Required Reserves.
   * Waiting signals in the Priority Queue NEVER reserve capital.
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

    const pendingOrders = orders.filter((o) => o.status === 'PENDING' || o.status === 'PARTIALLY_FILLED');
    const reservedForPendingOrders = Number(
      pendingOrders
        .reduce((acc, o) => {
          const remQty = o.status === 'PARTIALLY_FILLED' ? (o.remainingQuantity ?? 0) : o.quantity;
          return acc + o.requestedPrice * remQty;
        }, 0)
        .toFixed(2)
    );

    const otherRequiredReserves = Math.max(0, Number(config.otherRequiredReserves.toFixed(2)));
    const totalReservedCapital = Number(
      (reservedForOpenPositions + reservedForPendingOrders).toFixed(2)
    );

    const availableCapitalForNewEntries = Math.max(
      0,
      Number((totalCapital - totalReservedCapital - otherRequiredReserves).toFixed(2))
    );

    // Strictly separate Max Allocation % from Max Risk %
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
   * Phase 12A: Tracks Weekly Realized Net P&L in IST exchange ISO week against maxWeeklyLossRs.
   */
  public computeWeeklyLossStatus(
    config: AutoCapitalConfig,
    journal: TradeJournalEntry[],
    now: Date = new Date()
  ): WeeklyLossStatus {
    const weekKey = getIstIsoWeekKey(now);
    const weeklyRealizedNetPnl = Number(
      journal
        .filter((j) => getIstIsoWeekKey(j.exitTime) === weekKey)
        .reduce((acc, j) => acc + j.netPnl, 0)
        .toFixed(2)
    );
    const maxWeeklyLossRs = Math.max(0, Number(config.maxWeeklyLossRs.toFixed(2)));
    const remainingWeeklyBufferRs = Number((maxWeeklyLossRs + weeklyRealizedNetPnl).toFixed(2));
    const breached = maxWeeklyLossRs > 0 && weeklyRealizedNetPnl <= -maxWeeklyLossRs;

    return {
      weekKey,
      weeklyRealizedNetPnl,
      maxWeeklyLossRs,
      remainingWeeklyBufferRs,
      breached,
    };
  }

  /**
   * Phase 12B & 12C: Complete Equity & Options Position Sizing + 7-Point Validation.
   * - Separates Capital Allocation % from Risk %.
   * - For OPTIONS, uses actual Option Premium, Option SL Premium, Lot Size, and Option Charges
   *   (NEVER treats underlying index stop-loss points as option-premium risk).
   * - Rounds DOWN to valid lot sizes.
   * - If 1 minimum lot exceeds configured risk or capital/margin, REJECTS the trade instead of increasing risk.
   */
  public calculatePositionSize(params: PositionSizingRequest): PositionSizingResult {
    const { config, snapshot } = params;
    const instrumentType = params.instrumentType || 'EQUITY';
    const lotSize = Math.max(1, Math.floor(params.lotSize ?? 1));
    const checks: PositionSizingCheck[] = [];

    const restrictedList = (config.restrictedInstruments || []).map((s) => s.toUpperCase().trim());
    const cleanSym = (params.symbol || '').toUpperCase().trim();
    const isRestricted = Boolean(cleanSym && restrictedList.includes(cleanSym));

    // Determine unit price, risk per unit, and per-lot margin & transaction costs
    const unitPrice =
      instrumentType === 'OPTIONS'
        ? Number(params.optionPremium ?? params.entryPrice)
        : Number(params.entryPrice);

    const slUnitPrice =
      instrumentType === 'OPTIONS'
        ? Number(params.optionStopLossPremium ?? params.stopLoss)
        : Number(params.stopLoss);

    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return this.rejectSizing(instrumentType, lotSize, 'Invalid entry/premium price.');
    }

    const riskPerUnit =
      instrumentType === 'OPTIONS'
        ? Number((unitPrice - slUnitPrice).toFixed(2))
        : Number(Math.abs(unitPrice - slUnitPrice).toFixed(2));

    if (!Number.isFinite(riskPerUnit) || riskPerUnit <= 0) {
      return this.rejectSizing(
        instrumentType,
        lotSize,
        instrumentType === 'OPTIONS'
          ? 'Option stop-loss premium must be strictly lower than option entry premium.'
          : 'Invalid stop-loss distance.'
      );
    }

    const marginPerLot =
      params.brokerMarginPerLot && params.brokerMarginPerLot > 0
        ? Number(params.brokerMarginPerLot.toFixed(2))
        : Number((unitPrice * lotSize).toFixed(2));

    // Realistic transaction cost estimate per lot (brokerage + statutory taxes)
    const chargesForQty = (qty: number): number => {
      if (instrumentType === 'OPTIONS') {
        const lots = Math.max(1, Math.round(qty / lotSize));
        if (params.estimatedChargesPerLot && params.estimatedChargesPerLot > 0) {
          return Number((params.estimatedChargesPerLot * lots).toFixed(2));
        }
        // Flat ₹40 round-trip brokerage + STT (0.1% on sell premium) + NSE txn + GST
        const sellVal = Math.max(0, slUnitPrice) * qty;
        const turn = (unitPrice + Math.max(0, slUnitPrice)) * qty;
        return Number((40 + sellVal * 0.001 + turn * 0.00053 + 7.2).toFixed(2));
      }
      return calculateIndianEquityCharges(unitPrice, slUnitPrice, qty, 'LONG', 'INTRADAY').totalCharges;
    };

    const maxInstrumentCapRs = Number(
      ((snapshot.totalCapital * Math.max(1, Math.min(100, config.maxInstrumentExposurePct))) / 100).toFixed(2)
    );
    const maxCapitalCap = Math.max(
      0,
      Math.min(snapshot.availableCapitalForNewEntries, snapshot.maxAllocationPerTradeRs, maxInstrumentCapRs)
    );

    // Core formula: Risk Amount = Configured Risk Capital × Risk %, Quantity = Risk Amount ÷ Risk Per Unit
    const riskAmountRs = snapshot.maxRiskPerTradeRs;
    const rawQtyByRisk = Math.floor(riskAmountRs / riskPerUnit);
    const rawLotsByRisk = Math.floor(rawQtyByRisk / lotSize);
    const rawLotsByCapital = marginPerLot > 0 ? Math.floor(maxCapitalCap / marginPerLot) : 0;

    // Refine downward if round-trip transaction costs push total risk or margin over limits
    let lots = Math.min(rawLotsByRisk, rawLotsByCapital);
    while (lots > 0) {
      const q = lots * lotSize;
      const estChg = chargesForQty(q);
      const totalRiskWithCharges = riskPerUnit * q + estChg;
      const totalMarginWithCharges = lots * marginPerLot + estChg;
      if (totalRiskWithCharges <= riskAmountRs + 0.01 && totalMarginWithCharges <= maxCapitalCap + 0.01) {
        break;
      }
      lots -= 1;
    }

    const quantity = lots * lotSize;
    const checkQty = Math.max(quantity, lotSize);
    const estCharges = chargesForQty(checkQty);
    const capitalRequired = Number((checkQty * unitPrice).toFixed(2));
    const marginRequired = Number((Math.max(lots, 1) * marginPerLot).toFixed(2));
    const riskRequired = Number((checkQty * riskPerUnit + estCharges).toFixed(2));

    // 7-Point Phase 12B/12C Validation Checklist
    const availOk = marginRequired + estCharges <= snapshot.availableCapitalForNewEntries + 0.01;
    const allocOk = marginRequired <= snapshot.maxAllocationPerTradeRs + 0.01;
    const instExpOk = marginRequired <= maxInstrumentCapRs + 0.01;
    const riskOk = riskRequired <= riskAmountRs + 0.01;
    const lotOk = quantity >= lotSize && quantity % lotSize === 0;
    const chargesOk = estCharges < Math.max(1, riskAmountRs);
    const restrictionOk = !isRestricted;

    checks.push(
      {
        label: 'Required Margin & Broker Margin',
        passed: availOk,
        detail: `Required ₹${(marginRequired + estCharges).toLocaleString('en-IN')} vs Available ₹${snapshot.availableCapitalForNewEntries.toLocaleString('en-IN')}.`,
      },
      {
        label: 'Available Funds Check',
        passed: snapshot.availableCapitalForNewEntries > 0 && availOk,
        detail: `Available ₹${snapshot.availableCapitalForNewEntries.toLocaleString('en-IN')} after ₹${snapshot.totalReservedCapital.toLocaleString('en-IN')} reserved.`,
      },
      {
        label: 'Lot-Size & Quantity Rounding',
        passed: lotOk,
        detail: lotOk
          ? `${quantity} qty (${lots} lot × ${lotSize}) rounded down cleanly.`
          : `Minimum 1 lot (${lotSize}) cannot fit within configured risk/capital limits.`,
      },
      {
        label: 'Estimated Transaction Costs',
        passed: chargesOk,
        detail: `Est. round-trip charges ₹${estCharges.toFixed(2)} included in risk & funds validation.`,
      },
      {
        label: 'Maximum Capital Allocation',
        passed: allocOk && instExpOk,
        detail: `Margin ₹${marginRequired.toLocaleString('en-IN')} vs Max Allocation ₹${snapshot.maxAllocationPerTradeRs.toLocaleString('en-IN')} (${config.maxAllocationPctPerTrade}%).`,
      },
      {
        label: 'Maximum Permitted Risk',
        passed: riskOk,
        detail:
          instrumentType === 'OPTIONS'
            ? `Option premium risk (₹${riskPerUnit} × ${checkQty} + ₹${estCharges.toFixed(0)} chg = ₹${riskRequired.toFixed(2)}) vs Max Risk ₹${riskAmountRs.toFixed(2)}.`
            : `Equity SL risk (₹${riskPerUnit} × ${checkQty} + ₹${estCharges.toFixed(0)} chg = ₹${riskRequired.toFixed(2)}) vs Max Risk ₹${riskAmountRs.toFixed(2)}.`,
      },
      {
        label: 'Instrument Restriction Check',
        passed: restrictionOk,
        detail: restrictionOk
          ? `${cleanSym || instrumentType} permitted for automated sizing.`
          : `${cleanSym} is on your restricted instruments list.`,
      }
    );

    const allowed = checks.every((c) => c.passed);
    let reason: string | undefined;
    if (!allowed) {
      if (!restrictionOk) {
        reason = `${cleanSym} is restricted from automated execution.`;
      } else if (!riskOk) {
        reason = `Minimum lot (${lotSize}) risk ₹${riskRequired.toFixed(2)} (incl. ₹${estCharges.toFixed(0)} charges) exceeds max risk per trade ₹${riskAmountRs.toFixed(2)}. Trade rejected instead of increasing risk.`;
      } else if (!allocOk || !instExpOk) {
        reason = `Minimum lot margin ₹${marginRequired.toLocaleString('en-IN')} exceeds max capital allocation ₹${Math.min(snapshot.maxAllocationPerTradeRs, maxInstrumentCapRs).toLocaleString('en-IN')}.`;
      } else if (!availOk) {
        reason = `Insufficient available capital (need ₹${(marginRequired + estCharges).toFixed(0)}, available ₹${snapshot.availableCapitalForNewEntries.toFixed(0)}).`;
      } else {
        reason = 'Position sizing validation failed.';
      }
    }

    return {
      instrumentType,
      allowed,
      quantity: allowed ? quantity : 0,
      lots: allowed ? lots : 0,
      lotSize,
      riskPerUnit,
      capitalRequired,
      marginRequired,
      estimatedCharges: estCharges,
      riskRequired,
      effectiveAllocationPct:
        snapshot.totalCapital > 0
          ? Number(((marginRequired / snapshot.totalCapital) * 100).toFixed(2))
          : 0,
      effectiveRiskPct:
        snapshot.totalCapital > 0
          ? Number(((riskRequired / snapshot.totalCapital) * 100).toFixed(2))
          : 0,
      checks,
      reason,
    };
  }

  private rejectSizing(
    instrumentType: 'EQUITY' | 'OPTIONS',
    lotSize: number,
    reason: string
  ): PositionSizingResult {
    return {
      instrumentType,
      allowed: false,
      quantity: 0,
      lots: 0,
      lotSize,
      riskPerUnit: 0,
      capitalRequired: 0,
      marginRequired: 0,
      estimatedCharges: 0,
      riskRequired: 0,
      effectiveAllocationPct: 0,
      effectiveRiskPct: 0,
      checks: [{ label: 'Input Validation', passed: false, detail: reason }],
      reason,
    };
  }
}

export const capitalAllocationManager = new CapitalAllocationManager();
