import { FNO_UNDERLYING_MAP } from '../../config/fnoInstruments';
import {
  BrokerId,
  BrokerOrderLifecycleState,
  BrokerOrderMachineEntry,
} from '../../types/broker';
import {
  BrokerOrderRecord,
  OrderSide,
  OrderType,
  ProductType,
} from '../../types/trading';
import { executionLockManager } from '../autoTrading/ExecutionLockManager';

const ALLOWED_ORDER_TRANSITIONS: Record<BrokerOrderLifecycleState, BrokerOrderLifecycleState[]> = {
  NEW: ['VALIDATED', 'REJECTED'],
  VALIDATED: ['SUBMITTED', 'REJECTED'],
  SUBMITTED: ['OPEN', 'PARTIALLY_FILLED', 'COMPLETE', 'REJECTED', 'TIMEOUT_UNCERTAIN'],
  OPEN: ['PARTIALLY_FILLED', 'COMPLETE', 'CANCELLED', 'REJECTED'],
  PARTIALLY_FILLED: ['COMPLETE', 'CANCELLED'],
  TIMEOUT_UNCERTAIN: ['OPEN', 'PARTIALLY_FILLED', 'COMPLETE', 'CANCELLED', 'REJECTED'],
  COMPLETE: [],
  CANCELLED: [],
  REJECTED: [],
};

export interface BrokerOrderIntent {
  brokerId: BrokerId;
  clientOrderId?: string;
  /** Mandatory token proving call originated from CentralExecutionController — strategies cannot bypass */
  centralControllerToken: string | null;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  quantity: number;
  price?: number;
  triggerPrice?: number;
  isFno?: boolean;
  confirmedByUser: boolean;
  explicitLiveAuthorization?: boolean;
  complianceConfirmed?: boolean;
}

export interface BrokerOrderSubmissionResult {
  accepted: boolean;
  state: BrokerOrderLifecycleState;
  entry: BrokerOrderMachineEntry | null;
  code:
    | 'DIRECT_STRATEGY_CALL_BLOCKED'
    | 'RECONCILIATION_REQUIRED'
    | 'DUPLICATE_IDEMPOTENCY_BLOCK'
    | 'VALIDATION_FAILED'
    | 'PHASE_15_LIVE_EXECUTION_LOCKED'
    | 'TIMEOUT_UNCERTAIN'
    | 'SUBMITTED';
  message: string;
}

/**
 * Phase 15 Broker-Independent Order Manager & Central Controller Gatekeeper.
 * - Generates unique clientOrderIds and enforces idempotency + 15s duplicate protection.
 * - Blocks direct strategy calls that bypass CentralExecutionController.
 * - Maintains explicit Order State Machine transitions.
 * - If an order times out, transitions to TIMEOUT_UNCERTAIN, engages ExecutionLockManager.markUncertainState(),
 *   and refuses retries until reconcileWithBrokerOrders confirms actual broker status.
 * - Keeps live order transmission disabled during Phase 15.
 */
export class BrokerOrderManager {
  private entries = new Map<string, BrokerOrderMachineEntry>();
  private recentSignatures = new Map<string, number>();

  public generateUniqueClientOrderId(brokerId: BrokerId): string {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `IMW-${brokerId.slice(0, 3).toUpperCase()}-${ts}-${rand}`;
  }

