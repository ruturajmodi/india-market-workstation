import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  CapitalAllocationSnapshot,
  ExecutionLockCheck,
  ExecutionLockState,
  WeeklyLossStatus,
} from '../../types/autoTrading';
import { PaperOrder, PaperPosition, RiskGuardState } from '../../types/trading';

export interface ExecutionLockPrecheckInput {
  holder: string;
  symbol?: string;
  requiredCapital?: number;
  positions: PaperPosition[];
  orders: PaperOrder[];
  dailyCounter: AutoDailySessionCounter;
  capitalSnapshot: CapitalAllocationSnapshot;
  weeklyLoss: WeeklyLossStatus;
  dailyNetPnl: number;
  config: AutoCapitalConfig;
  riskGuard: RiskGuardState;
}

export interface ExecutionLockAcquireResult {
  acquired: boolean;
  token: string | null;
  reason?: string;
  checks: ExecutionLockCheck[];
}

/**
 * Phase 12H Dedicated Atomic Execution Lock Manager.
 * Guarantees only ONE execution request passes at a time across all strategies,
 * preventing race conditions and blocking entries whenever execution state is uncertain.
 */
export class ExecutionLockManager {
  private locked = false;
  private activeToken: string | null = null;
  private holder: string | null = null;
  private acquiredAt: string | null = null;
  private uncertainExecutionBlocked = false;
  private uncertainReason: string | null = null;
  private lastCheckPassed = true;
  private lastChecks: ExecutionLockCheck[] = [];
  private lastCheckedAt: string | null = null;

  public getState(): ExecutionLockState {
    return {
      locked: this.locked,
      holder: this.holder,
      acquiredAt: this.acquiredAt,
      uncertainExecutionBlocked: this.uncertainExecutionBlocked,
      uncertainReason: this.uncertainReason,
      lastCheckPassed: this.lastCheckPassed,
      lastChecks: this.lastChecks,
      lastCheckedAt: this.lastCheckedAt,
    };
  }

  public isLocked(): boolean {
    return this.locked;
  }

  public markUncertainState(reason: string): void {
    this.uncertainExecutionBlocked = true;
    this.uncertainReason = reason;
  }

  public clearUncertainState(): void {
    this.uncertainExecutionBlocked = false;
    this.uncertainReason = null;
  }

