// US equity trading calendar (NYSE/Nasdaq regular sessions).

const DAY_MS = 86400000;

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseIso(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function shiftDays(date: string, days: number): string {
  return toIso(new Date(parseIso(date).getTime() + days * DAY_MS));
}

function weekdayOf(date: string): number {
  return parseIso(date).getUTCDay();
}

function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const firstWeekday = first.getUTCDay();
  const offset = (weekday - firstWeekday + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  return toIso(new Date(Date.UTC(year, month - 1, day)));
}

function lastWeekday(year: number, month: number, weekday: number): string {
  const last = new Date(Date.UTC(year, month, 0));
  const lastWeekdayValue = last.getUTCDay();
  const offset = (lastWeekdayValue - weekday + 7) % 7;
  last.setUTCDate(last.getUTCDate() - offset);
  return toIso(last);
}

function observed(date: string): string {
  const wd = weekdayOf(date);
  if (wd === 6) return shiftDays(date, -1);
  if (wd === 0) return shiftDays(date, 1);
  return date;
}

function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(new Date(Date.UTC(year, month - 1, day)));
}

function goodFriday(year: number): string {
  return shiftDays(easterSunday(year), -2);
}

const SPECIAL_CLOSURES: string[] = [
  '2001-09-11',
  '2001-09-12',
  '2001-09-13',
  '2001-09-14',
  '2004-06-11',
  '2007-01-02',
  '2012-10-29',
  '2012-10-30',
  '2018-12-05',
  '2025-01-09',
];

export function usMarketHolidays(year: number): Set<string> {
  const holidays = new Set<string>();
  const newYear = observed(`${year}-01-01`);
  holidays.add(newYear);
  if (newYear.startsWith(`${year - 1}-`)) {
    holidays.add(`${year}-01-01`);
  }
  if (year >= 1998) {
    holidays.add(nthWeekday(year, 1, 1, 3));
  }
  holidays.add(nthWeekday(year, 2, 1, 3));
  holidays.add(goodFriday(year));
  holidays.add(lastWeekday(year, 5, 1));
  if (year >= 2022) {
    holidays.add(observed(`${year}-06-19`));
  }
  holidays.add(observed(`${year}-07-04`));
  holidays.add(nthWeekday(year, 9, 1, 1));
  holidays.add(nthWeekday(year, 11, 4, 4));
  holidays.add(observed(`${year}-12-25`));
  return holidays;
}

export function isUsTradingDay(date: string): boolean {
  const wd = weekdayOf(date);
  if (wd === 0 || wd === 6) return false;
  const year = Number(date.slice(0, 4));
  if (usMarketHolidays(year).has(date)) return false;
  if (SPECIAL_CLOSURES.includes(date)) return false;
  return true;
}

export function getUsTradingDays(startDate: string, endDate: string, limit = 6000): string[] {
  const out: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && out.length < limit) {
    if (isUsTradingDay(cursor)) out.push(cursor);
    cursor = shiftDays(cursor, 1);
  }
  return out;
}

export function countUsTradingDays(startDate: string, endDate: string): number {
  return getUsTradingDays(startDate, endDate).length;
}

export function addDays(date: string, days: number): string {
  return shiftDays(date, days);
}
