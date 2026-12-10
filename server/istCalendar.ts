export type DayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export interface ISTWeekSpan {
  id: string; // e.g. "2026-11-09__2026-11-15"
  weekNumber: number; // 1-based within owning month
  owningMonth: string; // YYYY-MM (4 vs 3 majority days rule)
  startDate: string; // Monday YYYY-MM-DD
  endDate: string; // Sunday YYYY-MM-DD
  label: string; // e.g. "Week 2 (09 Nov - 15 Nov)"
  isCurrent: boolean;
}

export interface ISTMonthOption {
  yearMonth: string; // YYYY-MM
  label: string; // e.g. "Nov 2026"
  isCurrent: boolean;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_NAMES_UTC: readonly DayName[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function parseISODateUTC(dateISO: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (!m) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  return new Date(Date.UTC(y, mo, d));
}

export function formatUTCDateISO(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(dateISO: string, deltaDays: number): string {
  const d = parseISODateUTC(dateISO);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUTCDateISO(d);
}

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in Asia/Kolkata (IST, UTC+05:30).
 */
export function getISTTodayISO(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return formatUTCDateISO(ist);
}

/**
 * Returns today's year-month (YYYY-MM) strictly in IST.
 */
export function getISTCurrentYearMonth(now: Date = new Date()): string {
  return getISTTodayISO(now).slice(0, 7);
}

/**
 * Returns formatted IST clock string (e.g. "Mon, Nov 10 · 04:35 PM IST").
 */
export function formatISTClock(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const dayShort = DAY_NAMES_UTC[ist.getUTCDay()].slice(0, 3);
  const monShort = MONTH_SHORT[ist.getUTCMonth()];
  const dateNum = ist.getUTCDate();
  const h24 = ist.getUTCHours();
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = String(h24 % 12 || 12).padStart(2, '0');
  return `${dayShort}, ${monShort} ${dateNum} · ${h12}:${min} ${ampm} IST`;
}

export function getISTHour(now: Date = new Date()): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return ist.getUTCHours();
}

export function formatISTTimeOnly(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const h24 = ist.getUTCHours();
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = String(h24 % 12 || 12).padStart(2, '0');
  return `${h12}:${min} ${ampm} IST`;
}

/**
 * Returns DayName ('Monday'..'Sunday') for any YYYY-MM-DD or current IST day.
 */
export function getISTDayName(dateISO?: string, now: Date = new Date()): DayName {
  if (dateISO && /^\d{4}-\d{2}-\d{2}$/.test(dateISO.trim())) {
    const d = parseISODateUTC(dateISO.trim());
    return DAY_NAMES_UTC[d.getUTCDay()];
  }
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return DAY_NAMES_UTC[ist.getUTCDay()];
}

/**
 * Given any YYYY-MM-DD, returns the Monday (YYYY-MM-DD) of its Monday..Sunday week.
 */
export function getMondayOfWeek(dateISO: string): string {
  const d = parseISODateUTC(dateISO);
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offsetToMonday);
  return formatUTCDateISO(d);
}

export function getSundayOfWeek(mondayISO: string): string {
  return addDaysISO(mondayISO, 6);
}

/**
 * A week (Monday..Sunday) spanning two months belongs to the month
 * with the MAJORITY of its days (always 4 vs 3 or more).
 */
export function getOwningMonthForWeek(mondayISO: string): string {
  const counts = new Map<string, number>();
  for (let i = 0; i < 7; i++) {
    const dayISO = addDaysISO(mondayISO, i);
    const ym = dayISO.slice(0, 7);
    counts.set(ym, (counts.get(ym) || 0) + 1);
  }
  let bestMonth = mondayISO.slice(0, 7);
  let bestCount = -1;
  for (const [ym, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestMonth = ym;
    }
  }
  return bestMonth;
}

export function formatShortDayMonth(dateISO: string): string {
  const d = parseISODateUTC(dateISO);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mon = MONTH_SHORT[d.getUTCMonth()];
  return `${dd} ${mon}`;
}

export function formatMonthLabel(yearMonth: string, long: boolean = false): string {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!m) return yearMonth;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const name = long ? MONTH_LONG[monthIdx] : MONTH_SHORT[monthIdx];
  return `${name || m[2]} ${year}`;
}

