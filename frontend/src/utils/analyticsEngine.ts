import { NSE_HOLIDAYS } from '../config/marketHours';
import {
  AnalyticsTradeRecord,
  BacktestTradeOutcome,
  BreakdownPerformanceRow,
  DistributionBucket,
  EquityCurvePoint,
  MonthlyPnlCalendar,
  PeriodPnlBucket,
  PnlCalendarCell,
  TradingAnalyticsSummary,
} from '../types/backtesting';
import { TradeJournalEntry } from '../types/trading';

function toIstParts(isoUtc: string): {
  isoDate: string; // YYYY-MM-DD
  ddMmYyyy: string;
  year: number;
  month: number; // 1..12
  day: number;
  hour: number;
  minute: number;
} {
  const parsed = Date.parse(isoUtc);
  const istMs = (Number.isNaN(parsed) ? Date.now() : parsed) + 19800 * 1000;
  const d = new Date(istMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    isoDate: `${year}-${mm}-${dd}`,
    ddMmYyyy: `${dd}-${mm}-${year}`,
    year,
    month,
    day,
    hour,
    minute,
  };
}

function getIsoWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getIstSessionBucket(hour: number, minute: number): string {
  const mins = hour * 60 + minute;
  if (mins >= 9 * 60 + 15 && mins < 10 * 60) return '09:15–10:00 (Open Drive)';
  if (mins >= 10 * 60 && mins < 11 * 60 + 30) return '10:00–11:30 (Morning Trend)';
  if (mins >= 11 * 60 + 30 && mins < 13 * 60 + 30) return '11:30–13:30 (Midday)';
  if (mins >= 13 * 60 + 30 && mins < 14 * 60 + 30) return '13:30–14:30 (Euro Open)';
  if (mins >= 14 * 60 + 30 && mins <= 15 * 60 + 35) return '14:30–15:30 (Closing Hour)';
  return 'Swing / Outside Intraday';
}

export function journalToAnalyticsRecords(entries: TradeJournalEntry[]): AnalyticsTradeRecord[] {
  return entries.map((e) => ({
    id: e.id,
    symbol: e.symbol,
    direction: e.direction,
    strategy: e.strategy,
    timeframe: e.timeframe,
    entryTime: e.entryTime,
    exitTime: e.exitTime,
    entryPrice: e.entryPrice,
    exitPrice: e.exitPrice,
    quantity: e.quantity,
    grossPnl: e.grossPnl,
    charges: e.chargesEstimate,
    netPnl: e.netPnl,
    rMultiple: e.rMultiple,
    exitReason: e.exitReason,
  }));
}

export function backtestOutcomesToAnalyticsRecords(
  outcomes: BacktestTradeOutcome[]
): AnalyticsTradeRecord[] {
  return outcomes.map((o) => ({
    id: o.id,
    symbol: o.symbol,
    direction: o.direction === 'BULLISH' ? 'LONG' : 'SHORT',
    strategy: o.strategyName,
    timeframe: o.timeframe,
    entryTime: o.entryTime,
    exitTime: o.exitTime,
    entryPrice: o.entryPrice,
    exitPrice: o.exitPrice,
    quantity: o.quantity,
    grossPnl: o.grossPnl,
    charges: o.charges,
    netPnl: o.netPnl,
    rMultiple: o.rMultiple,
    exitReason: o.finalOutcome,
  }));
}

