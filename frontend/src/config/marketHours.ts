import { MarketSessionInfo } from '../types/market';

/**
 * Configurable NSE/BSE market holidays (YYYY-MM-DD in IST).
 * Update annually from official NSE/BSE circulars.
 */
export const NSE_HOLIDAYS: Record<string, string> = {
  '2026-01-15': 'Municipal Corporation Election - Maharashtra',
  '2026-01-26': 'Republic Day',
  '2026-03-03': 'Holi',
  '2026-03-26': 'Shri Ram Navami',
  '2026-03-31': 'Shri Mahavir Jayanti',
  '2026-04-03': 'Good Friday',
  '2026-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
  '2026-05-01': 'Maharashtra Day',
  '2026-05-28': 'Bakri Id',
  '2026-06-26': 'Muharram',
  '2026-08-15': 'Independence Day',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-02': 'Mahatma Gandhi Jayanti',
  '2026-10-20': 'Dussehra',
  '2026-11-08': 'Diwali Laxmi Pujan (Muhurat Session)',
  '2026-11-10': 'Diwali Balipratipada',
  '2026-11-24': 'Prakash Gurpurb Sri Guru Nanak Dev',
  '2026-12-25': 'Christmas',
};

interface IstParts {
  year: string;
  month: string;
  day: string;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
}

function extractIstParts(date: Date): IstParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));

  return {
    year: map.get('year') || '1970',
    month: map.get('month') || '01',
    day: map.get('day') || '01',
    hour: Number(map.get('hour') || '0') % 24,
    minute: Number(map.get('minute') || '0'),
    second: Number(map.get('second') || '0'),
    weekday: map.get('weekday') || 'Mon',
  };
}

export function formatIstTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return 'Never';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return 'Invalid time';
  const p = extractIstParts(parsed);
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  const ss = String(p.second).padStart(2, '0');
  return `${p.day}-${p.month}-${p.year} ${hh}:${mm}:${ss} IST`;
}

export function getIndianMarketSession(now: Date = new Date()): MarketSessionInfo {
  const p = extractIstParts(now);
  const isoDate = `${p.year}-${p.month}-${p.day}`;
  const istDateFormatted = `${p.day}-${p.month}-${p.year}`;
  const istTimeFormatted = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(
    p.second
  ).padStart(2, '0')} IST`;

  if (p.weekday === 'Sat' || p.weekday === 'Sun') {
    return {
      session: 'WEEKEND',
      label: 'Market Closed (Weekend)',
      isTradingOpen: false,
      istDateFormatted,
      istTimeFormatted,
      detail: 'NSE & BSE equity/F&O markets reopen Monday 09:00 IST (Pre-Open).',
    };
  }

  const holidayName = NSE_HOLIDAYS[isoDate];
  if (holidayName) {
    return {
      session: 'HOLIDAY',
      label: `Market Holiday`,
      isTradingOpen: false,
      istDateFormatted,
      istTimeFormatted,
      holidayName,
      detail: `Exchange closed for ${holidayName}.`,
    };
  }

  const minutesFromMidnight = p.hour * 60 + p.minute;
  const PRE_OPEN_START = 9 * 60;       // 09:00 IST
  const MARKET_OPEN = 9 * 60 + 15;     // 09:15 IST
  const MARKET_CLOSE = 15 * 60 + 30;   // 15:30 IST
  const POST_CLOSE_END = 16 * 60;      // 16:00 IST

  if (minutesFromMidnight >= PRE_OPEN_START && minutesFromMidnight < MARKET_OPEN) {
    return {
      session: 'PRE_OPEN',
      label: 'Pre-Open Session',
      isTradingOpen: false,
      istDateFormatted,
      istTimeFormatted,
      detail: 'NSE/BSE Pre-Open order collection & price discovery (09:00–09:15 IST).',
    };
  }

  if (minutesFromMidnight >= MARKET_OPEN && minutesFromMidnight < MARKET_CLOSE) {
    return {
      session: 'OPEN',
      label: 'Market Open',
      isTradingOpen: true,
      istDateFormatted,
      istTimeFormatted,
      detail: 'Regular NSE/BSE continuous trading session (09:15–15:30 IST).',
    };
  }

  if (minutesFromMidnight >= MARKET_CLOSE && minutesFromMidnight < POST_CLOSE_END) {
    return {
      session: 'CLOSING',
      label: 'Post-Close Session',
      isTradingOpen: false,
      istDateFormatted,
      istTimeFormatted,
      detail: 'Post-closing session (15:30–16:00 IST). Intraday square-off completed.',
    };
  }

  return {
    session: 'CLOSED',
    label: 'Market Closed',
    isTradingOpen: false,
    istDateFormatted,
    istTimeFormatted,
    detail: 'Outside NSE/BSE equity trading hours (09:15–15:30 IST).',
  };
}
