import { FNO_UNDERLYING_MAP } from '../../config/fnoInstruments';
import { NSE_STOCK_MAP } from '../../config/nseUniverse';
import { QueuedAutoSignal } from '../../types/autoTrading';
import {
  BrokerAccountProfile,
  BrokerFundsMargin,
} from '../../types/broker';
import {
  BrokerPositionMismatch,
  LiveModeConfig,
  LiveRestartCheckpoint,
  LiveSafetyStatus,
  LiveValidationGateResult,
  LiveValidationResult,
} from '../../types/liveTrading';
import { DataFreshness, MarketSessionInfo } from '../../types/market';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
  OrderSide,
} from '../../types/trading';

const INDEX_SYMBOLS = new Set(['NIFTY 50', 'BANK NIFTY', 'SENSEX', 'FINNIFTY', 'MIDCAP NIFTY']);

export function isLiveComplianceComplete(config: LiveModeConfig): boolean {
  const c = config.complianceChecklist;
  return Boolean(
    c.officialBrokerApiVerified &&
      c.sebiAlgoTaggingReviewed &&
      c.staticIpAndHostingVerified &&
      c.orderRateLimitsUnderstood &&
      c.manualKillSwitchAndRiskAccepted
  );
}

export interface LiveEntryValidationInput {
  liveConfig: LiveModeConfig;
  brokerStatus: BrokerConnectionStatus | null;
  brokerProfile: BrokerAccountProfile | null;
  brokerFunds: BrokerFundsMargin | null;
  brokerPositions: BrokerPositionRecord[];
  brokerOrders: BrokerOrderRecord[];
  safetyStatus: LiveSafetyStatus;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  /** Candidate order / signal properties */
  symbol: string;
  side: OrderSide;
  quantity: number;
  entryPrice: number;
  stopLoss: number;
  isFno?: boolean;
  dataFreshness: DataFreshness;
  signalGeneratedAt: string;
  queueRevalidatedAt: string | null;
  queuedSignal?: QueuedAutoSignal | null;
  dailyCompletedLiveEntries: number;
  dailyLiveRealizedPnl: number;
  weeklyLiveRealizedPnl: number;
  now?: Date;
}

/**
 * Phase 16 Controlled Live Trading Engine & Execution Safety Guard.
 *
 * Implements:
 * - All 12 Mandatory Live Validation Checks before every live entry
 * - Partial-fill active exposure detection (blocks new entries unless explicitly approved)
 * - Broker-position mismatch detection & application-restart reconciliation gating
 * - Explicit fault-handling policy (never assumes API ACK = filled)
 */
