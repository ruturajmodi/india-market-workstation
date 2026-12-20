import { Time, TickMarkType } from 'lightweight-charts';
import { Timeframe } from '../types/market';

const IST_TIME_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const IST_TIME_SEC_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const IST_DAY_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
});

const IST_MONTH_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  month: 'short',
  year: '2-digit',
});

const IST_YEAR_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
});

const IST_CROSSHAIR_INTRA_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const IST_CROSSHAIR_DATE_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function toDateFromLightweightTime(time: Time): Date | null {
  if (typeof time === 'number' && Number.isFinite(time)) {
    return new Date(time * 1000);
  }
  if (typeof time === 'string') {
    const ms = Date.parse(time);
    return Number.isNaN(ms) ? null : new Date(ms);
  }
  if (time && typeof time === 'object' && 'year' in time) {
    return new Date(Date.UTC(time.year, time.month - 1, time.day, 3, 45, 0));
  }
  return null;
}

export function isIntradayTimeframe(tf: Timeframe): boolean {
  return tf !== '1D' && tf !== '1W' && tf !== '1M';
}

/**
 * Formats Lightweight Charts X-axis tick marks strictly in IST (Asia/Kolkata).
 * Prevents default UTC rendering (e.g. displays 09:15 instead of 03:45).
 */
export function formatIstTickMark(
  time: Time,
  tickMarkType: TickMarkType,
  intraday = true
): string {
  const d = toDateFromLightweightTime(time);
  if (!d) return '';

  switch (tickMarkType) {
    case TickMarkType.Year:
      return IST_YEAR_FMT.format(d);
    case TickMarkType.Month:
      return IST_MONTH_FMT.format(d);
    case TickMarkType.DayOfMonth:
      return IST_DAY_FMT.format(d);
    case TickMarkType.TimeWithSeconds:
      return intraday ? IST_TIME_SEC_FMT.format(d) : IST_DAY_FMT.format(d);
    case TickMarkType.Time:
    default:
      return intraday ? IST_TIME_FMT.format(d) : IST_DAY_FMT.format(d);
  }
}

/**
 * Formats Lightweight Charts crosshair X-axis tooltip badge strictly in IST (Asia/Kolkata).
 */
export function formatIstCrosshairTime(time: Time, intraday = true): string {
  const d = toDateFromLightweightTime(time);
  if (!d) return '';
  return intraday
    ? `${IST_CROSSHAIR_INTRA_FMT.format(d)} IST`
    : IST_CROSSHAIR_DATE_FMT.format(d);
}