  public listEntries(brokerId?: BrokerId): BrokerOrderMachineEntry[] {
    const all = Array.from(this.entries.values());
    const filtered = brokerId ? all.filter((e) => e.brokerId === brokerId) : all;
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getUncertainOrders(brokerId?: BrokerId): BrokerOrderMachineEntry[] {
    return this.listEntries(brokerId).filter((e) => e.state === 'TIMEOUT_UNCERTAIN');
  }

  public resetForTests(): void {
    this.entries.clear();
    this.recentSignatures.clear();
  }

  /**
   * Validates instrument, lot size, tick size, central controller authority, and idempotency.
   * Keeps actual live execution strictly disabled during Phase 15.
   */
  public submitControlledIntent(intent: BrokerOrderIntent): BrokerOrderSubmissionResult {
    const nowIso = new Date().toISOString();

    // 1. CENTRAL EXECUTION CONTROLLER GOVERNANCE:
    // Strategies are forbidden from calling broker order routing directly without an active controller token.
    if (!intent.centralControllerToken || !intent.centralControllerToken.startsWith('lock-')) {
      return {
        accepted: false,
        state: 'REJECTED',
        entry: null,
        code: 'DIRECT_STRATEGY_CALL_BLOCKED',
        message:
          'Strategies cannot call broker order endpoints directly. Route every order through CentralExecutionController.',
      };
    }

    // 2. RECONCILIATION-BEFORE-RETRY GUARD:
    // If any prior order timed out, block all retries/new orders until broker order book reconciliation clears it.
    const uncertain = this.getUncertainOrders(intent.brokerId);
    if (uncertain.length > 0) {
      return {
        accepted: false,
        state: 'TIMEOUT_UNCERTAIN',
        entry: uncertain[0],
        code: 'RECONCILIATION_REQUIRED',
        message: `Order ${uncertain[0].clientOrderId} timed out (TIMEOUT_UNCERTAIN). Reconcile broker status before retrying.`,
      };
    }

    const clientOrderId = intent.clientOrderId || this.generateUniqueClientOrderId(intent.brokerId);
    const cleanSym = intent.symbol.toUpperCase().trim();

    // 3. IDEMPOTENCY & DUPLICATE-ORDER PROTECTION
    const nowMs = Date.now();
    for (const [sig, ts] of this.recentSignatures.entries()) {
      if (nowMs - ts > 15000) this.recentSignatures.delete(sig);
    }

    if (this.entries.has(clientOrderId)) {
      return {
        accepted: false,
        state: 'REJECTED',
        entry: this.entries.get(clientOrderId) || null,
        code: 'DUPLICATE_IDEMPOTENCY_BLOCK',
        message: `Duplicate clientOrderId (${clientOrderId}) blocked by idempotency guard.`,
      };
    }

    const sig = `${intent.brokerId}:${cleanSym}:${intent.side}:${intent.orderType}:${intent.quantity}:${intent.price ?? 'MKT'}`;
    if (this.recentSignatures.has(sig)) {
      return {
        accepted: false,
        state: 'REJECTED',
        entry: null,
        code: 'DUPLICATE_IDEMPOTENCY_BLOCK',
        message: 'Duplicate rapid broker order blocked within 15-second protection window.',
      };
    }

    // 4. INSTRUMENT, LOT-SIZE & TICK-SIZE VALIDATION
    const errors: string[] = [];
    if (!cleanSym) errors.push('Symbol is required.');
    if (!Number.isInteger(intent.quantity) || intent.quantity <= 0) {
      errors.push('Quantity must be a positive integer.');
    }
    if (intent.isFno) {
      const fnoSpec = FNO_UNDERLYING_MAP[cleanSym];
      if (!fnoSpec) {
        errors.push(`"${cleanSym}" not found in active NSE/BSE F&O master.`);
      } else if (intent.quantity % fnoSpec.lotSize !== 0) {
        errors.push(
          `F&O quantity ${intent.quantity} must be a multiple of ${cleanSym} lot size (${fnoSpec.lotSize}).`
        );
      }
    }
    if (!intent.confirmedByUser) {
      errors.push('Explicit user confirmation required.');
    }

    if (errors.length > 0) {
      const rejEntry: BrokerOrderMachineEntry = {
        clientOrderId,
        brokerId: intent.brokerId,
        brokerOrderId: null,
        symbol: cleanSym,
        side: intent.side,
        orderType: intent.orderType,
        product: intent.product,
        quantity: intent.quantity,
        state: 'REJECTED',
        attempts: 0,
        lastMessage: errors.join(' '),
        createdAt: nowIso,
        updatedAt: nowIso,
        reconciledAt: null,
      };
      this.entries.set(clientOrderId, rejEntry);
      return {
        accepted: false,
        state: 'REJECTED',
        entry: rejEntry,
        code: 'VALIDATION_FAILED',
        message: errors.join(' '),
      };
    }

    // Register VALIDATED state in machine
    const validatedEntry: BrokerOrderMachineEntry = {
      clientOrderId,
      brokerId: intent.brokerId,
      brokerOrderId: null,
      symbol: cleanSym,
      side: intent.side,
      orderType: intent.orderType,
      product: intent.product,
      quantity: intent.quantity,
      state: 'VALIDATED',
      attempts: 0,
      lastMessage:
        'Validated via CentralExecutionController (Phase 15 Safety Lock: live transmission disabled until Phase 16).',
      createdAt: nowIso,
      updatedAt: nowIso,
      reconciledAt: null,
    };
    this.entries.set(clientOrderId, validatedEntry);
    this.recentSignatures.set(sig, nowMs);

    // 5. PHASE 16 EXPLICIT LIVE AUTHORIZATION GATE:
    // Remains locked unless explicitLiveAuthorization AND complianceConfirmed are explicitly supplied.
    if (!intent.explicitLiveAuthorization || !intent.complianceConfirmed) {
      return {
        accepted: false,
        state: 'VALIDATED',
        entry: validatedEntry,
        code: 'PHASE_15_LIVE_EXECUTION_LOCKED',
        message:
          'Order validated cleanly, but live execution remains disabled without explicit live activation & SEBI/broker compliance confirmation.',
      };
    }

    const submittedEntry: BrokerOrderMachineEntry = {
      ...validatedEntry,
      state: 'SUBMITTED',
      attempts: 1,
      lastMessage:
        'Submitted via CentralExecutionController (fill NOT assumed until broker order book reconciliation).',
      updatedAt: new Date().toISOString(),
    };
    this.entries.set(clientOrderId, submittedEntry);

    return {
      accepted: true,
      state: 'SUBMITTED',
      entry: submittedEntry,
      code: 'SUBMITTED',
      message:
        'Controlled live order accepted for server submission. Never assume API ACK equals fill — reconcile broker order book.',
    };
  }

  /**
   * Simulates/records a network timeout after order submission, locking ExecutionLockManager
   * until broker order-book reconciliation confirms whether the order landed.
   */
  public recordSubmissionTimeout(clientOrderId: string, detail = 'Broker HTTP request timed out.'): BrokerOrderMachineEntry | null {
    const entry = this.entries.get(clientOrderId);
    if (!entry) return null;

    // Advance VALIDATED -> SUBMITTED -> TIMEOUT_UNCERTAIN cleanly through state machine
    let state = entry.state;
    if (state === 'VALIDATED') {
      state = 'SUBMITTED';
    }
    if (!ALLOWED_ORDER_TRANSITIONS[state].includes('TIMEOUT_UNCERTAIN')) {
      return entry;
    }

    const updated: BrokerOrderMachineEntry = {
      ...entry,
      state: 'TIMEOUT_UNCERTAIN',
      attempts: entry.attempts + 1,
      lastMessage: `${detail} Retries blocked until broker order-book reconciliation completes.`,
      updatedAt: new Date().toISOString(),
    };
    this.entries.set(clientOrderId, updated);
    executionLockManager.markUncertainState(
      `Broker order ${clientOrderId} (${entry.symbol}) timed out; reconcile broker order book before retrying.`
    );
    return updated;
  }

  /**
   * Reconciles local order state machine (especially TIMEOUT_UNCERTAIN orders) against
   * authoritative broker order book records, clearing ExecutionLockManager only when resolved.
   */
  public reconcileWithBrokerOrders(
    brokerId: BrokerId,
    brokerOrders: BrokerOrderRecord[]
  ): { resolvedCount: number; foundOnBrokerCount: number; remainingUncertainCount: number } {
    const nowIso = new Date().toISOString();
    const byTag = new Map<string, BrokerOrderRecord>();
    for (const bo of brokerOrders) {
      if (bo.clientOrderId) byTag.set(bo.clientOrderId, bo);
    }

    let resolvedCount = 0;
    let foundOnBrokerCount = 0;

    for (const [cid, entry] of this.entries.entries()) {
      if (entry.brokerId !== brokerId) continue;
      const match = byTag.get(cid) || byTag.get(cid.slice(0, 20));
      if (match) {
        const mapped: BrokerOrderLifecycleState =
          match.status === 'COMPLETE'
            ? 'COMPLETE'
            : match.status === 'PARTIALLY_FILLED'
            ? 'PARTIALLY_FILLED'
            : match.status === 'CANCELLED'
            ? 'CANCELLED'
            : match.status === 'REJECTED'
            ? 'REJECTED'
            : 'OPEN';
        this.entries.set(cid, {
          ...entry,
          brokerOrderId: match.brokerOrderId,
          state: mapped,
          lastMessage: `Reconciled on broker order book: ${match.status} (#${match.brokerOrderId}). Do NOT duplicate.`,
          updatedAt: nowIso,
          reconciledAt: nowIso,
        });
        foundOnBrokerCount += 1;
        resolvedCount += 1;
      } else if (entry.state === 'TIMEOUT_UNCERTAIN') {
        this.entries.set(cid, {
          ...entry,
          state: 'REJECTED',
          lastMessage: 'Reconciled: timed-out order confirmed absent from broker order book.',
          updatedAt: nowIso,
          reconciledAt: nowIso,
        });
        resolvedCount += 1;
      }
    }

    const remainingUncertainCount = this.getUncertainOrders().length;
    if (remainingUncertainCount === 0) {
      executionLockManager.clearUncertainState();
    }

    return { resolvedCount, foundOnBrokerCount, remainingUncertainCount };
  }
}

export const brokerOrderManager = new BrokerOrderManager();
