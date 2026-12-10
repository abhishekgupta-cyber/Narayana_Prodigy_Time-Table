import type { ClassSession, Faculty } from '../types.ts';

export type DayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export interface WeekOption {
  id: string; // e.g. "2026-11-09__2026-11-15" or "all"
  weekNumber?: number;
  owningMonth?: string; // YYYY-MM
  label: string; // e.g. "Week 2 (09 Nov - 15 Nov)"
  startDate: string; // YYYY-MM-DD (Monday)
  endDate: string;   // YYYY-MM-DD (Sunday)
  isCurrent?: boolean;
}

export interface MonthOption {
  yearMonth: string; // YYYY-MM
  label: string;     // e.g. "Nov 2026"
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

const MONTH_SHORT_NAMES = [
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

export const parseISODateUTC = (dateISO: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (!m) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};

export const formatUTCDateISO = (date: Date): string => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const addDaysISO = (dateISO: string, deltaDays: number): string => {
  const d = parseISODateUTC(dateISO);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUTCDateISO(d);
};

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in Asia/Kolkata (IST, UTC+05:30).
 */
export const getISTTodayISO = (now: Date = new Date()): string => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return formatUTCDateISO(ist);
};

export const toLocalISODate = (date: Date = new Date()): string => getISTTodayISO(date);

export const formatShortDateDDMMYY = (dateISO: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (!m) return dateISO;
  return `${m[3]}-${m[2]}-${m[1].slice(2)}`;
};

export const formatShortDayMonth = (dateISO: string): string => {
  const d = parseISODateUTC(dateISO);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mon = MONTH_SHORT_NAMES[d.getUTCMonth()];
  return `${dd} ${mon}`;
};

export const formatMonthLabel = (yearMonth: string): string => {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!m) return yearMonth;
  const mon = MONTH_SHORT_NAMES[Number(m[2]) - 1] || m[2];
  return `${mon} ${m[1]}`;
};

/**
 * Returns today's Day name strictly in IST (or for an explicit dateISO).
 */
export const getCurrentDayOfWeek = (
  date: Date = new Date()
): DayName => {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return DAY_NAMES_UTC[ist.getUTCDay()];
};

export const getISTDayNameForDate = (dateISO: string): DayName => {
  const d = parseISODateUTC(dateISO);
  return DAY_NAMES_UTC[d.getUTCDay()];
};

export const getMondayOfWeek = (dateISO: string): string => {
  const d = parseISODateUTC(dateISO);
  const dow = d.getUTCDay();
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offsetToMonday);
  return formatUTCDateISO(d);
};

export const getSundayOfWeek = (mondayISO: string): string => addDaysISO(mondayISO, 6);

/**
 * Majority-days rule (4 vs 3): A Monday-Sunday week spanning two months belongs
 * to the month containing >= 4 of its 7 days.
 */
export const getOwningMonthForWeek = (mondayISO: string): string => {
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
};

/**
 * Generates Monday-Sunday weeks belonging to `yearMonth` (YYYY-MM) using the majority-days rule.
 * Labels follow: "Week N (DD MMM - DD MMM)"
 */
export const getWeeksForMonth = (yearMonth: string, now: Date = new Date()): WeekOption[] => {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!m) return [];
  const y = Number(m[1]);
  const mo = Number(m[2]);

  const firstOfMonthISO = `${m[1]}-${m[2]}-01`;
  const lastOfMonthISO = formatUTCDateISO(new Date(Date.UTC(y, mo, 0)));

  const todayISO = getISTTodayISO(now);
  const currentMondayISO = getMondayOfWeek(todayISO);

  let cursorMonday = getMondayOfWeek(firstOfMonthISO);
  const endLimitMonday = getMondayOfWeek(lastOfMonthISO);

  const spans: WeekOption[] = [];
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
};

export const getCurrentISTWeekAndMonth = (
  now: Date = new Date()
): { todayISO: string; owningMonth: string; week: WeekOption } => {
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
  return { todayISO, owningMonth, week: matched };
};