  public evaluatePrechecks(input: ExecutionLockPrecheckInput): ExecutionLockCheck[] {
    const openPositions = input.positions.filter(
      (p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'
    );
    const pendingOrders = input.orders.filter((o) => o.status === 'PENDING');
    const totalActive = openPositions.length + pendingOrders.length;

    const noOtherInFlight = !this.locked;
    const noUncertain =
      !this.uncertainExecutionBlocked && !input.dailyCounter.reconciliationRequired;
    const posCountOk = openPositions.length < input.config.maxSimultaneousPositions;
    const pendingOk = totalActive < input.config.maxSimultaneousPositions;
    const dailyOk = input.dailyCounter.remainingDailySlots > 0;
    const reqCap = input.requiredCapital ?? 1;
    const capitalOk = input.capitalSnapshot.availableCapitalForNewEntries >= reqCap;
    const dailyLossBreached = input.dailyNetPnl <= -Math.abs(input.config.maxDailyLossRs);
    const riskOk =
      !input.riskGuard.killSwitchActive &&
      !dailyLossBreached &&
      !input.weeklyLoss.breached &&
      (!input.riskGuard.dailyLocked || input.riskGuard.manualOverrideActive);

    const maxInstExp =
      (input.capitalSnapshot.totalCapital * input.config.maxInstrumentExposurePct) / 100;
    const dupSym = Boolean(
      input.symbol &&
        (openPositions.some((p) => p.symbol === input.symbol) ||
          pendingOrders.some((o) => o.symbol === input.symbol))
    );
    const exposureOk = !dupSym && reqCap <= maxInstExp + 0.01;

    return [
      {
        key: 'CONCURRENT_LOCK',
        label: '1. No Concurrent Entry In-Flight',
        passed: noOtherInFlight && noUncertain,
        detail: !noOtherInFlight
          ? `Execution lock held by ${this.holder}.`
          : !noUncertain
          ? `Blocked pending reconciliation: ${this.uncertainReason || 'Uncertain order status'}.`
          : 'Atomic lock available & state reconciled.',
      },
      {
        key: 'POSITION_COUNT',
        label: '2. Open Position Limit (WAIT Policy)',
        passed: posCountOk,
        detail: `${openPositions.length} / ${input.config.maxSimultaneousPositions} simultaneous open position(s).`,
      },
      {
        key: 'PENDING_ORDERS',
        label: '3. Pending Entry Orders Capacity',
        passed: pendingOk,
        detail: `${pendingOrders.length} pending order(s); total active exposure ${totalActive}/${input.config.maxSimultaneousPositions}.`,
      },
      {
        key: 'DAILY_LIMIT',
        label: '4. Daily Completed Entry Limit',
        passed: dailyOk,
        detail: `${input.dailyCounter.globalCompletedEntries}/${input.dailyCounter.maxDailyCompletedEntries} used (${input.dailyCounter.remainingDailySlots} slots left).`,
      },
      {
        key: 'CAPITAL_AVAILABILITY',
        label: '5. Capital Availability',
        passed: capitalOk,
        detail: `Available ₹${input.capitalSnapshot.availableCapitalForNewEntries.toLocaleString('en-IN')} for new entry.`,
      },
      {
        key: 'RISK_LIMITS',
        label: '6. Daily/Weekly Risk & Kill Switch',
        passed: riskOk,
        detail: input.riskGuard.killSwitchActive
          ? 'Emergency Kill Switch ACTIVE.'
          : dailyLossBreached
          ? `Daily loss cap (-₹${input.config.maxDailyLossRs}) breached.`
          : input.weeklyLoss.breached
          ? `Weekly loss cap (-₹${input.config.maxWeeklyLossRs}) breached.`
          : 'Daily loss, weekly loss & Kill Switch clear.',
      },
      {
        key: 'INSTRUMENT_EXPOSURE',
        label: '7. Instrument Exposure & Duplicate Guard',
        passed: exposureOk,
        detail: dupSym
          ? `Duplicate exposure in ${input.symbol}.`
          : `Exposure within ${input.config.maxInstrumentExposurePct}% instrument cap.`,
      },
    ];
  }

  /**
   * Atomically acquires the execution lock ONLY if all 7 mandatory checks pass
   * (or acquires for cycle evaluation if `skipCapacityChecks` is true for queue management only).
   */
  public acquire(
    input: ExecutionLockPrecheckInput,
    options: { allowQueueManagementOnly?: boolean } = {}
  ): ExecutionLockAcquireResult {
    const nowIso = new Date().toISOString();
    const checks = this.evaluatePrechecks(input);
    this.lastChecks = checks;
    this.lastCheckedAt = nowIso;

    if (this.locked) {
      this.lastCheckPassed = false;
      return {
        acquired: false,
        token: null,
        reason: `Atomic execution lock busy (held by ${this.holder}). Race condition prevented.`,
        checks,
      };
    }

    if (this.uncertainExecutionBlocked || input.dailyCounter.reconciliationRequired) {
      this.lastCheckPassed = false;
      return {
        acquired: false,
        token: null,
        reason: `Execution state uncertain (${this.uncertainReason || 'unreconciled pending order'}). Blocked until reconciliation completes.`,
        checks,
      };
    }

    const failed = checks.filter((c) => !c.passed);
    if (!options.allowQueueManagementOnly && failed.length > 0) {
      this.lastCheckPassed = false;
      return {
        acquired: false,
        token: null,
        reason: failed[0].detail,
        checks,
      };
    }

    const token = `lock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.locked = true;
    this.activeToken = token;
    this.holder = input.holder;
    this.acquiredAt = nowIso;
    this.lastCheckPassed = failed.length === 0;

    return {
      acquired: true,
      token,
      checks,
    };
  }

  public release(token: string | null): void {
    if (!token || token !== this.activeToken) return;
    this.locked = false;
    this.activeToken = null;
    this.holder = null;
    this.acquiredAt = null;
  }
}

export const executionLockManager = new ExecutionLockManager();