function summarizeGroup(key: string, label: string, rows: AnalyticsTradeRecord[]): BreakdownPerformanceRow {
  const trades = rows.length;
  const wins = rows.filter((r) => r.netPnl > 0);
  const losses = rows.filter((r) => r.netPnl < 0);
  const grossPnl = Number(rows.reduce((a, r) => a + r.grossPnl, 0).toFixed(2));
  const charges = Number(rows.reduce((a, r) => a + r.charges, 0).toFixed(2));
  const netPnl = Number(rows.reduce((a, r) => a + r.netPnl, 0).toFixed(2));
  const winSum = wins.reduce((a, r) => a + r.netPnl, 0);
  const lossAbs = Math.abs(losses.reduce((a, r) => a + r.netPnl, 0));
  const profitFactor = lossAbs > 0 ? Number((winSum / lossAbs).toFixed(2)) : winSum > 0 ? null : 0;
  const avgR = trades > 0 ? Number((rows.reduce((a, r) => a + r.rMultiple, 0) / trades).toFixed(2)) : 0;

  return {
    key,
    label,
    trades,
    wins: wins.length,
    losses: losses.length,
    winRate: trades > 0 ? Number(((wins.length / trades) * 100).toFixed(1)) : 0,
    grossPnl,
    charges,
    netPnl,
    profitFactor,
    avgR,
  };
}