export const getAvailableMonthsFromClasses = (
  classes: Array<Pick<ClassSession, 'dateISO'>>,
  now: Date = new Date()
): MonthOption[] => {
  const { owningMonth: currentOwningMonth } = getCurrentISTWeekAndMonth(now);
  const monthSet = new Set<string>([currentOwningMonth]);

  for (const cls of classes) {
    const clean = (cls?.dateISO || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) continue;
    try {
      const mon = getMondayOfWeek(clean);
      monthSet.add(getOwningMonthForWeek(mon));
    } catch {
      // skip malformed date
    }
  }

  return Array.from(monthSet)
    .sort((a, b) => a.localeCompare(b))
    .map(ym => ({
      yearMonth: ym,
      label: formatMonthLabel(ym),
      isCurrent: ym === currentOwningMonth,
    }));
};

/**
 * Generates current-centered IST academic weeks list for legacy callers like SchedulePdfModal.
 */
export const buildAcademicWeeks = (referenceDate: Date = new Date()): WeekOption[] => {
  const { owningMonth } = getCurrentISTWeekAndMonth(referenceDate);
  const [yStr, mStr] = owningMonth.split('-');
  const baseDate = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));

  const generated: WeekOption[] = [];
  for (let offset = -2; offset <= 4; offset++) {
    const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + offset, 1));
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    generated.push(...getWeeksForMonth(ym, referenceDate));
  }

  return [
    ...generated,
    { id: 'all', label: 'All Weeks', startDate: '', endDate: '' },
  ];
};

export const ACADEMIC_WEEKS: WeekOption[] = buildAcademicWeeks();

export const getCurrentAcademicWeek = (date: Date = new Date()): WeekOption => {
  return getCurrentISTWeekAndMonth(date).week;
};

export const getCurrentAcademicWeekId = (date: Date = new Date()): string => {
  return getCurrentAcademicWeek(date).id;
};

export const isCurrentAcademicWeek = (weekId?: string): boolean => {
  if (!weekId) return false;
  return weekId === getCurrentAcademicWeekId();
};

export const parseWeekIdRange = (
  weekId: string
): { startDate: string; endDate: string } | null => {
  if (!weekId || weekId === 'all') return null;
  const parts = weekId.split('__');
  if (
    parts.length === 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(parts[0]) &&
    /^\d{4}-\d{2}-\d{2}$/.test(parts[1])
  ) {
    return { startDate: parts[0], endDate: parts[1] };
  }
  const found = ACADEMIC_WEEKS.find(w => w.id === weekId);
  if (found && found.startDate && found.endDate) {
    return { startDate: found.startDate, endDate: found.endDate };
  }
  return null;
};

export const isClassInWeek = (cls: ClassSession, weekId: string): boolean => {
  if (!weekId || weekId === 'all') return true;
  const range = parseWeekIdRange(weekId);
  if (!range) return true;
  if (!cls.dateISO) return false;
  return cls.dateISO >= range.startDate && cls.dateISO <= range.endDate;
};

export const filterClassesByWeek = (classes: ClassSession[], weekId: string): ClassSession[] => {
  if (!weekId || weekId === 'all') return classes;
  const range = parseWeekIdRange(weekId);
  if (!range) return classes;
  return classes.filter(cls => cls.dateISO >= range.startDate && cls.dateISO <= range.endDate);
};

export const filterClassesByMonthWeeks = (
  classes: ClassSession[],
  yearMonth: string
): ClassSession[] => {
  if (!yearMonth) return classes;
  const weeks = getWeeksForMonth(yearMonth);
  if (weeks.length === 0) return classes;
  const start = weeks[0].startDate;
  const end = weeks[weeks.length - 1].endDate;
  return classes.filter(c => c.dateISO >= start && c.dateISO <= end);
};

/**
 * Parses any 12-hour or 24-hour time string into total minutes since midnight.
 */
