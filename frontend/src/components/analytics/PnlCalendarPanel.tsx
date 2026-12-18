import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { AnalyticsTradeRecord, PnlCalendarCell } from '../../types/backtesting';
import { buildMonthlyPnlCalendar } from '../../utils/analyticsEngine';
import { Card } from '../common/Card';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface PnlCalendarPanelProps {
  trades: AnalyticsTradeRecord[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const PnlCalendarPanel: React.FC<PnlCalendarPanelProps> = ({ trades }) => {
  // Default to latest trade's month, or current IST month (Dec 2026)
  const initialYm = useMemo(() => {
    if (trades.length > 0) {
      const latest = [...trades].sort((a, b) => b.exitTime.localeCompare(a.exitTime))[0];
      const dt = new Date(Date.parse(latest.exitTime) + 19800 * 1000);
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [trades]);

  const [viewYear, setViewYear] = useState(initialYm.year);
  const [viewMonth, setViewMonth] = useState(initialYm.month);
  const [selectedCell, setSelectedCell] = useState<PnlCalendarCell | null>(null);

  const calendar = useMemo(
    () => buildMonthlyPnlCalendar(trades, viewYear, viewMonth),
    [trades, viewYear, viewMonth]
  );

  const shiftMonth = (delta: -1 | 1) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth());
  };

  return (
    <>
      <Card
        title={`P&L Calendar — ${calendar.monthLabel}`}
        subtitle="Shows profitable days, losing days, official NSE trading holidays, weekly offs (Sat/Sun), and monthly totals."
        headerRight={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="btn-icon" onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <strong className="mono" style={{ minWidth: 120, textAlign: 'center', fontSize: 13 }}>
              {calendar.monthLabel}
            </strong>
            <button type="button" className="btn-icon" onClick={() => shiftMonth(1)} aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Monthly Totals KPI Strip */}
          <div className="signal-kpi-strip">
            <div className="metric-box">
              <span className="metric-label">Monthly Net P&amp;L</span>
              <strong className={`metric-value mono ${calendar.monthlyNetPnl >= 0 ? 'text-up' : 'text-down'}`}>
                {calendar.monthlyNetPnl >= 0 ? '+' : ''}₹{calendar.monthlyNetPnl.toLocaleString('en-IN')}
              </strong>
              <span className="metric-sub mono">
                Gross ₹{calendar.monthlyGrossPnl.toLocaleString('en-IN')} · Charges ₹{calendar.monthlyCharges.toFixed(0)}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Green vs Red Trading Days</span>
              <strong className="metric-value mono">
                <span className="text-up">{calendar.profitableDays}G</span> /{' '}
                <span className="text-down">{calendar.losingDays}R</span>
              </strong>
              <span className="metric-sub mono">
                {calendar.totalTrades} total trade(s) in month
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Best / Worst Day</span>
              <strong className="metric-value mono" style={{ fontSize: 12.5 }}>
                {calendar.bestDay ? (
                  <span className="text-up">+₹{calendar.bestDay.netPnl.toLocaleString('en-IN')}</span>
                ) : (
                  '—'
                )}{' '}
                /{' '}
                {calendar.worstDay ? (
                  <span className="text-down">
                    {calendar.worstDay.netPnl >= 0 ? '+' : ''}₹{calendar.worstDay.netPnl.toLocaleString('en-IN')}
                  </span>
                ) : (
                  '—'
                )}
              </strong>
              <span className="metric-sub mono">
                {calendar.bestDay?.date || '—'} · {calendar.worstDay?.date || '—'}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Exchange Holidays</span>
              <strong className="metric-value mono">{calendar.holidayCount} Weekday(s)</strong>
              <span className="metric-sub">Official NSE 2026 schedule</span>
            </div>
          </div>

          {/* Calendar Grid */}
          <div className="pnl-cal-grid">
            {WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`pnl-cal-dow ${idx === 0 || idx === 6 ? 'weekend' : ''}`}
              >
                {day}
              </div>
            ))}

            {calendar.cells.map((cell) => {
              const clickable = cell.inCurrentMonth && cell.tradesCount > 0;
              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  disabled={!clickable}
                  className={`pnl-cal-cell ${cell.dayType.toLowerCase()}`}
                  onClick={() => {
                    if (clickable) setSelectedCell(cell);
                  }}
                  title={
                    cell.holidayName
                      ? `NSE Holiday: ${cell.holidayName}`
                      : cell.tradesCount > 0
                      ? `${cell.isoDate}: ${cell.tradesCount} trade(s), Net ₹${cell.netPnl}`
                      : cell.dayType === 'WEEKEND'
                      ? 'Weekly Off'
                      : cell.isoDate
                  }
                >
                  <div className="pnl-cal-top">
                    <span className="mono">{cell.dayNumber}</span>
                    {cell.tradesCount > 0 ? (
                      <span className="pnl-cal-trades mono">{cell.tradesCount}T</span>
                    ) : null}
                  </div>

                  {cell.tradesCount > 0 ? (
                    <div
                      className={`pnl-cal-amt mono ${
                        cell.netPnl > 0 ? 'text-up' : cell.netPnl < 0 ? 'text-down' : ''
                      }`}
                    >
                      {cell.netPnl >= 0 ? '+' : ''}
                      {Math.abs(cell.netPnl) >= 1000
                        ? `₹${(cell.netPnl / 1000).toFixed(1)}k`
                        : `₹${Math.round(cell.netPnl)}`}
                    </div>
                  ) : cell.dayType === 'HOLIDAY' ? (
                    <div className="pnl-cal-tag holiday">{cell.holidayName}</div>
                  ) : cell.dayType === 'WEEKEND' ? (
                    <div className="pnl-cal-tag weekend">Weekly Off</div>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="heatmap-legend" style={{ fontSize: 11 }}>
            <span className="cal-legend-dot profit">Profitable Day</span>
            <span className="cal-legend-dot loss">Losing Day</span>
            <span className="cal-legend-dot holiday">NSE Holiday</span>
            <span className="cal-legend-dot weekend">Weekly Off (Sat/Sun)</span>
            <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
              Click any traded day to inspect individual executions
            </span>
          </div>
        </div>
      </Card>

      {/* Day Drill-Down Modal */}
      <Modal
        isOpen={Boolean(selectedCell)}
        title={selectedCell ? `Trades on ${selectedCell.isoDate}` : 'Daily Trades'}
        onClose={() => setSelectedCell(null)}
        size="md"
      >
        {selectedCell ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span className="mono">
                {selectedCell.tradesCount} trade(s) · Charges ₹{selectedCell.charges.toFixed(2)}
              </span>
              <StatusBadge
                label={`Net: ${selectedCell.netPnl >= 0 ? '+' : ''}₹${selectedCell.netPnl.toLocaleString('en-IN')}`}
                tone={selectedCell.netPnl >= 0 ? 'positive' : 'negative'}
              />
            </div>

            {selectedCell.trades.map((t) => (
              <div key={t.id} className="commentary-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <strong>{t.symbol}</strong> · <span style={{ fontSize: 12 }}>{t.strategy}</span>
                  </div>
                  <span className={`mono ${t.netPnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
                    {t.netPnl >= 0 ? '+' : ''}₹{t.netPnl.toFixed(2)} ({t.rMultiple >= 0 ? '+' : ''}{t.rMultiple}R)
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                  {t.direction} · Qty {t.quantity} · ₹{t.entryPrice.toFixed(2)} → ₹{t.exitPrice.toFixed(2)} · {t.exitReason} ·{' '}
                  {formatIstTimestamp(t.exitTime)}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Modal>
    </>
  );
};
