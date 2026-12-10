import type { ClassSession } from '../types.ts';
import { normalizeFacultyName } from './weekUtils.ts';

export interface FacultyOverlapConflict {
  type: 'faculty_overlap';
  facultyName: string;
  facultyId: string;
  dateStr: string;
  dateISO: string;
  day: string;
  timeSlot: string;
  classA: {
    id?: string;
    batchName: string;
    subject: string;
    startTime: string;
    endTime: string;
    slotName?: string;
  };
  classB: {
    id?: string;
    batchName: string;
    subject: string;
    startTime: string;
    endTime: string;
    slotName?: string;
  };
  message: string;
}

export interface DuplicateClassConflict {
  type: 'duplicate_class';
  batchName: string;
  dateStr: string;
  dateISO: string;
  day: string;
  timeSlot: string;
  subject: string;
  facultyName: string;
  classA: {
    id?: string;
    startTime: string;
    endTime: string;
    slotName?: string;
  };
  classB: {
    id?: string;
    startTime: string;
    endTime: string;
    slotName?: string;
  };
  message: string;
}

export interface ConflictDetectionResult {
  hasConflicts: boolean;
  overlapConflicts: FacultyOverlapConflict[];
  duplicateConflicts: DuplicateClassConflict[];
  combinedClassesCount: number;
  totalConflicts: number;
  summary: string;
}

/**
 * Converts "05:00 PM", "5:00PM", "5 PM", or 24-hour "17:00" into total minutes from midnight (0 - 1439)
 */
export const parseTimeToMinutes = (timeStr?: string): number | null => {
  if (!timeStr) return null;
  const clean = timeStr.trim().replace(/\./g, ':');
  const match12 = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const m = match12[2] ? parseInt(match12[2], 10) : 0;
    const ampm = match12[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }
  const match24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return h * 60 + m;
    }
  }
  return null;
};

/**
 * Normalizes subject strings so aliases like "Maths" / "Mathematics" or "Phy" / "Physics" match reliably
 */
export const normalizeSubjectName = (subject?: string): string => {
  const raw = (subject || '').trim().toLowerCase();
  if (!raw || raw === 'general') return 'general';
  if (raw === 'math' || raw === 'maths' || raw === 'mathematics') return 'mathematics';
  if (raw === 'phy' || raw === 'physics') return 'physics';
  if (raw === 'chem' || raw === 'chemistry') return 'chemistry';
  if (raw === 'bio' || raw === 'biology') return 'biology';
  if (raw === 'bot' || raw === 'botany') return 'botany';
  if (raw === 'zoo' || raw === 'zoology') return 'zoology';
  if (raw === 'astro' || raw === 'astronomy') return 'astronomy';
  return raw;
};

/**
 * Checks if two time windows [s1, e1] and [s2, e2] overlap.
 * Considers standard 5-minute buffer if end time is :55
 */
export const doTimeRangesOverlap = (
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean => {
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);

  if (sA === null || eA === null || sB === null || eB === null) {
    // If times are identical strings, they overlap
    return startA.trim().toUpperCase() === startB.trim().toUpperCase();
  }

  // Adjust :55 end slot for 5-minute transition
  const effEndA = eA % 60 === 55 ? eA + 5 : eA;
  const effEndB = eB % 60 === 55 ? eB + 5 : eB;

  // Strict interval overlap: max(startA, startB) < min(endA, endB)
  return Math.max(sA, sB) < Math.min(effEndA, effEndB);
};

/**
 * Checks if two sessions represent a valid Combined Class (same faculty teaching
 * multiple batches together at the exact same time window and compatible subject).
 */
export const isCombinedBatchClass = (
  a: Partial<ClassSession>,
  b: Partial<ClassSession>
): boolean => {
  const startA = a.startTime || '05:00 PM';
  const endA = a.endTime || '05:55 PM';
  const startB = b.startTime || '05:00 PM';
  const endB = b.endTime || '05:55 PM';

  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);

  const sameTimeWindow =
    sA !== null && eA !== null && sB !== null && eB !== null
      ? sA === sB && eA === eB
      : startA.trim().toUpperCase() === startB.trim().toUpperCase() &&
        endA.trim().toUpperCase() === endB.trim().toUpperCase();

  if (!sameTimeWindow) return false;

  const subjA = normalizeSubjectName(a.subject);
  const subjB = normalizeSubjectName(b.subject);
  return subjA === subjB || subjA === 'general' || subjB === 'general';
};