export class ControlledLiveTradingEngine {
  /**
   * Evaluates Execution Safety faults:
   * - Application restart during open/pending live trade
   * - Partially filled entry treated as active exposure
   * - Uncertain / timed-out orders
   * - Broker-position vs. local-expected mismatches
   */
  public evaluateSafetyStatus(params: {
    liveConfig: LiveModeConfig;
    brokerPositions: BrokerPositionRecord[];
    brokerOrders: BrokerOrderRecord[];
    uncertainOrderCount: number;
    restartCheckpoint: LiveRestartCheckpoint | null;
    currentBootId: string;
  }): LiveSafetyStatus {
    const blockingReasons: string[] = [];

    // 1. Application restart check during an active or pending live trade
    const hadActiveBeforeRestart = Boolean(
      params.restartCheckpoint &&
        params.restartCheckpoint.bootId !== params.currentBootId &&
        !params.restartCheckpoint.reconciledAfterBoot &&
        (params.restartCheckpoint.expectedOpenPositions.length > 0 ||
          params.restartCheckpoint.pendingClientOrderIds.length > 0)
    );
    if (hadActiveBeforeRestart) {
      blockingReasons.push(
        'Application restarted while a live position or pending order was active. Reconcile broker books before placing new orders.'
      );
    }

    // 2. Partially filled entry MUST be treated as active exposure (unless explicitly overridden)
    const partialOrders = params.brokerOrders.filter(
      (o) =>
        o.status === 'PARTIALLY_FILLED' ||
        ((o.status === 'OPEN' || o.status === 'PENDING') && (o.filledQuantity ?? 0) > 0)
    );
    const partialFillSymbols = Array.from(new Set(partialOrders.map((o) => o.symbol)));
    const partialFillExposureActive = partialFillSymbols.length > 0;
    if (partialFillExposureActive && !params.liveConfig.allowEntryWithPartialFill) {
      blockingReasons.push(
        `Partially filled live entry active (${partialFillSymbols.join(', ')}). Treated as active exposure — no new entry until closed & reconciled.`
      );
    }

    // 3. Uncertain / timed-out orders
    const uncertainFromBook = params.brokerOrders.filter((o) => o.status === 'TIMEOUT_UNCERTAIN').length;
    const totalUncertain = Math.max(params.uncertainOrderCount, uncertainFromBook);
    if (totalUncertain > 0) {
      blockingReasons.push(
        `${totalUncertain} uncertain/timed-out live order(s) pending broker order-book reconciliation.`
      );
    }

    // 4. Broker-position vs. local-checkpoint mismatch detection
    const mismatches: BrokerPositionMismatch[] = [];
    if (params.restartCheckpoint) {
      const brokerQtyMap = new Map<string, number>();
      for (const bp of params.brokerPositions) {
        if (bp.quantity !== 0) {
          brokerQtyMap.set(bp.symbol.toUpperCase(), (brokerQtyMap.get(bp.symbol.toUpperCase()) || 0) + bp.quantity);
        }
      }
      const localQtyMap = new Map<string, number>();
      for (const lp of params.restartCheckpoint.expectedOpenPositions) {
        const signed = lp.side === 'BUY' ? Math.abs(lp.quantity) : -Math.abs(lp.quantity);
        localQtyMap.set(lp.symbol.toUpperCase(), signed);
      }

      const allSyms = new Set<string>([...brokerQtyMap.keys(), ...localQtyMap.keys()]);
      for (const sym of allSyms) {
        const bq = brokerQtyMap.get(sym) || 0;
        const lq = localQtyMap.get(sym) || 0;
        if (bq !== lq) {
          mismatches.push({
            symbol: sym,
            localExpectedQty: lq,
            brokerActualQty: bq,
            reason:
              bq !== 0 && lq === 0
                ? `Unexpected open broker position (${bq} qty) not tracked locally.`
                : lq !== 0 && bq === 0
                ? `Local checkpoint expected ${lq} qty, but broker reports 0 (closed externally).`
                : `Quantity mismatch: local ${lq} vs broker ${bq}.`,
            severity: 'CRITICAL',
          });
        }
      }
    }

    if (mismatches.length > 0) {
      blockingReasons.push(
        `${mismatches.length} broker-position mismatch(es) detected (${mismatches
          .map((m) => m.symbol)
          .join(', ')}). Reconcile before resuming live entries.`
      );
    }

    return {
      restartReconciliationRequired: hadActiveBeforeRestart,
      partialFillExposureActive,
      partialFillSymbols,
      uncertainOrdersCount: totalUncertain,
      positionMismatches: mismatches,
      hasBlockingFault: blockingReasons.length > 0,
      blockingReasons,
    };
  }

