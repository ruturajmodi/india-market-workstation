import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, ShieldAlert } from 'lucide-react';
import { NSE_STOCKS } from '../../config/nseUniverse';
import { DataFreshness, Timeframe } from '../../types/market';
import {
  OrderPrefillPayload,
  OrderSide,
  OrderType,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  ProductType,
  RiskGuardState,
  RiskLimitsConfig,
  TradeJournalEntry,
} from '../../types/trading';
import { buildDemoBatchQuotes } from '../../utils/demoMarketData';
import {
  applyRealisticSlippage,
  calculateIndianEquityCharges,
  calculatePaperOrderQuantity,
  validatePaperOrderRisk,
} from '../../utils/paperTradingEngine';
import { roundToTick } from '../../utils/signalEngine';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface OrderTicketModalProps {
  isOpen: boolean;
  prefill: OrderPrefillPayload | null;
  defaultTimeframe: Timeframe;
  demoMode: boolean;
  availableCapital: number;
  positions: PaperPosition[];
  orders: PaperOrder[];
  journal: TradeJournalEntry[];
  limits: RiskLimitsConfig;
  guard: RiskGuardState;
  onClose: () => void;
  onSubmitOrder: (req: PaperOrderRequest) => Promise<{ ok: boolean; reasons: string[] }>;
}