/**
 * Normalizes date for fair comparison.
 * Prefers YYYY-MM-DD if available, falls back to lowercase day name.
 */
export const getComparableDateKey = (cls: Partial<ClassSession>): string => {
  if (cls.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(cls.dateISO.trim())) {
    return cls.dateISO.trim();
  }
  if (cls.dateStr && /^\d{4}-\d{2}-\d{2}$/.test(cls.dateStr.trim())) {
    return cls.dateStr.trim();
  }
  return (cls.day || 'Monday').trim().toLowerCase();
};

/**
 * Merges incoming bulk-uploaded classes with existing classes by replacing any
 * existing entries that have the exact same (batch + date + startTime), so
 * re-uploading an updated timetable does not produce false duplicate conflicts
 * while still catching duplicates inside the uploaded file itself.
 */
export const mergeScheduleForValidation = (
  existingClasses: Partial<ClassSession>[],
  incomingClasses: Partial<ClassSession>[]
): Partial<ClassSession>[] => {
  const incomingKeys = new Set(
    incomingClasses.map(inc => {
      const batch = (inc.batchName || '').trim().toUpperCase();
      const dateKey = getComparableDateKey(inc);
      const startMin = parseTimeToMinutes(inc.startTime);
      const timeKey = startMin !== null ? String(startMin) : (inc.startTime || '').trim().toUpperCase();
      return `${batch}__${dateKey}__${timeKey}`;
    })
  );

  const remainingExisting = existingClasses.filter(ext => {
    const batch = (ext.batchName || '').trim().toUpperCase();
    const dateKey = getComparableDateKey(ext);
    const startMin = parseTimeToMinutes(ext.startTime);
    const timeKey = startMin !== null ? String(startMin) : (ext.startTime || '').trim().toUpperCase();
    return !incomingKeys.has(`${batch}__${dateKey}__${timeKey}`);
  });

  return [...remainingExisting, ...incomingClasses];
};

/**
 * Check if a class is an active scheduled session (cancelled classes are strictly ignored)
 */
export const isActiveClass = (cls: Partial<ClassSession>): boolean => {
  if (cls.isCancelled) return false;
  if (cls.isHoliday) return false;
  if (cls.cancellationReason && /cancelled/i.test(cls.cancellationReason)) return false;
  return true;
};

/**
 * Determines whether a session is a doubt session or regular lecture
 */
export const isDoubtSession = (cls: Partial<ClassSession>): boolean => {
  if (cls.classType === 'doubt') return true;
  if (cls.slotName && /doubt/i.test(cls.slotName)) return true;
  if (cls.subject && /doubt/i.test(cls.subject)) return true;
  if (cls.holidayTitle && /doubt/i.test(cls.holidayTitle)) return true;
  return false;
};

/**
 * Main Detection Engine: Checks for faculty time overlaps and duplicate classes.
 * - Cancelled & Holiday classes are NOT counted as conflicts.
 * - Combined Classes (same faculty teaching 2+ different batches at the exact same
 *   time window & compatible subject) are ALLOWED and not flagged as conflicts.
 */