  /**
   * Runs ALL 12 Mandatory Live Validation Checks before every controlled live entry.
   */
  public evaluateMandatoryLiveValidation(input: LiveEntryValidationInput): LiveValidationResult {
    const now = input.now || new Date();
    const nowMs = now.getTime();
    const cfg = input.liveConfig;
    const cleanSym = input.symbol.toUpperCase().trim();
    const gates: LiveValidationGateResult[] = [];

    // 1. Broker connection is active (and explicit live activation + compliance + account confirmation met)
    const complianceOk = isLiveComplianceComplete(cfg);
    const accountMatches = Boolean(
      cfg.confirmedAccountUserId &&
        (!input.brokerProfile || input.brokerProfile.userId === cfg.confirmedAccountUserId)
    );
    const brokerActive = Boolean(
      input.isOnline &&
        cfg.enabled &&
        cfg.activationPhraseConfirmed &&
        complianceOk &&
        accountMatches &&
        input.brokerStatus?.connected &&
        input.brokerStatus?.authorizedForLiveOrders
    );

    let brokerDetail = 'Broker connected, live mode explicitly authorized & SEBI/broker compliance confirmed.';
    if (!input.isOnline) brokerDetail = 'Network disconnected — live entries blocked.';
    else if (!cfg.enabled || !cfg.activationPhraseConfirmed) brokerDetail = 'Live Mode is disabled by default; explicit activation required.';
    else if (!complianceOk) brokerDetail = 'Complete all 5 SEBI/exchange & broker compliance checks first.';
    else if (!accountMatches) brokerDetail = 'Confirm your authenticated broker Account User ID before live activation.';
    else if (!input.brokerStatus?.connected) brokerDetail = 'Broker API session is not connected.';
    else if (!input.brokerStatus?.authorizedForLiveOrders) brokerDetail = 'Backend ENABLE_LIVE_TRADING is false (live order routing locked on server).';

    gates.push({
      key: 'BROKER_CONNECTION_ACTIVE',
      order: 1,
      label: '1. Broker Connection Active & Authorized',
      passed: brokerActive,
      detail: brokerDetail,
    });

    // 2. Market data is fresh (strictly LIVE for live trading — never DEMO, STALE, or UNAVAILABLE)
    const freshOk = input.dataFreshness === 'LIVE';
    gates.push({
      key: 'MARKET_DATA_FRESH',
      order: 2,
      label: '2. Market Data Freshness (LIVE Only)',
      passed: freshOk,
      detail: freshOk
        ? 'Real-time LIVE market data verified.'
        : `Data freshness is "${input.dataFreshness}". Live entries strictly require fresh LIVE exchange quotes.`,
    });

    // 3. Instrument is valid
    const fnoSpec = FNO_UNDERLYING_MAP[cleanSym];
    const eqKnown = Boolean(NSE_STOCK_MAP[cleanSym] || INDEX_SYMBOLS.has(cleanSym) || fnoSpec);
    const instOk = Boolean(cleanSym) && (input.isFno ? Boolean(fnoSpec) : eqKnown);
    gates.push({
      key: 'INSTRUMENT_VALID',
      order: 3,
      label: '3. Instrument Validity',
      passed: instOk,
      detail: instOk
        ? `${cleanSym} verified in official NSE/BSE ${input.isFno ? 'F&O' : 'Equity'} master.`
        : `"${cleanSym || 'EMPTY'}" is not a verified ${input.isFno ? 'F&O' : 'NSE/BSE'} instrument.`,
    });

    // 4. Session permits the order
    const sessionOk = input.sessionInfo.isTradingOpen;
    gates.push({
      key: 'SESSION_PERMITS_ORDER',
      order: 4,
      label: '4. Exchange Session Open',
      passed: sessionOk,
      detail: sessionOk
        ? `Regular NSE/BSE session active (${input.sessionInfo.istTimeFormatted}).`
        : `Session "${input.sessionInfo.label}" does not permit automated live entry.`,
    });

    // 5. Signal is still valid (not expired, valid SL orientation)
    const sigAgeMin = Math.max(0, (nowMs - Date.parse(input.signalGeneratedAt)) / 60000);
    const slOriented =
      input.stopLoss > 0 &&
      (input.side === 'BUY' ? input.stopLoss < input.entryPrice : input.stopLoss > input.entryPrice);
    const sigNotExpired =
      (!input.queuedSignal || Date.parse(input.queuedSignal.expiryTimestamp) > nowMs) &&
      sigAgeMin <= 20;
    const sigValid = slOriented && sigNotExpired;
    gates.push({
      key: 'SIGNAL_STILL_VALID',
      order: 5,
      label: '5. Signal Still Valid & Unexpired',
      passed: sigValid,
      detail: !slOriented
        ? 'Stop-Loss orientation invalid relative to entry price.'
        : !sigNotExpired
        ? `Signal expired or stale (${sigAgeMin.toFixed(1)}m old).`
        : `Signal fresh (${sigAgeMin.toFixed(1)}m old) with valid SL ₹${input.stopLoss.toFixed(2)}.`,
    });

    // 6. Priority queue is revalidated (within last 60 seconds)
    const revalAgeSec = input.queueRevalidatedAt
      ? Math.max(0, (nowMs - Date.parse(input.queueRevalidatedAt)) / 1000)
      : Infinity;
    const queueRevalOk = Number.isFinite(revalAgeSec) && revalAgeSec <= 60;
    gates.push({
      key: 'PRIORITY_QUEUE_REVALIDATED',
      order: 6,
      label: '6. Priority Queue Revalidated',
      passed: queueRevalOk,
      detail: queueRevalOk
        ? `Queue revalidated ${Math.round(revalAgeSec)}s ago.`
        : 'Priority queue has not been freshly revalidated within the last 60s.',
    });

    // 7. No current open position exists (including partially filled active exposure!)
    const activeBrokerPositions = input.brokerPositions.filter((p) => p.quantity !== 0);
    const partialBlocks =
      input.safetyStatus.partialFillExposureActive && !cfg.allowEntryWithPartialFill;
    const noOpenPos =
      activeBrokerPositions.length < cfg.maxSimultaneousPositions && !partialBlocks;
    gates.push({
      key: 'NO_OPEN_POSITION',
      order: 7,
      label: '7. No Open / Partially-Filled Exposure',
      passed: noOpenPos,
      detail: partialBlocks
        ? `Partially filled entry active (${input.safetyStatus.partialFillSymbols.join(', ')}). Treated as active exposure.`
        : activeBrokerPositions.length >= cfg.maxSimultaneousPositions
        ? `${activeBrokerPositions.length}/${cfg.maxSimultaneousPositions} live broker position(s) currently open (WAIT policy).`
        : `0/${cfg.maxSimultaneousPositions} open live positions — slot clear.`,
    });

    // 8. No uncertain pending entry, mismatch, or restart lock exists
    const pendingLiveEntries = input.brokerOrders.filter(
      (o) => o.status === 'PENDING' || o.status === 'OPEN' || o.status === 'TIMEOUT_UNCERTAIN'
    );
    const noUncertain =
      pendingLiveEntries.length === 0 &&
      input.safetyStatus.uncertainOrdersCount === 0 &&
      !input.safetyStatus.restartReconciliationRequired &&
      input.safetyStatus.positionMismatches.length === 0;
    gates.push({
      key: 'NO_UNCERTAIN_PENDING_ENTRY',
      order: 8,
      label: '8. No Uncertain Pending Entry / Mismatch',
      passed: noUncertain,
      detail: input.safetyStatus.restartReconciliationRequired
        ? 'Restart reconciliation required before live entries.'
        : input.safetyStatus.positionMismatches.length > 0
        ? `Broker-position mismatch unresolved (${input.safetyStatus.positionMismatches[0].symbol}).`
        : pendingLiveEntries.length > 0 || input.safetyStatus.uncertainOrdersCount > 0
        ? `${pendingLiveEntries.length} open/pending & ${input.safetyStatus.uncertainOrdersCount} uncertain order(s) exist.`
        : 'Order book reconciled; zero pending or uncertain entries.',
    });

    // 9. Daily trade limit is not exhausted (default 3)
    const dailyOk = input.dailyCompletedLiveEntries < cfg.maxDailyCompletedEntries;
    gates.push({
      key: 'DAILY_TRADE_LIMIT_OK',
      order: 9,
      label: '9. Daily Trade Limit Available',
      passed: dailyOk,
      detail: dailyOk
        ? `${input.dailyCompletedLiveEntries}/${cfg.maxDailyCompletedEntries} live entries used today.`
        : `Daily live trade limit exhausted (${input.dailyCompletedLiveEntries}/${cfg.maxDailyCompletedEntries}).`,
    });

    // 10. Capital and broker margin are sufficient
    const requiredFunds = Number((input.entryPrice * Math.max(0, input.quantity)).toFixed(2));
    const maxAllocRs = Number(((cfg.liveCapital * cfg.maxAllocationPctPerTrade) / 100).toFixed(2));
    const brokerAvailMargin = input.brokerFunds?.equityAvailableMargin ?? 0;
    const marginOk =
      requiredFunds > 0 &&
      requiredFunds <= maxAllocRs + 0.01 &&
      Boolean(input.brokerFunds) &&
      brokerAvailMargin >= requiredFunds;
    gates.push({
      key: 'CAPITAL_AND_MARGIN_SUFFICIENT',
      order: 10,
      label: '10. Capital & Broker Margin Sufficient',
      passed: marginOk,
      detail: !input.brokerFunds
        ? 'Broker funds & margin not reconciled yet.'
        : requiredFunds > maxAllocRs
        ? `Required ₹${requiredFunds.toLocaleString('en-IN')} exceeds max live allocation ₹${maxAllocRs.toLocaleString('en-IN')} (${cfg.maxAllocationPctPerTrade}%).`
        : brokerAvailMargin < requiredFunds
        ? `Broker available margin ₹${brokerAvailMargin.toLocaleString('en-IN')} < required ₹${requiredFunds.toLocaleString('en-IN')}.`
        : `Broker margin ₹${brokerAvailMargin.toLocaleString('en-IN')} covers ₹${requiredFunds.toLocaleString('en-IN')}.`,
    });

    // 11. Risk limits satisfied (per-trade risk %, daily loss, weekly loss, emergency stop-all-new-orders)
    const maxRiskRs = Number(((cfg.liveCapital * cfg.maxRiskPctPerTrade) / 100).toFixed(2));
    const tradeRiskRs = Number((Math.abs(input.entryPrice - input.stopLoss) * Math.max(0, input.quantity)).toFixed(2));
    const dailyLossHit = input.dailyLiveRealizedPnl <= -Math.abs(cfg.maxDailyLossRs);
    const weeklyLossHit = input.weeklyLiveRealizedPnl <= -Math.abs(cfg.maxWeeklyLossRs);
    const riskOk =
      !cfg.emergencyStopNewOrders &&
      !dailyLossHit &&
      !weeklyLossHit &&
      tradeRiskRs > 0 &&
      tradeRiskRs <= maxRiskRs + 0.01;
    gates.push({
      key: 'RISK_LIMITS_SATISFIED',
      order: 11,
      label: '11. Risk Limits & Emergency Stop Clear',
      passed: riskOk,
      detail: cfg.emergencyStopNewOrders
        ? 'Emergency Stop-All-New-Orders control is ACTIVE.'
        : dailyLossHit
        ? `Live daily loss limit (-₹${cfg.maxDailyLossRs}) breached.`
        : weeklyLossHit
        ? `Live weekly loss limit (-₹${cfg.maxWeeklyLossRs}) breached.`
        : tradeRiskRs > maxRiskRs
        ? `Trade risk ₹${tradeRiskRs.toFixed(2)} exceeds max live risk ₹${maxRiskRs.toFixed(2)} (${cfg.maxRiskPctPerTrade}%).`
        : `Trade risk ₹${tradeRiskRs.toFixed(2)} within ₹${maxRiskRs.toFixed(2)} cap; daily/weekly caps clear.`,
    });

    // 12. Order quantity is valid (positive integer & exact lot-size multiple for F&O)
    const lotSize = input.isFno ? fnoSpec?.lotSize ?? 1 : 1;
    const qtyOk =
      Number.isInteger(input.quantity) &&
      input.quantity > 0 &&
      input.quantity % lotSize === 0;
    gates.push({
      key: 'ORDER_QUANTITY_VALID',
      order: 12,
      label: '12. Order Quantity & Lot Size Valid',
      passed: qtyOk,
      detail: qtyOk
        ? `Quantity ${input.quantity} valid (lot size ${lotSize}).`
        : `Invalid quantity ${input.quantity} (must be positive integer multiple of lot ${lotSize}).`,
    });

    const failed = gates.filter((g) => !g.passed);
    return {
      valid: failed.length === 0,
      gates,
      reasons: failed.map((g) => `${g.label}: ${g.detail}`),
      evaluatedAt: now.toISOString(),
    };
  }
}

export const controlledLiveTradingEngine = new ControlledLiveTradingEngine();
