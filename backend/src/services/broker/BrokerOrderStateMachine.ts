import {
  BrokerId,
  BrokerOrderLifecycleState,
  BrokerOrderMachineEntry,
  BrokerOrderRecord,
  BrokerOrderRequest,
} from './BrokerInterface';

const ALLOWED_TRANSITIONS: Record<BrokerOrderLifecycleState, BrokerOrderLifecycleState[]> = {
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

/**
 * Broker-Independent Order State Machine & Idempotency Guard.
 * - Enforces unique clientOrderId idempotency and 15-second duplicate-signature suppression.
 * - Tracks TIMEOUT_UNCERTAIN orders and blocks retries until broker order-book reconciliation confirms status.
 */
class BrokerOrderStateMachine {
  private entries = new Map<string, BrokerOrderMachineEntry>();
  private recentSignatures = new Map<string, number>();

  public listEntries(brokerId?: BrokerId): BrokerOrderMachineEntry[] {
    const all = Array.from(this.entries.values());
    const filtered = brokerId ? all.filter((e) => e.brokerId === brokerId) : all;
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 100);
  }

  public getUncertainEntries(brokerId?: BrokerId): BrokerOrderMachineEntry[] {
    return this.listEntries(brokerId).filter((e) => e.state === 'TIMEOUT_UNCERTAIN');
  }

  public checkIdempotencyAndDuplicate(
    brokerId: BrokerId,
    req: BrokerOrderRequest,
    normalizedSymbol: string
  ): { allowed: boolean; reason?: string } {
    const now = Date.now();
    for (const [sig, ts] of this.recentSignatures.entries()) {
      if (now - ts > 15000) this.recentSignatures.delete(sig);
    }

    // Block if any prior order timed out and has not been reconciled against broker order book
    const uncertain = this.getUncertainEntries(brokerId);
    if (uncertain.length > 0) {
      return {
        allowed: false,
        reason: `Order ${uncertain[0].clientOrderId} timed out (TIMEOUT_UNCERTAIN). Reconcile broker order book before retrying or placing new orders.`,
      };
    }

    const existing = this.entries.get(req.clientOrderId);
    if (existing) {
      return {
        allowed: false,
        reason: `Idempotency block: clientOrderId "${req.clientOrderId}" already processed (state: ${existing.state}).`,
      };
    }

    const signature = `${brokerId}:${normalizedSymbol}:${req.side}:${req.orderType}:${req.quantity}:${req.price ?? 'MKT'}`;
    if (this.recentSignatures.has(signature)) {
      return {
        allowed: false,
        reason: 'Duplicate rapid order signature blocked within 15-second protection window.',
      };
    }

    return { allowed: true };
  }

  public registerValidated(
    brokerId: BrokerId,
    req: BrokerOrderRequest,
    normalizedSymbol: string
  ): BrokerOrderMachineEntry {
    const nowIso = new Date().toISOString();
    const entry: BrokerOrderMachineEntry = {
      clientOrderId: req.clientOrderId,
      brokerId,
      brokerOrderId: null,
      symbol: normalizedSymbol,
      side: req.side,
      quantity: req.quantity,
      state: 'VALIDATED',
      attempts: 0,
      lastMessage: 'Order validated (instrument, lot size, tick & idempotency checks passed).',
      createdAt: nowIso,
      updatedAt: nowIso,
      reconciledAt: null,
    };
    this.entries.set(req.clientOrderId, entry);
    const sig = `${brokerId}:${normalizedSymbol}:${req.side}:${req.orderType}:${req.quantity}:${req.price ?? 'MKT'}`;
    this.recentSignatures.set(sig, Date.now());
    return entry;
  }

  public transition(
    clientOrderId: string,
    nextState: BrokerOrderLifecycleState,
    message: string,
    brokerOrderId?: string | null
  ): BrokerOrderMachineEntry | null {
    const current = this.entries.get(clientOrderId);
    if (!current) return null;

    if (current.state !== nextState && !ALLOWED_TRANSITIONS[current.state].includes(nextState)) {
      return current;
    }

    const updated: BrokerOrderMachineEntry = {
      ...current,
      state: nextState,
      brokerOrderId: brokerOrderId !== undefined ? brokerOrderId : current.brokerOrderId,
      attempts: nextState === 'SUBMITTED' ? current.attempts + 1 : current.attempts,
      lastMessage: message,
      updatedAt: new Date().toISOString(),
    };
    this.entries.set(clientOrderId, updated);
    return updated;
  }

  /**
   * Reconciles all tracked entries (especially TIMEOUT_UNCERTAIN orders) against live broker order book.
   */
  public reconcileWithBrokerOrders(
    brokerId: BrokerId,
    brokerOrders: BrokerOrderRecord[]
  ): { reconciledCount: number; stillUncertainCount: number } {
    const nowIso = new Date().toISOString();
    const byTag = new Map<string, BrokerOrderRecord>();
    for (const bo of brokerOrders) {
      if (bo.clientOrderId) byTag.set(bo.clientOrderId, bo);
    }

    let reconciledCount = 0;
    let stillUncertainCount = 0;

    for (const [cid, entry] of this.entries.entries()) {
      if (entry.brokerId !== brokerId) continue;
      const match = byTag.get(cid) || byTag.get(cid.slice(0, 20));
      if (match) {
        const mappedState: BrokerOrderLifecycleState =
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
          state: mappedState,
          lastMessage: `Reconciled with broker order book (${match.status}).`,
          updatedAt: nowIso,
          reconciledAt: nowIso,
        });
        reconciledCount += 1;
      } else if (entry.state === 'TIMEOUT_UNCERTAIN') {
        // Order never appeared in broker order book -> safe to resolve as REJECTED after reconciliation
        this.entries.set(cid, {
          ...entry,
          state: 'REJECTED',
          lastMessage: 'Reconciled: timed-out order was not found on broker order book (safe to re-evaluate).',
          updatedAt: nowIso,
          reconciledAt: nowIso,
        });
        reconciledCount += 1;
      }
    }

    stillUncertainCount = this.getUncertainEntries(brokerId).length;
    return { reconciledCount, stillUncertainCount };
  }
}

export const brokerOrderStateMachine = new BrokerOrderStateMachine();