export const detectScheduleConflicts = (
  classList: Partial<ClassSession>[]
): ConflictDetectionResult => {
  const overlapConflicts: FacultyOverlapConflict[] = [];
  const duplicateConflicts: DuplicateClassConflict[] = [];
  let combinedClassesCount = 0;

  // Filter only active, non-cancelled classes
  const activeList = classList.filter(isActiveClass);

  for (let i = 0; i < activeList.length; i++) {
    for (let j = i + 1; j < activeList.length; j++) {
      const a = activeList[i];
      const b = activeList[j];

      // Skip if they are the exact same record by id
      if (a.id && b.id && a.id === b.id) continue;

      const dateKeyA = getComparableDateKey(a);
      const dateKeyB = getComparableDateKey(b);

      // Must be on the same date/day to conflict
      if (dateKeyA !== dateKeyB) continue;

      const startA = a.startTime || '05:00 PM';
      const endA = a.endTime || '05:55 PM';
      const startB = b.startTime || '05:00 PM';
      const endB = b.endTime || '05:55 PM';

      const timesOverlap = doTimeRangesOverlap(startA, endA, startB, endB);
      if (!timesOverlap) continue;

      const batchA = (a.batchName || '').trim();
      const batchB = (b.batchName || '').trim();
      const subjA = (a.subject || '').trim();
      const subjB = (b.subject || '').trim();

      // Check 1: Duplicate Class Entry
      // Same batch, same date, same time, and same subject (or identical start time)
      const isSameBatch = batchA.toUpperCase() === batchB.toUpperCase();
      const isSameSubject = subjA.toUpperCase() === subjB.toUpperCase();
      const sMinA = parseTimeToMinutes(startA);
      const sMinB = parseTimeToMinutes(startB);
      const isSameStart =
        sMinA !== null && sMinB !== null
          ? sMinA === sMinB
          : startA.trim().toUpperCase() === startB.trim().toUpperCase();

      if (isSameBatch && (isSameSubject || isSameStart)) {
        duplicateConflicts.push({
          type: 'duplicate_class',
          batchName: batchA,
          dateStr: a.dateStr || a.dateISO || a.day || 'Scheduled Date',
          dateISO: a.dateISO || '',
          day: a.day || 'Day',
          timeSlot: `${startA} – ${endA}`,
          subject: subjA || subjB,
          facultyName: a.facultyName || b.facultyName || 'Educator',
          classA: {
            id: a.id,
            startTime: startA,
            endTime: endA,
            slotName: a.slotName
          },
          classB: {
            id: b.id,
            startTime: startB,
            endTime: endB,
            slotName: b.slotName
          },
          message: `Duplicate class entry detected for batch "${batchA}" on ${a.day || dateKeyA} (${startA}–${endA}) with subject "${subjA || subjB}".`
        });
        // Skip faculty overlap check if already flagged as duplicate class
        continue;
      }

      // Check 2: Faculty Time Overlap (different batches)
      const facNameA = (a.facultyName || '').trim();
      const facNameB = (b.facultyName || '').trim();

      // Exclude generic placeholder educators and holidays
      if (
        !facNameA ||
        !facNameB ||
        /^(all\s+educators|educator|holiday|institute)$/i.test(facNameA) ||
        /^(all\s+educators|educator|holiday|institute)$/i.test(facNameB)
      ) {
        continue;
      }

      const normA = normalizeFacultyName(facNameA);
      const normB = normalizeFacultyName(facNameB);
      const sameFaculty = (normA && normB && normA === normB) || (a.facultyId && b.facultyId && a.facultyId === b.facultyId);

      if (sameFaculty) {
        // Allow Combined Classes: same faculty teaching multiple batches at the exact same timing & compatible subject
        if (isCombinedBatchClass(a, b)) {
          combinedClassesCount += 1;
          continue;
        }

        overlapConflicts.push({
          type: 'faculty_overlap',
          facultyName: a.facultyName || b.facultyName || facNameA,
          facultyId: a.facultyId || b.facultyId || '',
          dateStr: a.dateStr || a.dateISO || a.day || 'Scheduled Date',
          dateISO: a.dateISO || '',
          day: a.day || 'Day',
          timeSlot: `${startA} – ${endA}`,
          classA: {
            id: a.id,
            batchName: batchA,
            subject: subjA,
            startTime: startA,
            endTime: endA,
            slotName: a.slotName
          },
          classB: {
            id: b.id,
            batchName: batchB,
            subject: subjB,
            startTime: startB,
            endTime: endB,
            slotName: b.slotName
          },
          message: `Faculty Overlap: ${a.facultyName} is scheduled simultaneously in "${batchA}" (${startA}–${endA}) and "${batchB}" (${startB}–${endB}) on ${a.day || dateKeyA}.`
        });
      }
    }
  }

  const totalConflicts = overlapConflicts.length + duplicateConflicts.length;
  return {
    hasConflicts: totalConflicts > 0,
    overlapConflicts,
    duplicateConflicts,
    combinedClassesCount,
    totalConflicts,
    summary:
      totalConflicts === 0
        ? combinedClassesCount > 0
          ? `No scheduling conflicts detected (${combinedClassesCount} combined batch session pair(s) verified).`
          : 'No scheduling conflicts or duplicates detected.'
        : `${overlapConflicts.length} faculty overlap(s) and ${duplicateConflicts.length} duplicate class(es) detected.`
  };
};