/**
 * Builds all Monday-Sunday weeks belonging to a given YYYY-MM under the majority-days rule.
 * Labels strictly follow: "Week N (DD MMM - DD MMM)" e.g. "Week 2 (10 Nov - 16 Nov)".
 */
export function getWeeksForMonth(yearMonth: string, now: Date = new Date()): ISTWeekSpan[] {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!m) return [];
  const y = Number(m[1]);
  const mo = Number(m[2]);

  const firstOfMonthISO = `${m[1]}-${m[2]}-01`;
  const lastDayDate = new Date(Date.UTC(y, mo, 0));
  const lastOfMonthISO = formatUTCDateISO(lastDayDate);

  const todayISO = getISTTodayISO(now);
  const currentMondayISO = getMondayOfWeek(todayISO);

  // Start checking from the Monday of the week containing the 1st of the month,
  // and step forward week-by-week through the week containing the last day of the month.
  let cursorMonday = getMondayOfWeek(firstOfMonthISO);
  const endLimitMonday = getMondayOfWeek(lastOfMonthISO);

  const spans: ISTWeekSpan[] = [];
  let weekNum = 1;

  while (cursorMonday <= endLimitMonday) {
    const owner = getOwningMonthForWeek(cursorMonday);
    if (owner === yearMonth) {
      const sundayISO = getSundayOfWeek(cursorMonday);
      spans.push({
        id: `${cursorMonday}__${sundayISO}`,
        weekNumber: weekNum,
        owningMonth: owner,
        startDate: cursorMonday,
        endDate: sundayISO,
        label: `Week ${weekNum} (${formatShortDayMonth(cursorMonday)} - ${formatShortDayMonth(sundayISO)})`,
        isCurrent: cursorMonday === currentMondayISO,
      });
      weekNum += 1;
    }
    cursorMonday = addDaysISO(cursorMonday, 7);
  }

  return spans;
}

/**
 * Returns the owning month + exact ISTWeekSpan containing today's IST date.
 */
export function getCurrentISTWeekAndMonth(now: Date = new Date()): {
  todayISO: string;
  owningMonth: string;
  week: ISTWeekSpan;
} {
  const todayISO = getISTTodayISO(now);
  const mondayISO = getMondayOfWeek(todayISO);
  const owningMonth = getOwningMonthForWeek(mondayISO);
  const weeks = getWeeksForMonth(owningMonth, now);
  const matched =
    weeks.find(w => w.startDate === mondayISO) ||
    weeks[0] || {
      id: `${mondayISO}__${getSundayOfWeek(mondayISO)}`,
      weekNumber: 1,
      owningMonth,
      startDate: mondayISO,
      endDate: getSundayOfWeek(mondayISO),
      label: `Week 1 (${formatShortDayMonth(mondayISO)} - ${formatShortDayMonth(getSundayOfWeek(mondayISO))})`,
      isCurrent: true,
    };
  return {
    todayISO,
    owningMonth,
    week: matched,
  };
}

/**
 * Computes sorted list of owning YYYY-MM months present in class dates + always includes current IST month.
 */
export function getAvailableOwningMonths(
  dateISOs: string[],
  now: Date = new Date()
): ISTMonthOption[] {
  const { owningMonth: currentOwningMonth } = getCurrentISTWeekAndMonth(now);
  const monthSet = new Set<string>([currentOwningMonth]);

  for (const raw of dateISOs) {
    const clean = (raw || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) continue;
    try {
      const mon = getMondayOfWeek(clean);
      monthSet.add(getOwningMonthForWeek(mon));
    } catch {
      // ignore invalid date
    }
  }

  return Array.from(monthSet)
    .sort((a, b) => a.localeCompare(b))
    .map(ym => ({
      yearMonth: ym,
      label: formatMonthLabel(ym),
      isCurrent: ym === currentOwningMonth,
    }));
}

export function formatShortDateDDMMYY(dateISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (!m) return dateISO;
  return `${m[3]}-${m[2]}-${m[1].slice(2)}`;
}
