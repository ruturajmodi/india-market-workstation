import { LiveModeConfig, LiveSafetyStatus } from '../../types/liveTrading';
import { TradingMode } from '../../types/preferences';
import { BrokerConnectionStatus } from '../../types/trading';
import { isLiveComplianceComplete } from './ControlledLiveTradingEngine';

/**
 * Live Execution Safety Controller (Phase 16).
 * - Live mode remains strictly DISABLED by default (`liveConfig.enabled === false`).
 * - Paper execution NEVER accesses live broker order endpoints.
 * - Controlled Live Mode activates ONLY with explicit user activation, SEBI/broker compliance
 *   confirmation, confirmed broker account ID, backend ENABLE_LIVE_TRADING=true, zero emergency
 *   stop lock, and zero unresolved reconciliation faults.
 */
export class LiveExecutionSafetyController {
  public evaluateExecutionMode(
    requestedMode: TradingMode,
    liveBrokerAuthorized: boolean,
    brokerStatus: BrokerConnectionStatus | null,
    liveConfig?: LiveModeConfig,
    safetyStatus?: LiveSafetyStatus
  ): {
    effectiveMode: 'PAPER' | 'LIVE';
    liveBlocked: boolean;
    reason: string;
  } {
    if (requestedMode !== 'LIVE') {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: false,
        reason: 'Paper trading mode active. Live broker order endpoints are strictly isolated.',
      };
    }

    if (!liveConfig || !liveConfig.enabled || !liveConfig.activationPhraseConfirmed) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason: 'Controlled Live Mode is disabled by default. Complete explicit activation in Controlled Live Environment.',
      };
    }

    if (liveConfig.emergencyStopNewOrders) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason: 'Emergency Stop-All-New-Orders is ACTIVE. Live order entries are halted.',
      };
    }

    if (!isLiveComplianceComplete(liveConfig)) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason: 'Complete all 5 SEBI/exchange & broker compliance acknowledgements before live execution.',
      };
    }

    if (!liveConfig.confirmedAccountUserId) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason: 'Broker account User ID confirmation is required before enabling live execution.',
      };
    }

    if (!liveBrokerAuthorized || !brokerStatus?.connected || !brokerStatus?.authorizedForLiveOrders) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason:
          'Broker session is not authenticated or backend ENABLE_LIVE_TRADING=false. Falling back safely to PAPER mode.',
      };
    }

    if (safetyStatus?.hasBlockingFault) {
      return {
        effectiveMode: 'PAPER',
        liveBlocked: true,
        reason: `Live execution safety hold: ${safetyStatus.blockingReasons[0]}`,
      };
    }

    return {
      effectiveMode: 'LIVE',
      liveBlocked: false,
      reason: `Controlled Live Mode authorized for ${liveConfig.brokerId.toUpperCase()} (${liveConfig.confirmedAccountUserId}). 12-point pre-entry validation enforced per order.`,
    };
  }
}

export const liveExecutionSafetyController = new LiveExecutionSafetyController();