export const parseTimeToMinutes = (timeStr?: string): number => {
  if (!timeStr) return 0;
  const clean = timeStr
    .trim()
    .toUpperCase()
    .replace(/\b([AP])\s*\.?\s*M\.?(?=$|\s|[^A-Z0-9])/g, '$1M')
    .replace(/(\d)\.(\d{2})/g, '$1:$2')
    .trim();
  const match12 = clean.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM)$/i);
  if (match12) {
    let hours = parseInt(match12[1], 10);
    const minutes = match12[2] ? parseInt(match12[2], 10) : 0;
    const ampm = match12[3].toUpperCase();
    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }
  const match24 = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hours = parseInt(match24[1], 10);
    const minutes = parseInt(match24[2], 10);
    return hours * 60 + minutes;
  }
  return 0;
};

export const DAY_ORDER_MAP: Record<string, number> = {
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
  Sunday: 7,
};

export const sortClassesChronologically = (classList: ClassSession[]): ClassSession[] => {
  return [...classList].sort((a, b) => {
    if (a.dateISO && b.dateISO && a.dateISO !== b.dateISO) {
      return a.dateISO.localeCompare(b.dateISO);
    }
    const dayA = DAY_ORDER_MAP[a.day] || 99;
    const dayB = DAY_ORDER_MAP[b.day] || 99;
    if (dayA !== dayB) {
      return dayA - dayB;
    }
    const startA = parseTimeToMinutes(a.startTime);
    const startB = parseTimeToMinutes(b.startTime);
    if (startA !== startB) {
      return startA - startB;
    }
    const endA = parseTimeToMinutes(a.endTime);
    const endB = parseTimeToMinutes(b.endTime);
    if (endA !== endB) {
      return endA - endB;
    }
    return (a.batchName || '').localeCompare(b.batchName || '');
  });
};

export const getCanonicalBatchName = (batchName: string): string => {
  if (!batchName) return '';
  const clean = batchName.trim();
  const upper = clean.toUpperCase();
  if (upper.startsWith('NSEB_WORKSHOP')) return 'NSEB_WORKSHOP';
  if (upper.startsWith('NSEJS_WORKSHOP')) return 'NSEJS_WORKSHOP';
  if (upper.startsWith('NSEA_WORKSHOP')) return 'NSEA_WORKSHOP';
  if (upper.startsWith('NSEC_WORKSHOP')) return 'NSEC_WORKSHOP';
  if (upper.startsWith('NSEP_WORKSHOP')) return 'NSEP_WORKSHOP';
  const subjectSuffixMatch = clean.match(
    /^(.+?)_(PHY|PHYSICS|CHEM|CHEMISTRY|BIO|BIOLOGY|BOTANY|ZOO|ZOOLOGY|ASTRONOMY|MATHS|MATHEMATICS)$/i
  );
  if (subjectSuffixMatch && subjectSuffixMatch[1].length >= 3) {
    return subjectSuffixMatch[1].toUpperCase();
  }
  return clean;
};

export const getMergedBatchName = (batchName: string, enableMerge: boolean = true): string => {
  if (!enableMerge) return (batchName || '').trim();
  return getCanonicalBatchName(batchName);
};

