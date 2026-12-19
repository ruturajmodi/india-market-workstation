import { TradingMode } from '../../types/preferences';
import { BrokerConnectionStatus } from '../../types/trading';

/**
 * Live Execution Safety Controller.
 * Phase 10 Foundation Invariant:
 * - Automated execution strictly operates in PAPER mode.
 * - Paper execution NEVER accesses live broker order endpoints.
 * - Live automated execution remains hard-locked off until Phase 16 explicit opt-in & validation.
 */
export class LiveExecutionSafetyController {
  public evaluateExecutionMode(
    requestedMode: TradingMode,
    liveBrokerAuthorized: boolean,
    brokerStatus: BrokerConnectionStatus | null
  ): {
    effectiveMode: 'PAPER';
    liveBlocked: boolean;
    reason: string;
  } {
    if (requestedMode === 'LIVE') {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason:
          !liveBrokerAuthorized || !brokerStatus?.authorizedForLiveOrders
            ? 'Live broker is not authorized. Automated execution remains locked to PAPER mode.'
            : 'Automated live execution is disabled in Phase 10 foundation (unlocks only after Phase 16 controlled live preparation).',
      };
    }

    return {
      effectiveMode: 'PAPER',
      liveBlocked: false,
      reason: 'Paper trading mode active. Live broker order endpoints are strictly isolated.',
    };
  }
}

export const liveExecutionSafetyController = new LiveExecutionSafetyController();