export const OrderTicketModal: React.FC<OrderTicketModalProps> = ({
  isOpen,
  prefill,
  defaultTimeframe,
  demoMode,
  availableCapital,
  positions,
  orders,
  journal,
  limits,
  guard,
  onClose,
  onSubmitOrder,
}) => {
  const [symbol, setSymbol] = useState('RELIANCE');
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [product, setProduct] = useState<ProductType>('INTRADAY');
  const [marketPriceStr, setMarketPriceStr] = useState('1294.60');
  const [limitPriceStr, setLimitPriceStr] = useState('');
  const [triggerPriceStr, setTriggerPriceStr] = useState('');
  const [qtyStr, setQtyStr] = useState('10');
  const [slStr, setSlStr] = useState('1280.00');
  const [t1Str, setT1Str] = useState('1316.50');
  const [t2Str, setT2Str] = useState('1331.00');
  const [t3Str, setT3Str] = useState('1345.50');
  const [trailingSl, setTrailingSl] = useState(true);
  const [strategyName, setStrategyName] = useState('Manual Discretionary');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const seedDefaultsForSymbol = (sym: string, dir: OrderSide) => {
    const demoQ = buildDemoBatchQuotes([sym])[sym];
    const refPrice = demoQ ? demoQ.lastPrice : 1000;
    const riskDist = roundToTick(refPrice * 0.012);
    const sl = roundToTick(dir === 'BUY' ? refPrice - riskDist : refPrice + riskDist);
    const t1 = roundToTick(dir === 'BUY' ? refPrice + riskDist * 1.5 : refPrice - riskDist * 1.5);
    const t2 = roundToTick(dir === 'BUY' ? refPrice + riskDist * 2.5 : refPrice - riskDist * 2.5);
    const t3 = roundToTick(dir === 'BUY' ? refPrice + riskDist * 3.5 : refPrice - riskDist * 3.5);
    const autoQty = Math.max(
      1,
      calculatePaperOrderQuantity(refPrice, sl, limits.riskPerTradeRs, limits.maxQuantityPerOrder, availableCapital)
    );

    setMarketPriceStr(refPrice.toFixed(2));
    setLimitPriceStr(refPrice.toFixed(2));
    setTriggerPriceStr(refPrice.toFixed(2));
    setSlStr(sl.toFixed(2));
    setT1Str(t1.toFixed(2));
    setT2Str(t2.toFixed(2));
    setT3Str(t3.toFixed(2));
    setQtyStr(String(autoQty));
  };

  useEffect(() => {
    if (!isOpen) return;
    setSubmitError(null);

    if (prefill) {
      setSymbol(prefill.symbol);
      setSide(prefill.side);
      setOrderType('MARKET');
      setStrategyName(prefill.strategyName || 'Signal Setup');

      const refPrice = prefill.marketPrice ?? buildDemoBatchQuotes([prefill.symbol])[prefill.symbol]?.lastPrice ?? 1000;
      const riskDist = roundToTick(refPrice * 0.012);
      const sl = prefill.stopLoss ?? roundToTick(prefill.side === 'BUY' ? refPrice - riskDist : refPrice + riskDist);
      const t1 = prefill.target1 ?? roundToTick(prefill.side === 'BUY' ? refPrice + riskDist * 1.5 : refPrice - riskDist * 1.5);
      const t2 = prefill.target2 ?? roundToTick(prefill.side === 'BUY' ? refPrice + riskDist * 2.5 : refPrice - riskDist * 2.5);
      const t3 = prefill.target3 ?? roundToTick(prefill.side === 'BUY' ? refPrice + riskDist * 3.5 : refPrice - riskDist * 3.5);
      const autoQty = Math.max(
        1,
        calculatePaperOrderQuantity(refPrice, sl, limits.riskPerTradeRs, limits.maxQuantityPerOrder, availableCapital)
      );

      setMarketPriceStr(refPrice.toFixed(2));
      setLimitPriceStr(refPrice.toFixed(2));
      setTriggerPriceStr(refPrice.toFixed(2));
      setSlStr(sl.toFixed(2));
      setT1Str(t1.toFixed(2));
      setT2Str(t2.toFixed(2));
      setT3Str(t3.toFixed(2));
      setQtyStr(String(autoQty));
    } else {
      setStrategyName('Manual Discretionary');
      seedDefaultsForSymbol(symbol, side);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefill]);

  const draftReq: PaperOrderRequest = useMemo(() => {
    const marketPrice = Number(marketPriceStr) || 0;
    const freshness: DataFreshness = demoMode ? 'DEMO' : 'LIVE';
    return {
      symbol,
      side,
      orderType,
      product,
      quantity: Math.floor(Number(qtyStr) || 0),
      marketPrice,
      limitPrice: orderType === 'LIMIT' || orderType === 'SL' ? Number(limitPriceStr) || undefined : undefined,
      triggerPrice: orderType === 'SL' || orderType === 'SL_M' ? Number(triggerPriceStr) || undefined : undefined,
      stopLoss: Number(slStr) || 0,
      target1: Number(t1Str) || 0,
      target2: Number(t2Str) || 0,
      target3: Number(t3Str) || 0,
      trailingSlEnabled: trailingSl,
      strategyName,
      strategyId: prefill?.strategyId,
      signalId: prefill?.signalId,
      timeframe: prefill?.timeframe || defaultTimeframe,
      source: 'MANUAL',
      freshness,
    };
  }, [
    symbol,
    side,
    orderType,
    product,
    qtyStr,
    marketPriceStr,
    limitPriceStr,
    triggerPriceStr,
    slStr,
    t1Str,
    t2Str,
    t3Str,
    trailingSl,
    strategyName,
    prefill,
    defaultTimeframe,
    demoMode,
  ]);

  const validation = useMemo(
    () => validatePaperOrderRisk(draftReq, positions, orders, journal, limits, guard),
    [draftReq, positions, orders, journal, limits, guard]
  );

  const previewMetrics = useMemo(() => {
    const entry = draftReq.limitPrice ?? draftReq.triggerPrice ?? draftReq.marketPrice;
    const slip =
      orderType === 'MARKET' || orderType === 'SL_M'
        ? applyRealisticSlippage(entry, side, limits.slippageBps)
        : { fillPrice: entry, slippageAmount: 0 };
    const charges = calculateIndianEquityCharges(
      slip.fillPrice,
      draftReq.target1 || slip.fillPrice,
      Math.max(draftReq.quantity, 0),
      side === 'BUY' ? 'LONG' : 'SHORT',
      product
    );
    const notional = Number((slip.fillPrice * Math.max(draftReq.quantity, 0)).toFixed(2));
    return { fillPrice: slip.fillPrice, slippageAmount: slip.slippageAmount, charges, notional };
  }, [draftReq, orderType, side, limits.slippageBps, product]);

  const handleAutoSize = () => {
    const entry = Number(limitPriceStr || marketPriceStr) || 0;
    const sl = Number(slStr) || 0;
    const qty = calculatePaperOrderQuantity(
      entry,
      sl,
      limits.riskPerTradeRs,
      limits.maxQuantityPerOrder,
      availableCapital
    );
    setQtyStr(String(Math.max(1, qty)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await onSubmitOrder(draftReq);
      if (res.ok) {
        onClose();
      } else {
        setSubmitError(res.reasons.join(' '));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Paper Trading Order Ticket" onClose={onClose} size="md">
      <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${side === 'BUY' ? 'btn-buy-active' : ''}`}
              onClick={() => {
                setSide('BUY');
                if (!prefill) seedDefaultsForSymbol(symbol, 'BUY');
              }}
            >
              BUY (LONG)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${side === 'SELL' ? 'btn-sell-active' : ''}`}
              onClick={() => {
                setSide('SELL');
                if (!prefill) seedDefaultsForSymbol(symbol, 'SELL');
              }}
            >
              SELL (SHORT)
            </button>
          </div>
          <StatusBadge label="PAPER ACCOUNT ONLY" tone="info" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: 8 }}>
          <div className="control-field">
            <label>Symbol (NSE)</label>
            <select
              className="select"
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                seedDefaultsForSymbol(e.target.value, side);
              }}
            >
              {Array.from(new Set([symbol, ...NSE_STOCKS.map((s) => s.symbol)])).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="control-field">
            <label>Order Type</label>
            <select
              className="select"
              value={orderType}
              onChange={(e) => setOrderType(e.target.value as OrderType)}
            >
              <option value="MARKET">MARKET</option>
              <option value="LIMIT">LIMIT</option>
              <option value="SL">SL (Stop-Limit)</option>
              <option value="SL_M">SL-M (Stop-Market)</option>
            </select>
          </div>

          <div className="control-field">
            <label>Product</label>
            <select
              className="select"
              value={product}
              onChange={(e) => setProduct(e.target.value as ProductType)}
            >
              <option value="INTRADAY">INTRADAY (MIS)</option>
              <option value="DELIVERY">DELIVERY (CNC)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div className="control-field">
            <label>Ref Market LTP (₹)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              value={marketPriceStr}
              onChange={(e) => setMarketPriceStr(e.target.value)}
              required
            />
          </div>

          {orderType === 'LIMIT' || orderType === 'SL' ? (
            <div className="control-field">
              <label>Limit Price (₹)</label>
              <input
                className="input mono"
                type="number"
                step="0.05"
                value={limitPriceStr}
                onChange={(e) => setLimitPriceStr(e.target.value)}
                required
              />
            </div>
          ) : null}

          {orderType === 'SL' || orderType === 'SL_M' ? (
            <div className="control-field">
              <label>Trigger Price (₹)</label>
              <input
                className="input mono"
                type="number"
                step="0.05"
                value={triggerPriceStr}
                onChange={(e) => setTriggerPriceStr(e.target.value)}
                required
              />
            </div>
          ) : null}

          <div className="control-field">
            <label>Quantity (Max {limits.maxQuantityPerOrder})</label>
            <div style={{ display: 'flex', gap: 4 }}>
              <input
                className="input mono"
                type="number"
                min={1}
                max={limits.maxQuantityPerOrder}
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleAutoSize}
                title={`Auto-size quantity for ₹${limits.riskPerTradeRs} max risk`}
              >
                <Calculator size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Mandatory Risk Brackets (SL + T1/T2/T3) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          <div className="control-field">
            <label>Stop-Loss (₹)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              value={slStr}
              onChange={(e) => setSlStr(e.target.value)}
              required
            />
          </div>
          <div className="control-field">
            <label>Target 1 (₹)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              value={t1Str}
              onChange={(e) => setT1Str(e.target.value)}
              required
            />
          </div>
          <div className="control-field">
            <label>Target 2 (₹)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              value={t2Str}
              onChange={(e) => setT2Str(e.target.value)}
              required
            />
          </div>
          <div className="control-field">
            <label>Target 3 (₹)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              value={t3Str}
              onChange={(e) => setT3Str(e.target.value)}
              required
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'center' }}>
          <div className="control-field">
            <label>Strategy Tag</label>
            <input
              className="input"
              value={strategyName}
              onChange={(e) => setStrategyName(e.target.value)}
            />
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 18, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={trailingSl}
              onChange={(e) => setTrailingSl(e.target.checked)}
            />
            Trail SL to Cost after T1
          </label>
        </div>

        {/* Realistic Execution Preview */}
        <div className="commentary-item mono" style={{ fontSize: 11.5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Est. Fill (w/ {limits.slippageBps} bps slip):</span>
            <strong>₹{previewMetrics.fillPrice.toFixed(2)} (±₹{previewMetrics.slippageAmount.toFixed(2)})</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
            <span>Order Notional / Est. Risk:</span>
            <span>
              ₹{previewMetrics.notional.toLocaleString('en-IN')} ·{' '}
              <strong className={validation.estimatedRiskRs > limits.riskPerTradeRs ? 'text-down' : ''}>
                Risk ₹{validation.estimatedRiskRs.toLocaleString('en-IN')}
              </strong>
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
            <span>Est. Round-Trip NSE Charges ({product}):</span>
            <strong>₹{previewMetrics.charges.totalCharges.toFixed(2)}</strong>
          </div>
        </div>

        {/* Real-time Pre-Order Risk Gate Validation */}
        {!validation.allowed ? (
          <div className="audit-row failed">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              <ShieldAlert size={14} className="text-down" />
              Blocked by Risk Management Guard
            </div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5 }}>
              {validation.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {submitError ? (
          <div className="text-down" style={{ fontSize: 12 }}>
            {submitError}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={`btn ${side === 'BUY' ? 'btn-buy-active' : 'btn-sell-active'}`}
            disabled={!validation.allowed || submitting}
          >
            Place Paper {side} ({orderType})
          </button>
        </div>
      </form>
    </Modal>
  );
};