export const normalizeFacultyName = (name?: string): string => {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/\b(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?|sir|mam|ma'am|madam|educator|faculty|teacher)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
};

export const doesClassBelongToFaculty = (
  cls: ClassSession,
  faculty: { id: string; name: string; initials?: string },
  allFaculty: { id: string; name: string; initials?: string }[] = []
): boolean => {
  if (!cls || !faculty) return false;

  if (cls.facultyName?.toLowerCase() === 'all educators' || cls.batchName === 'ALL_BATCHES') {
    return false;
  }

  // Prefer explicit facultyId when facultyName isn't overriding or when both match
  if (cls.facultyId && cls.facultyId === faculty.id) {
    const classFacNorm = normalizeFacultyName(cls.facultyName);
    const targetNorm = normalizeFacultyName(faculty.name);
    if (!classFacNorm || classFacNorm === targetNorm) {
      return true;
    }
  }

  const targetNorm = normalizeFacultyName(faculty.name);
  const classFacNorm = normalizeFacultyName(cls.facultyName);
  const targetInitials = (faculty.initials || '').toLowerCase().trim();

  if (classFacNorm) {
    if (classFacNorm === targetNorm) {
      return true;
    }

    if (targetInitials && classFacNorm === targetInitials) {
      const otherSameInitials = allFaculty.find(
        f => f.id !== faculty.id && (f.initials || '').toLowerCase().trim() === classFacNorm
      );
      if (!otherSameInitials) {
        return true;
      }
    }

    const otherFaculty = allFaculty.find(f => {
      if (f.id === faculty.id) return false;
      const otherNorm = normalizeFacultyName(f.name);
      if (otherNorm && otherNorm === classFacNorm) return true;
      const otherInit = (f.initials || '').toLowerCase().trim();
      if (otherInit && otherInit === classFacNorm) return true;
      return false;
    });
    if (otherFaculty) {
      return false;
    }

    return false;
  }

  const slotParenMatch = cls.slotName?.match(/\(([^)]+)\)/);
  const slotFacNorm = slotParenMatch ? normalizeFacultyName(slotParenMatch[1]) : '';
  if (slotFacNorm) {
    if (slotFacNorm === targetNorm) return true;
    if (targetInitials && slotFacNorm === targetInitials) {
      const otherSameInitials = allFaculty.find(
        f => f.id !== faculty.id && (f.initials || '').toLowerCase().trim() === slotFacNorm
      );
      if (!otherSameInitials) return true;
    }
    return false;
  }

  return cls.facultyId === faculty.id;
};

export const deduplicateFacultyList = (list: Faculty[]): Faculty[] => {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set<string>();
  const result: Faculty[] = [];

  for (const fac of list) {
    if (!fac) continue;
    const cleanId = (fac.id || '').trim();
    if (!cleanId || seenIds.has(cleanId)) continue;
    seenIds.add(cleanId);

    result.push({
      ...fac,
      id: cleanId,
      name: (fac.name || '').trim() || 'Educator',
    });
  }

  return result;
};

export const isWorkshopClass = (c?: {
  batchName?: string;
  slotName?: string;
  classType?: string;
  sessionType?: string;
}): boolean => {
  if (!c) return false;
  if (c.classType === 'workshop') return true;
  if (c.sessionType && c.sessionType.toLowerCase().includes('workshop')) return true;
  const b = (c.batchName || '').toUpperCase();
  const s = (c.slotName || '').toUpperCase();
  if (b.includes('WORKSHOP') || b.startsWith('NMTC') || b.includes('OLYMPIAD')) return true;
  if (s.includes('WORKSHOP') || s.startsWith('NMTC') || s.includes('OLYMPIAD')) return true;
  return false;
};

export const deduplicateClassesList = (classList: ClassSession[]): ClassSession[] => {
  if (!Array.isArray(classList)) return [];
  const map = new Map<string, ClassSession>();

  for (const c of classList) {
    if (!c) continue;
    const batch = (c.batchName || '').trim().toUpperCase();
    if (!batch || /^all[-_\s]*batch/i.test(batch)) continue;

    const dateKey = (c.dateISO || c.dateStr || c.day || '').trim().toUpperCase();
    const timeMinutes = parseTimeToMinutes(c.startTime);
    const key = `${batch}__${dateKey}__${timeMinutes}`;

    if (map.has(key)) {
      const existing = map.get(key)!;
      map.set(key, {
        ...existing,
        ...c,
        id: existing.id || c.id,
      });
    } else {
      map.set(key, c);
    }
  }

  return sortClassesChronologically(Array.from(map.values()));
};

export const getSafeMeetingUrl = (cls?: Partial<ClassSession>): string => {
  if (!cls) return '';
  if (cls.directLink && cls.directLink.trim()) {
    const raw = cls.directLink.trim();
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return raw;
    }
    return `https://${raw}`;
  }
  if (cls.zoomMeetingId && cls.zoomMeetingId.trim()) {
    const cleanId = cls.zoomMeetingId.replace(/\s+/g, '');
    const pwdParam = cls.zoomPassword ? `?pwd=${encodeURIComponent(cls.zoomPassword.trim())}` : '';
    return `https://zoom.us/j/${cleanId}${pwdParam}`;
  }
  return '';
};
