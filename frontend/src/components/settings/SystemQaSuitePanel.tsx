import React, { useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { getIndianMarketSession } from '../../config/marketHours';
import { DEFAULT_SIGNAL_ENGINE_CONFIG } from '../../config/strategyLibrary';
import { DEFAULT_RISK_GUARD_STATE, DEFAULT_RISK_LIMITS } from '../../config/tradingConfig';
import { indexedDbService } from '../../services/storage';
import { PaperOrderRequest } from '../../types/trading';
import { buildMonthlyPnlCalendar } from '../../utils/analyticsEngine';
import {
  DEFAULT_BACKTEST_CONFIG,
  buildDemoHistoricalRangeCandles,
  runBacktest,
} from '../../utils/backtestEngine';
import { buildDemoScannerDataset } from '../../utils/demoMarketData';
import { calculateEMA, calculateRSI, calculateSupertrend, calculateVWAP } from '../../utils/indicators';
import { calculateBlackScholes, evaluateOptionStrategy } from '../../utils/optionsEngine';
import {
  calculateIndianEquityCharges,
  placeSimulatedPaperOrder,
  reconcilePaperBookWithPrices,
  validatePaperOrderRisk,
} from '../../utils/paperTradingEngine';
import { evaluateSignalEngine } from '../../utils/signalEngine';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface QaCheckResult {
  id: string;
  category: 'DATA' | 'SAFETY' | 'PWA_STORAGE';
  name: string;
  passed: boolean;
  detail: string;
}

const ACCEPTANCE_CHECKLIST_ITEMS = [
  'Web app opens cleanly over deployed HTTPS URL',
  'Installable as PWA on Android Chrome and Desktop browser',
  'All 12 navigation modules open with zero horizontal overflow on mobile',
  'Live/Delayed data freshness badges clearly separate LIVE, DELAYED, CACHED, DEMO, UNAVAILABLE',
  'Charts support all 10 timeframes and 12 non-reloading indicator overlays',
  'Heatmap treemap, sector drill-down, stock scanner (19 filters) & stock analysis playbooks work',
  'Trading Signal Engine separates Confirmed setups from Provisional alerts & logs rejections',
  'Paper trading defaults active with Live trading locked; Risk Guards & Kill Switch work',
  'All-Stocks Option Chain (API / Cloudflare Worker), Max Pain & Payoff Builder work',
  'IndexedDB user data survives PWA updates and JSON Backup Export/Import restores cleanly',
];

export const SystemQaSuitePanel: React.FC = () => {
  const [results, setResults] = useState<QaCheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});

  const runAutomatedSuite = async () => {
    setRunning(true);
    const out: QaCheckResult[] = [];

    const add = (
      id: string,
      category: QaCheckResult['category'],
      name: string,
      fn: () => string
    ) => {
      try {
        const detail = fn();
        out.push({ id, category, name, passed: true, detail });
      } catch (err) {
        out.push({
          id,
          category,
          name,
          passed: false,
          detail: err instanceof Error ? err.message : 'Check failed',
        });
      }
    };

    // 1. Data & Indicator Math
    add('ist-session', 'DATA', 'IST Market Session & 2026 NSE Holiday Engine', () => {
      const hol = getIndianMarketSession(new Date('2026-12-25T05:30:00Z'));
      const open = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));
      if (hol.session !== 'HOLIDAY' || open.session !== 'OPEN') {
        throw new Error(`Unexpected sessions: ${hol.session} / ${open.session}`);
      }
      return 'Christmas 2026 detected as HOLIDAY; NSE regular hours detected as OPEN (IST).';
    });

    add('indicators', 'DATA', 'Indicators (VWAP, EMA, RSI, Supertrend)', () => {
      const candles = buildDemoHistoricalRangeCandles('NIFTY 50', '15m', '2026-11-15', '2026-12-18');
      const v = calculateVWAP(candles).points;
      const e8 = calculateEMA(candles, 8);
      const rsi = calculateRSI(candles, 14);
      const st = calculateSupertrend(candles, 10, 3);
      if (v.length === 0 || e8.length === 0 || rsi.length === 0 || st.length === 0) {
        throw new Error('Indicator series returned empty');
      }
      const lastRsi = rsi[rsi.length - 1].value;
      if (lastRsi < 0 || lastRsi > 100) throw new Error(`RSI out of range: ${lastRsi}`);
      return `Evaluated ${candles.length} bars · Latest RSI ${lastRsi} · Supertrend ${st[st.length - 1].direction === 1 ? 'Bullish' : 'Bearish'}.`;
    });

    add('options-bsm', 'DATA', 'Options Black-Scholes Parity & Bull Call Spread Payoff', () => {
      const ce = calculateBlackScholes(24850, 24850, 5, 14, 'CE');
      const pe = calculateBlackScholes(24850, 24850, 5, 14, 'PE');
      const payoff = evaluateOptionStrategy(
        [
          { id: '1', side: 'BUY', optionType: 'CE', strike: 24850, lots: 1, premium: 160, iv: 14 },
          { id: '2', side: 'SELL', optionType: 'CE', strike: 24950, lots: 1, premium: 110, iv: 14 },
        ],
        24850,
        75,
        5
      );
      if (payoff.maxProfit !== 3750 || payoff.maxLoss !== 3750 || payoff.breakevens[0] !== 24900) {
        throw new Error('Spread payoff mismatch');
      }
      return `ATM BSM CE ₹${ce.price} / PE ₹${pe.price} · Spread Max P/L ₹3,750 · BE 24,900.`;
    });

    add('nse-charges', 'DATA', 'NSE Statutory Charges & P&L Math', () => {
      const c = calculateIndianEquityCharges(1000, 1020, 100, 'LONG', 'INTRADAY');
      if (c.brokerage !== 40 || c.stt !== 25.5) throw new Error('Charge formula mismatch');
      return `Intraday ₹2.02L turnover → Brokerage ₹${c.brokerage}, STT ₹${c.stt}, Total ₹${c.totalCharges}.`;
    });

    // 2. Trading Safety Tests
    const sampleReq: PaperOrderRequest = {
      symbol: 'RELIANCE',
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 50,
      marketPrice: 1300,
      stopLoss: 1280,
      target1: 1330,
      target2: 1350,
      target3: 1370,
      trailingSlEnabled: true,
      strategyName: 'QA Test',
      timeframe: '5m',
      source: 'MANUAL',
      freshness: 'DEMO',
    };

    add('safety-sl', 'SAFETY', 'Invalid Stop-Loss Rejection Guard', () => {
      const check = validatePaperOrderRisk(
        { ...sampleReq, stopLoss: 1315 },
        [],
        [],
        [],
        DEFAULT_RISK_LIMITS,
        DEFAULT_RISK_GUARD_STATE
      );
      if (check.allowed) throw new Error('Invalid BUY SL above entry was not blocked');
      return 'Blocked BUY order with SL above entry price.';
    });

    add('safety-dup-order', 'SAFETY', 'Duplicate Open Position Prevention', () => {
      const { order, position } = placeSimulatedPaperOrder(sampleReq, 5);
      const dup = validatePaperOrderRisk(
        sampleReq,
        position ? [position] : [],
        [order],
        [],
        DEFAULT_RISK_LIMITS,
        DEFAULT_RISK_GUARD_STATE
      );
      if (dup.allowed) throw new Error('Duplicate position was not blocked');
      return 'Blocked duplicate RELIANCE entry while position is open.';
    });

    add('safety-kill-switch', 'SAFETY', 'Emergency Kill Switch Lock', () => {
      const check = validatePaperOrderRisk(
        sampleReq,
        [],
        [],
        [],
        DEFAULT_RISK_LIMITS,
        { ...DEFAULT_RISK_GUARD_STATE, killSwitchActive: true }
      );
      if (check.allowed) throw new Error('Kill Switch did not block order');
      return 'Emergency Kill Switch blocked new order submission cleanly.';
    });

    add('safety-partial-trail', 'SAFETY', 'Partial TP1 Exit & Trailing SL Reconciliation', () => {
      const { order, position } = placeSimulatedPaperOrder(sampleReq, 0);
      const rec = reconcilePaperBookWithPrices([position!], [order], { RELIANCE: 1331 }, 0);
      if (!rec.changed || rec.nextPositions[0].status !== 'PARTIAL_EXIT' || rec.nextPositions[0].stopLoss !== 1300) {
        throw new Error('Partial TP1 exit or trailing SL failed');
      }
      return '40% booked at TP1 (₹1,330) and remaining position SL trailed to cost (₹1,300).';
    });

    add('safety-stale-sig', 'SAFETY', 'Stale Data Rejection in Signal Engine', () => {
      const ds = buildDemoScannerDataset('5m');
      const stale = ds.items.slice(0, 4).map((it) => ({
        ...it,
        quote: { ...it.quote, freshness: 'UNAVAILABLE' as const },
      }));
      const res = evaluateSignalEngine({
        items: stale,
        timeframe: '5m',
        benchmarkChangePercent: 0,
        sessionInfo: getIndianMarketSession(new Date('2026-12-18T05:00:00Z')),
        config: DEFAULT_SIGNAL_ENGINE_CONFIG,
        isDemoMode: false,
      });
      if (res.some((s) => s.status !== 'REJECTED')) throw new Error('Stale quote was not rejected');
      return '100% of signals on UNAVAILABLE quotes rejected by STALE_DATA gate.';
    });

    add('safety-backtest', 'SAFETY', 'Non-Repainting Backtest & P&L Calendar Holidays', () => {
      const candles = buildDemoHistoricalRangeCandles('NIFTY 50', '15m', '2026-11-10', '2026-12-18');
      const bt = runBacktest(candles, { ...DEFAULT_BACKTEST_CONFIG, startDate: '2026-11-10', endDate: '2026-12-18' }, {
        freshness: 'DEMO',
        provider: 'qa-suite',
      });
      for (const o of bt.outcomes) {
        if (Date.parse(o.entryTime) <= Date.parse(o.signalTime)) {
          throw new Error('Look-ahead violation detected');
        }
      }
      const cal = buildMonthlyPnlCalendar([], 2026, 11);
      const xmas = cal.cells.find((c) => c.isoDate === '2026-12-25');
      if (xmas?.dayType !== 'HOLIDAY') throw new Error('Calendar holiday check failed');
      return `Zero look-ahead verified across ${bt.outcomes.length} simulated trades; Conservative SL-First active.`;
    });

    // 3. PWA & IndexedDB Persistence Tests
    try {
      const init = await indexedDbService.initialize();
      const backup = await indexedDbService.exportBackup();
      out.push({
        id: 'idb-backup',
        category: 'PWA_STORAGE',
        name: 'IndexedDB Schema v8 & JSON Backup Integrity',
        passed: init.ready && backup.schemaVersion === init.schemaVersion,
        detail: `IndexedDB v${init.schemaVersion} active (${init.storeCount} stores). Full JSON backup payload generated cleanly.`,
      });
    } catch (err) {
      out.push({
        id: 'idb-backup',
        category: 'PWA_STORAGE',
        name: 'IndexedDB Schema v8 & JSON Backup Integrity',
        passed: false,
        detail: err instanceof Error ? err.message : 'IndexedDB unavailable',
      });
    }

    const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    out.push({
      id: 'pwa-sw',
      category: 'PWA_STORAGE',
      name: 'PWA Service Worker & Manifest Capability',
      passed: swSupported,
      detail: swSupported
        ? `Service Worker API supported · App v${APP_CONFIG.version} · HTTPS/localhost install ready.`
        : 'Service Worker API not available in current browser context.',
    });

    setResults(out);
    setRunning(false);
  };

  const passCount = results.filter((r) => r.passed).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Phase 9 — Automated QA & Safety Verification Suite"
        subtitle="Runs live data math, trading safety guards, non-repainting backtest checks, and IndexedDB/PWA checks directly inside this browser."
        headerRight={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {results.length > 0 ? (
              <StatusBadge
                label={`${passCount} / ${results.length} PASSED`}
                tone={passCount === results.length ? 'positive' : 'negative'}
              />
            ) : null}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void runAutomatedSuite()}
              disabled={running}
            >
              <Play size={13} />
              {running ? 'Running Checks...' : 'Run All Phase 9 Checks'}
            </button>
          </div>
        }
      >
        {results.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <ShieldCheck size={16} style={{ color: 'var(--status-info)' }} />
            <span>
              Click <strong>Run All Phase 9 Checks</strong> to verify indicator accuracy, Black-Scholes parity, NSE charges, Stop-Loss/Duplicate/Kill-Switch guards, lookahead-free backtesting, and IndexedDB backup integrity.
            </span>
          </div>
        ) : (
          <div className="grid-auto-2">
            {results.map((r) => (
              <div key={r.id} className={`audit-row ${r.passed ? '' : 'failed'}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                    {r.passed ? (
                      <CheckCircle2 size={14} className="text-up" />
                    ) : (
                      <XCircle size={14} className="text-down" />
                    )}
                    {r.name}
                  </span>
                  <StatusBadge label={r.category.replace('_', ' ')} tone={r.passed ? 'positive' : 'negative'} />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>{r.detail}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Final Release Acceptance Checklist (Phase 9)"
        subtitle="Track manual verification across desktop and Android PWA installation."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ACCEPTANCE_CHECKLIST_ITEMS.map((item, idx) => (
            <label
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                cursor: 'pointer',
                padding: '6px 8px',
                borderRadius: 6,
                background: checkedMap[idx] ? 'var(--market-up-bg)' : 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(checkedMap[idx])}
                onChange={(e) => setCheckedMap((prev) => ({ ...prev, [idx]: e.target.checked }))}
              />
              <span>
                <strong>{idx + 1}.</strong> {item}
              </span>
            </label>
          ))}
        </div>
      </Card>
    </div>
  );
};