function buildPeriodBuckets(
  trades: AnalyticsTradeRecord[],
  keyFn: (t: AnalyticsTradeRecord) => { key: string; label: string }
): PeriodPnlBucket[] {
  const map = new Map<string, { label: string; rows: AnalyticsTradeRecord[] }>();
  for (const t of trades) {
    const { key, label } = keyFn(t);
    const existing = map.get(key);
    if (existing) {
      existing.rows.push(t);
    } else {
      map.set(key, { label, rows: [t] });
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([periodKey, { label, rows }]) => {
      const wins = rows.filter((r) => r.netPnl > 0).length;
      const losses = rows.filter((r) => r.netPnl < 0).length;
      return {
        periodKey,
        label,
        trades: rows.length,
        wins,
        losses,
        grossPnl: Number(rows.reduce((a, r) => a + r.grossPnl, 0).toFixed(2)),
        charges: Number(rows.reduce((a, r) => a + r.charges, 0).toFixed(2)),
        netPnl: Number(rows.reduce((a, r) => a + r.netPnl, 0).toFixed(2)),
        winRate: rows.length > 0 ? Number(((wins / rows.length) * 100).toFixed(1)) : 0,
      };
    });
}

/**
 * Pure Trading Analytics Aggregator (Phase 7C).
 */
export function computeTradingAnalytics(
  trades: AnalyticsTradeRecord[],
  startingCapital = 500000
): TradingAnalyticsSummary {
  const chronological = [...trades].sort((a, b) => a.exitTime.localeCompare(b.exitTime));
  const totalTrades = chronological.length;
  const winRows = chronological.filter((t) => t.netPnl > 0);
  const lossRows = chronological.filter((t) => t.netPnl < 0);

  const grossPnl = Number(chronological.reduce((a, t) => a + t.grossPnl, 0).toFixed(2));
  const totalCharges = Number(chronological.reduce((a, t) => a + t.charges, 0).toFixed(2));
  const netPnl = Number(chronological.reduce((a, t) => a + t.netPnl, 0).toFixed(2));

  const winSum = winRows.reduce((a, t) => a + t.netPnl, 0);
  const lossAbs = Math.abs(lossRows.reduce((a, t) => a + t.netPnl, 0));

  const winRate = totalTrades > 0 ? Number(((winRows.length / totalTrades) * 100).toFixed(1)) : 0;
  const avgProfit = winRows.length > 0 ? Number((winSum / winRows.length).toFixed(2)) : 0;
  const avgLoss = lossRows.length > 0 ? Number((lossAbs / lossRows.length).toFixed(2)) : 0;
  const avgRewardRisk = avgLoss > 0 ? Number((avgProfit / avgLoss).toFixed(2)) : avgProfit > 0 ? 9.99 : 0;
  const profitFactor = lossAbs > 0 ? Number((winSum / lossAbs).toFixed(2)) : winSum > 0 ? null : 0;
  const expectancyRs = totalTrades > 0 ? Number((netPnl / totalTrades).toFixed(2)) : 0;
  const expectancyR =
    totalTrades > 0
      ? Number((chronological.reduce((a, t) => a + t.rMultiple, 0) / totalTrades).toFixed(2))
      : 0;

  // Equity curve & max drawdown
  const equityCurve: EquityCurvePoint[] = [
    {
      index: 0,
      timestamp: chronological[0]?.entryTime || new Date().toISOString(),
      dateLabel: 'Start',
      equity: startingCapital,
      cumulativePnl: 0,
      drawdownRs: 0,
      drawdownPct: 0,
    },
  ];

  let eq = startingCapital;
  let peak = startingCapital;
  let maxDrawdownRs = 0;
  let maxDrawdownPct = 0;

  chronological.forEach((t, idx) => {
    eq = Number((eq + t.netPnl).toFixed(2));
    if (eq > peak) peak = eq;
    const ddRs = Number((peak - eq).toFixed(2));
    const ddPct = peak > 0 ? Number(((ddRs / peak) * 100).toFixed(2)) : 0;
    if (ddRs > maxDrawdownRs) maxDrawdownRs = ddRs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    const p = toIstParts(t.exitTime);
    equityCurve.push({
      index: idx + 1,
      timestamp: t.exitTime,
      dateLabel: p.ddMmYyyy,
      equity: eq,
      cumulativePnl: Number((eq - startingCapital).toFixed(2)),
      drawdownRs: ddRs,
      drawdownPct: ddPct,
    });
  });

  // Daily, Weekly, Monthly P&L
  const dailyPnl = buildPeriodBuckets(chronological, (t) => {
    const p = toIstParts(t.exitTime);
    return { key: p.isoDate, label: p.ddMmYyyy };
  });

  const weeklyPnl = buildPeriodBuckets(chronological, (t) => {
    const p = toIstParts(t.exitTime);
    const wk = getIsoWeekKey(p.isoDate);
    return { key: wk, label: wk };
  });

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyPnl = buildPeriodBuckets(chronological, (t) => {
    const p = toIstParts(t.exitTime);
    const mk = `${p.year}-${String(p.month).padStart(2, '0')}`;
    return { key: mk, label: `${MONTH_NAMES[p.month - 1]} ${p.year}` };
  });

  // Strategy-wise breakdown
  const stratGroups = new Map<string, AnalyticsTradeRecord[]>();
  for (const t of chronological) {
    const arr = stratGroups.get(t.strategy) || [];
    arr.push(t);
    stratGroups.set(t.strategy, arr);
  }
  const byStrategy = Array.from(stratGroups.entries())
    .map(([k, rows]) => summarizeGroup(k, k, rows))
    .sort((a, b) => b.netPnl - a.netPnl);

  // Symbol-wise breakdown
  const symGroups = new Map<string, AnalyticsTradeRecord[]>();
  for (const t of chronological) {
    const arr = symGroups.get(t.symbol) || [];
    arr.push(t);
    symGroups.set(t.symbol, arr);
  }
  const bySymbol = Array.from(symGroups.entries())
    .map(([k, rows]) => summarizeGroup(k, k, rows))
    .sort((a, b) => b.netPnl - a.netPnl);

  // Long vs Short breakdown
  const longRows = chronological.filter((t) => t.direction === 'LONG');
  const shortRows = chronological.filter((t) => t.direction === 'SHORT');
  const longVsShort: BreakdownPerformanceRow[] = [
    summarizeGroup('LONG', 'Long (Buy)', longRows),
    summarizeGroup('SHORT', 'Short (Sell)', shortRows),
  ];

  // Time-of-day (IST entry session buckets)
  const todOrder = [
    '09:15–10:00 (Open Drive)',
    '10:00–11:30 (Morning Trend)',
    '11:30–13:30 (Midday)',
    '13:30–14:30 (Euro Open)',
    '14:30–15:30 (Closing Hour)',
    'Swing / Outside Intraday',
  ];
  const todGroups = new Map<string, AnalyticsTradeRecord[]>();
  for (const t of chronological) {
    const p = toIstParts(t.entryTime);
    const bucket = getIstSessionBucket(p.hour, p.minute);
    const arr = todGroups.get(bucket) || [];
    arr.push(t);
    todGroups.set(bucket, arr);
  }
  const byTimeOfDay = todOrder
    .filter((b) => (todGroups.get(b)?.length ?? 0) > 0)
    .map((b) => summarizeGroup(b, b, todGroups.get(b) || []));

  // Win / Loss R-Multiple Distribution
  const distDefs = [
    { label: '< -1.5R', minR: -Infinity, maxR: -1.5, isPositive: false },
    { label: '-1.5R to -1R', minR: -1.5, maxR: -1.0, isPositive: false },
    { label: '-1R to 0R', minR: -1.0, maxR: 0, isPositive: false },
    { label: '0R to +1R', minR: 0, maxR: 1.0, isPositive: true },
    { label: '+1R to +2R', minR: 1.0, maxR: 2.0, isPositive: true },
    { label: '+2R to +3R', minR: 2.0, maxR: 3.0, isPositive: true },
    { label: '> +3R', minR: 3.0, maxR: Infinity, isPositive: true },
  ];
  const rDistribution: DistributionBucket[] = distDefs.map((def) => {
    const matching = chronological.filter((t) =>
      def.maxR === 0 ? t.rMultiple >= def.minR && t.rMultiple < 0 : t.rMultiple >= def.minR && t.rMultiple < def.maxR
    );
    return {
      ...def,
      count: matching.length,
      netPnl: Number(matching.reduce((a, t) => a + t.netPnl, 0).toFixed(2)),
    };
  });

  return {
    totalTrades,
    wins: winRows.length,
    losses: lossRows.length,
    winRate,
    grossPnl,
    totalCharges,
    netPnl,
    profitFactor,
    avgProfit,
    avgLoss,
    avgRewardRisk,
    expectancyRs,
    expectancyR,
    maxDrawdownRs,
    maxDrawdownPct,
    endingEquity: eq,
    dailyPnl,
    weeklyPnl,
    monthlyPnl,
    equityCurve,
    byStrategy,
    bySymbol,
    longVsShort,
    byTimeOfDay,
    rDistribution,
  };
}

/**
 * Pure Monthly P&L Calendar Builder (Phase 7D).
 * Marks Profitable days, Losing days, Official NSE Holidays, Weekly Offs (Sat/Sun), and Monthly totals.
 */
export function buildMonthlyPnlCalendar(
  trades: AnalyticsTradeRecord[],
  year: number,
  monthIndex: number // 0..11
): MonthlyPnlCalendar {
  const MONTH_LABELS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const tradesByDate = new Map<string, AnalyticsTradeRecord[]>();
  for (const t of trades) {
    const p = toIstParts(t.exitTime);
    const arr = tradesByDate.get(p.isoDate) || [];
    arr.push(t);
    tradesByDate.set(p.isoDate, arr);
  }

  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = startDow + daysInMonth > 35 ? 42 : 35;

  const cells: PnlCalendarCell[] = [];
  let monthlyNetPnl = 0;
  let monthlyGrossPnl = 0;
  let monthlyCharges = 0;
  let totalTrades = 0;
  let profitableDays = 0;
  let losingDays = 0;
  let holidayCount = 0;
  let bestDay: { date: string; netPnl: number } | null = null;
  let worstDay: { date: string; netPnl: number } | null = null;

  for (let idx = 0; idx < totalCells; idx += 1) {
    const dayOffset = idx - startDow;
    const cellDate = new Date(Date.UTC(year, monthIndex, 1 + dayOffset));
    const cy = cellDate.getUTCFullYear();
    const cm = cellDate.getUTCMonth();
    const cd = cellDate.getUTCDate();
    const dow = cellDate.getUTCDay();
    const isoDate = `${cy}-${String(cm + 1).padStart(2, '0')}-${String(cd).padStart(2, '0')}`;
    const inCurrentMonth = cm === monthIndex && cy === year;

    const dayTrades = tradesByDate.get(isoDate) || [];
    const netPnl = Number(dayTrades.reduce((a, t) => a + t.netPnl, 0).toFixed(2));
    const grossPnl = Number(dayTrades.reduce((a, t) => a + t.grossPnl, 0).toFixed(2));
    const charges = Number(dayTrades.reduce((a, t) => a + t.charges, 0).toFixed(2));
    const holidayName = NSE_HOLIDAYS[isoDate];
    const isWeekend = dow === 0 || dow === 6;

    let dayType: PnlCalendarCell['dayType'] = 'NO_TRADES';
    if (!inCurrentMonth) {
      dayType = 'OUTSIDE_MONTH';
    } else if (dayTrades.length > 0) {
      dayType = netPnl > 0 ? 'PROFIT' : netPnl < 0 ? 'LOSS' : 'BREAKEVEN';
    } else if (holidayName) {
      dayType = 'HOLIDAY';
    } else if (isWeekend) {
      dayType = 'WEEKEND';
    }

    if (inCurrentMonth) {
      if (holidayName && !isWeekend) holidayCount += 1;
      if (dayTrades.length > 0) {
        monthlyNetPnl = Number((monthlyNetPnl + netPnl).toFixed(2));
        monthlyGrossPnl = Number((monthlyGrossPnl + grossPnl).toFixed(2));
        monthlyCharges = Number((monthlyCharges + charges).toFixed(2));
        totalTrades += dayTrades.length;
        if (netPnl > 0) profitableDays += 1;
        else if (netPnl < 0) losingDays += 1;

        const ddMm = `${String(cd).padStart(2, '0')}-${String(cm + 1).padStart(2, '0')}-${cy}`;
        if (!bestDay || netPnl > bestDay.netPnl) bestDay = { date: ddMm, netPnl };
        if (!worstDay || netPnl < worstDay.netPnl) worstDay = { date: ddMm, netPnl };
      }
    }

    cells.push({
      isoDate,
      dayNumber: cd,
      inCurrentMonth,
      dayType,
      holidayName,
      tradesCount: dayTrades.length,
      netPnl,
      grossPnl,
      charges,
      trades: dayTrades,
    });
  }

  return {
    year,
    monthIndex,
    monthLabel: `${MONTH_LABELS[monthIndex]} ${year}`,
    cells,
    monthlyNetPnl,
    monthlyGrossPnl,
    monthlyCharges,
    totalTrades,
    profitableDays,
    losingDays,
    holidayCount,
    bestDay,
    worstDay,
  };
}

/**
 * Deterministic DEMO sample journal records strictly for previewing Analytics & P&L Calendar
 * when DEMO Preview Mode is turned ON and the user's real Paper Journal has zero entries yet.
 */
export function buildDemoAnalyticsSampleTrades(): AnalyticsTradeRecord[] {
  const samples: Array<{
    date: string;
    timeIst: string;
    symbol: string;
    dir: 'LONG' | 'SHORT';
    strategy: string;
    entry: number;
    exit: number;
    qty: number;
    r: number;
    reason: string;
  }> = [
    { date: '2026-12-01', timeIst: '09:35', symbol: 'ICICIBANK', dir: 'LONG', strategy: 'ORB Breakout', entry: 1320, exit: 1344, qty: 100, r: 1.8, reason: 'TARGET_2' },
    { date: '2026-12-02', timeIst: '10:25', symbol: 'RELIANCE', dir: 'LONG', strategy: 'VWAP Rejection', entry: 1282, exit: 1298, qty: 120, r: 1.5, reason: 'TARGET_1' },
    { date: '2026-12-03', timeIst: '11:45', symbol: 'INFY', dir: 'SHORT', strategy: 'EMA Pullback', entry: 1940, exit: 1954, qty: 80, r: -1.0, reason: 'STOP_LOSS' },
    { date: '2026-12-04', timeIst: '09:45', symbol: 'TATASTEEL', dir: 'LONG', strategy: 'Volume Expansion Breakout', entry: 162, exit: 167.5, qty: 500, r: 2.3, reason: 'TARGET_2' },
    { date: '2026-12-07', timeIst: '13:50', symbol: 'SBIN', dir: 'LONG', strategy: 'EMA 8/13 Trend Continuation', entry: 848, exit: 866, qty: 150, r: 2.1, reason: 'TARGET_2' },
    { date: '2026-12-08', timeIst: '10:15', symbol: 'DLF', dir: 'SHORT', strategy: 'Support Breakout', entry: 852, exit: 836, qty: 140, r: 1.7, reason: 'TARGET_1' },
    { date: '2026-12-09', timeIst: '14:40', symbol: 'HDFCBANK', dir: 'LONG', strategy: 'VWAP Breakout', entry: 1780, exit: 1768, qty: 100, r: -1.0, reason: 'STOP_LOSS' },
    { date: '2026-12-10', timeIst: '09:40', symbol: 'M&M', dir: 'LONG', strategy: 'Momentum and Relative Strength', entry: 3095, exit: 3152, qty: 60, r: 2.4, reason: 'TARGET_3' },
    { date: '2026-12-11', timeIst: '12:15', symbol: 'TCS', dir: 'SHORT', strategy: 'Resistance Rejection', entry: 4285, exit: 4310, qty: 40, r: -1.0, reason: 'STOP_LOSS' },
    { date: '2026-12-14', timeIst: '10:50', symbol: 'BAJFINANCE', dir: 'LONG', strategy: 'EMA Pullback', entry: 7180, exit: 7265, qty: 25, r: 1.6, reason: 'TARGET_1' },
    { date: '2026-12-15', timeIst: '14:10', symbol: 'HINDALCO', dir: 'LONG', strategy: 'VWAP Breakout', entry: 652, exit: 669, qty: 200, r: 2.2, reason: 'TARGET_2' },
    { date: '2026-12-16', timeIst: '09:50', symbol: 'ZEEL', dir: 'SHORT', strategy: 'ORB Breakdown', entry: 131, exit: 126.5, qty: 500, r: 1.9, reason: 'TARGET_2' },
    { date: '2026-12-17', timeIst: '11:20', symbol: 'AXISBANK', dir: 'LONG', strategy: 'Candlestick Reversal at Key Levels', entry: 1184, exit: 1173, qty: 120, r: -1.0, reason: 'STOP_LOSS' },
    { date: '2026-12-18', timeIst: '10:30', symbol: 'ICICIBANK', dir: 'LONG', strategy: 'VWAP Rejection', entry: 1332, exit: 1351, qty: 120, r: 1.7, reason: 'TARGET_1' },
  ];

  return samples.map((s, idx) => {
    const [hh, mm] = s.timeIst.split(':').map(Number);
    const utcEntryMs = Date.parse(`${s.date}T00:00:00Z`) + (hh * 60 + mm - 330) * 60000;
    const utcExitMs = utcEntryMs + (35 + (idx % 4) * 20) * 60000;
    const gross = Number(((s.dir === 'LONG' ? s.exit - s.entry : s.entry - s.exit) * s.qty).toFixed(2));
    const charges = Number((Math.min(40, (s.entry + s.exit) * s.qty * 0.0004) + 32).toFixed(2));
    const net = Number((gross - charges).toFixed(2));

    return {
      id: `demo-jrn-${idx + 1}`,
      symbol: s.symbol,
      direction: s.dir,
      strategy: s.strategy,
      timeframe: '5m',
      entryTime: new Date(utcEntryMs).toISOString(),
      exitTime: new Date(utcExitMs).toISOString(),
      entryPrice: s.entry,
      exitPrice: s.exit,
      quantity: s.qty,
      grossPnl: gross,
      charges,
      netPnl: net,
      rMultiple: s.r,
      exitReason: s.reason,
    };
  });
}
