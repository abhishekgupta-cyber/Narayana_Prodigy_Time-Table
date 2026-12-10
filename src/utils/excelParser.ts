import readXlsxFile from 'read-excel-file/browser';
import type { ClassSession, Faculty, SubjectType } from '../types';
import {
  formatShortDateDDMMYY,
  formatUTCDateISO,
  getISTDayNameForDate,
  getISTTodayISO,
  normalizeFacultyName,
} from './weekUtils';

export type RawCellValue = string | number | boolean | Date | null | undefined;

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function normalizeSubjectType(rawSubject?: string): SubjectType {
  const s = (rawSubject || '').trim().toLowerCase();
  if (!s) return 'General';
  if (s.includes('phy')) return 'Physics';
  if (s.includes('chem')) return 'Chemistry';
  if (s.includes('math')) return 'Maths';
  if (s.includes('zoo')) return 'Zoology';
  if (s.includes('bot')) return 'Botany';
  if (s.includes('bio')) return 'Biology';
  if (s.includes('astro')) return 'Astronomy';
  return 'General';
}

/**
 * Converts Excel Date objects, Excel serial numbers, or date strings into exact YYYY-MM-DD
 * without any local timezone -1 day shift.
 */
export function normalizeExcelDateCell(cell: RawCellValue, fallbackYear?: number): string {
  if (cell === null || cell === undefined || cell === '') return '';

  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    return formatUTCDateISO(cell);
  }

  // Excel serial date (days since 1899-12-30 UTC)
  if (typeof cell === 'number' && Number.isFinite(cell) && cell > 20000 && cell < 80000) {
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const ms = excelEpochMs + Math.round(cell) * 86400 * 1000;
    return formatUTCDateISO(new Date(ms));
  }

  const raw = String(cell).trim();
  if (!raw) return '';

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD-MM-YYYY / DD/MM/YYYY / DD-MM-YY
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(raw);
  if (dmyMatch) {
    let d = Number(dmyMatch[1]);
    let m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    // Handle MM/DD/YYYY if second field exceeds 12
    if (m > 12 && d <= 12) {
      const tmp = d;
      d = m;
      m = tmp;
    }
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Named month: "10 Nov 2026" or "10-Nov-26" or "Nov 10, 2026"
  const dMonY = /^(\d{1,2})[\s,-]+([A-Za-z]+)[\s,-]*(\d{2,4})?$/.exec(raw);
  if (dMonY) {
    const d = Number(dMonY[1]);
    const m = MONTH_MAP[dMonY[2].toLowerCase()];
    let y = dMonY[3] ? Number(dMonY[3]) : fallbackYear || Number(getISTTodayISO().slice(0, 4));
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const monDY = /^([A-Za-z]+)\s+(\d{1,2})(?:,\s*|\s+)?(\d{2,4})?$/.exec(raw);
  if (monDY) {
    const m = MONTH_MAP[monDY[1].toLowerCase()];
    const d = Number(monDY[2]);
    let y = monDY[3] ? Number(monDY[3]) : fallbackYear || Number(getISTTodayISO().slice(0, 4));
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

export function normalizeExcelTimeCell(cell: RawCellValue): string {
  if (cell === null || cell === undefined || cell === '') return '';

  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const h24 = cell.getUTCHours();
    const min = cell.getUTCMinutes();
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${ampm}`;
  }

  // Excel fractional day (0 <= cell < 1)
  if (typeof cell === 'number' && Number.isFinite(cell) && cell >= 0 && cell < 1) {
    const totalMinutes = Math.round(cell * 24 * 60);
    const h24 = Math.floor(totalMinutes / 60) % 24;
    const min = totalMinutes % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${ampm}`;
  }

  const clean = String(cell)
    .trim()
    .replace(/(\d)\.(\d{2})/g, '$1:$2')
    .replace(/\s+/g, ' ');

  const match12 = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM)$/i.exec(clean);
  if (match12) {
    const h = String(Number(match12[1])).padStart(2, '0');
    const m = String(Number(match12[2] || '0')).padStart(2, '0');
    return `${h}:${m} ${match12[3].toUpperCase()}`;
  }

  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(clean);
  if (match24) {
    const h24 = Number(match24[1]);
    const min = Number(match24[2]);
    if (h24 >= 0 && h24 <= 23 && min >= 0 && min <= 59) {
      const ampm = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 || 12;
      return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${ampm}`;
    }
  }

  return clean;
}

/**
 * Parses ranges like "4:15–4:45 PM", "5:00-5:55 PM", "04:00 PM – 05:00 PM", or "11:00–12:30 PM",
 * including Windows-1252 / UTF-8 en-dash/em-dash/replacement dashes.
 */
export function parseTimeRangeString(raw: RawCellValue): { startTime: string; endTime: string } | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;

  const parts = text
    .split(/\s*(?:[-\u2012-\u2015\u2212\uFFFD]|\bto\b)\s*/i)
    .map(p => p.trim())
    .filter(Boolean);

  if (parts.length < 2) return null;

  const startRaw = parts[0];
  const endRaw = parts[1];

  const endSuffixMatch = /\b(AM|PM)\s*$/i.exec(endRaw);
  const startSuffixMatch = /\b(AM|PM)\s*$/i.exec(startRaw);

  const endNorm = normalizeExcelTimeCell(endRaw);
  let startNorm = '';

  if (startSuffixMatch) {
    startNorm = normalizeExcelTimeCell(startRaw);
  } else if (endSuffixMatch) {
    // Infer AM/PM for start when only the end has AM/PM (e.g. "4:15–4:45 PM", "11:00–12:30 PM")
    const endAmPm = endSuffixMatch[1].toUpperCase();
    const endHMatch = /^(\d{1,2})/.exec(endRaw);
    const startHMatch = /^(\d{1,2})(?::(\d{2}))?$/.exec(startRaw.replace(/(\d)\.(\d{2})/g, '$1:$2'));

    if (startHMatch && endHMatch) {
      const startH = Number(startHMatch[1]);
      const startMin = Number(startHMatch[2] || '0');
      const endH = Number(endHMatch[1]);

      let inferredSuffix = endAmPm;
      if (endAmPm === 'PM') {
        if (endH === 12) {
          inferredSuffix = startH >= 7 && startH <= 11 ? 'AM' : 'PM';
        } else if (startH < 12 && startH > endH) {
          inferredSuffix = 'AM';
        }
      }
      startNorm = `${String(startH).padStart(2, '0')}:${String(startMin).padStart(2, '0')} ${inferredSuffix}`;
    } else {
      startNorm = normalizeExcelTimeCell(`${startRaw} ${endAmPm}`);
    }
  } else {
    startNorm = normalizeExcelTimeCell(startRaw);
  }

  if (!startNorm || !endNorm) return null;
  return { startTime: startNorm, endTime: endNorm };
}

/**
 * Extracts YYYY-MM-DD from Matrix section headers such as:
 * "Monday (30-11-2026)", "Tuesday(01-12-2026)", "30-11-2026", or an Excel Date object.
 */
function extractDateFromMatrixRow(row: RawCellValue[]): string {
  for (let c = 0; c < Math.min(row.length, 3); c++) {
    const cell = row[c];
    if (cell === null || cell === undefined || cell === '') continue;

    if (cell instanceof Date || typeof cell === 'number') {
      const direct = normalizeExcelDateCell(cell);
      if (direct) return direct;
    }

    const str = String(cell).trim();
    if (!str) continue;

    // Look inside parentheses first e.g. "Tuesday(01-12-2026)"
    const parenMatch = /\(([^)]+)\)/.exec(str);
    if (parenMatch) {
      const fromParen = normalizeExcelDateCell(parenMatch[1]);
      if (fromParen) return fromParen;
    }

    // Look for inline date pattern e.g. "Monday 30-11-2026" or "30/11/2026"
    const inlineMatch =
      /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[\s,-]+[A-Za-z]+[\s,-]*\d{2,4})/.exec(
        str
      );
    if (inlineMatch) {
      const fromInline = normalizeExcelDateCell(inlineMatch[1]);
      if (fromInline) return fromInline;
    }

    const direct = normalizeExcelDateCell(str);
    if (direct) return direct;
  }
  return '';
}

function isMatrixHeaderRow(row: RawCellValue[]): boolean {
  if (!row || row.length < 3) return false;
  const col0 = String(row[0] ?? '').trim().toLowerCase();
  const col1 = String(row[1] ?? '').trim().toLowerCase();

  const looksLikeDayOrDate = col0 === 'day' || col0 === 'days' || col0 === 'date' || col0.includes('day');
  const looksLikeTimeSlot =
    col1.includes('time') || col1.includes('slot') || col1.includes('timing');

  if (!looksLikeDayOrDate || !looksLikeTimeSlot) return false;

  // Reject flat format headers like "Date, Day, Start Time, End Time, Faculty Name, Subject, Batch Name"
  const restLower = row.slice(2).map(c => String(c ?? '').trim().toLowerCase());
  if (
    restLower.some(h => h === 'faculty' || h === 'faculty name' || h === 'batch name' || h === 'start time' || h === 'end time')
  ) {
    return false;
  }

  return restLower.some(Boolean);
}

/**
 * Parses cells like:
 * - "Maths (Ram Niwas Sir)"
 * - "Botany(Vimal Sir)"
 * - "Physics (Lokesh Sir) [Doubt]"
 * - "Holiday"
 */
export function parseMatrixCellContent(rawText: string): {
  subject: SubjectType;
  facultyName: string;
  classType: ClassSession['classType'];
  isHoliday: boolean;
  holidayTitle?: string;
} | null {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean || /^(-+|n\/a|na|nil|none|off|break)$/i.test(clean)) {
    return null;
  }

  if (/\bholiday\b/i.test(clean)) {
    return {
      subject: 'General',
      facultyName: 'All Educators',
      classType: 'class',
      isHoliday: true,
      holidayTitle: clean,
    };
  }

  const classType: ClassSession['classType'] = /\bdoubt\b/i.test(clean)
    ? 'doubt'
    : /\bworkshop\b/i.test(clean)
      ? 'workshop'
      : 'class';

  // Strip optional "[Doubt]" / "(Doubt)" trailing markers when extracting Subject (Faculty)
  const parenMatch = /^([^(]+?)\s*\(([^)]+)\)/.exec(clean);
  if (parenMatch) {
    const rawSubj = parenMatch[1].replace(/\b(doubt|workshop|class)\b/gi, '').trim();
    const rawFac = parenMatch[2].trim();
    return {
      subject: normalizeSubjectType(rawSubj),
      facultyName: rawFac || 'Educator',
      classType,
      isHoliday: false,
    };
  }

  // Fallback "Subject - Faculty"
  const dashMatch = /^([^-\u2013\u2014]+?)\s*[-\u2013\u2014]\s*(.+)$/.exec(clean);
  if (dashMatch) {
    const subjCandidate = normalizeSubjectType(dashMatch[1]);
    if (subjCandidate !== 'General') {
      return {
        subject: subjCandidate,
        facultyName: dashMatch[2].trim() || 'Educator',
        classType,
        isHoliday: false,
      };
    }
  }

  return {
    subject: normalizeSubjectType(clean),
    facultyName: clean,
    classType,
    isHoliday: false,
  };
}

/**
 * Parses Narayana Prodigy Matrix Timetable rows:
 *   Row header: Day, Time Slot, <Batch1>, <Batch2>, ...
 *   Date section row: Monday (30-11-2026), ...
 *   Slot rows: Monday, 5:00–5:55 PM, <Subject (Faculty)>, ...
 * Supports multiple stacked matrix blocks inside the same sheet.
 */
function parseMatrixRowsToSessions(
  rows: RawCellValue[][],
  facultyList: Faculty[]
): Partial<ClassSession>[] {
  const sessions: Partial<ClassSession>[] = [];
  let activeBatches: Array<{ colIdx: number; batchName: string }> = [];
  let activeDateISO = '';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || [];
    if (row.every(c => c === null || c === undefined || String(c).trim() === '')) {
      continue;
    }

    // New matrix block header (supports both top header and stacked sub-tables like File 1 + File 2)
    if (isMatrixHeaderRow(row)) {
      activeBatches = [];
      for (let c = 2; c < row.length; c++) {
        const bName = String(row[c] ?? '').trim();
        if (bName) {
          activeBatches.push({ colIdx: c, batchName: bName });
        }
      }
      activeDateISO = '';
      continue;
    }

    if (activeBatches.length === 0) continue;

    // Check if this row is a Date section header row e.g. "Monday (30-11-2026)" or "Tuesday(01-12-2026)"
    const extractedDate = extractDateFromMatrixRow(row);
    const rowTimeStr = String(row[1] ?? '').trim();
    const rowHasBatchEntries = activeBatches.some(b => String(row[b.colIdx] ?? '').trim() !== '');

    if (extractedDate && !rowTimeStr && !rowHasBatchEntries) {
      activeDateISO = extractedDate;
      continue;
    }

    // If a row itself carries a date AND time slot in col 0/1
    const rowDateISO = extractedDate || activeDateISO;
    if (!rowDateISO) continue;

    const timeRange = parseTimeRangeString(row[1]);
    if (!timeRange) continue;

    const istDay = getISTDayNameForDate(rowDateISO);

    for (const { colIdx, batchName } of activeBatches) {
      const rawCell = String(row[colIdx] ?? '').trim();
      if (!rawCell) continue;

      const parsedCell = parseMatrixCellContent(rawCell);
      if (!parsedCell) continue;

      const targetNorm = normalizeFacultyName(parsedCell.facultyName);
      const matchedFac = facultyList.find(f => normalizeFacultyName(f.name) === targetNorm);

      const finalFaculty = parsedCell.isHoliday
        ? 'All Educators'
        : matchedFac?.name || parsedCell.facultyName;
      const cleanFacId = parsedCell.isHoliday
        ? 'all'
        : matchedFac?.id ||
          (targetNorm ? `fac-${targetNorm}` : `fac-${Date.now().toString(36)}`);
      const finalSubject =
        parsedCell.subject !== 'General'
          ? parsedCell.subject
          : (matchedFac?.subject as SubjectType) || 'General';
      const resolvedClassType: ClassSession['classType'] =
        parsedCell.classType === 'doubt'
          ? 'doubt'
          : parsedCell.classType === 'workshop' || batchName.toUpperCase().includes('WORKSHOP')
            ? 'workshop'
            : 'class';

      sessions.push({
        dateISO: rowDateISO,
        dateStr: formatShortDateDDMMYY(rowDateISO),
        day: istDay,
        startTime: timeRange.startTime,
        endTime: timeRange.endTime,
        slotName: `${batchName} (${finalFaculty.toUpperCase()})`,
        facultyId: cleanFacId,
        facultyName: finalFaculty,
        subject: finalSubject,
        batchName,
        roomNo: batchName,
        classType: resolvedClassType,
        isHoliday: parsedCell.isHoliday,
        holidayTitle: parsedCell.holidayTitle,
        isCancelled: parsedCell.isHoliday,
        cancellationReason: parsedCell.isHoliday ? `HOLIDAY: ${parsedCell.holidayTitle}` : undefined,
        notesStatus: 'pending',
        taskComplete: false,
      });
    }
  }

  return sessions;
}

/**
 * Parses either Narayana Matrix Timetable rows OR flat 1-row-per-class spreadsheet rows
 * into normalized ClassSession partials.
 */
export function parseSpreadsheetRowsToSessions(
  rows: RawCellValue[][],
  facultyList: Faculty[] = []
): Partial<ClassSession>[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  // Auto-detect Narayana Matrix Timetable format ("Day | Time Slot | Batch1 | Batch2 ...")
  const hasMatrixHeader = rows.slice(0, 15).some(r => isMatrixHeaderRow(r));
  if (hasMatrixHeader) {
    return parseMatrixRowsToSessions(rows, facultyList);
  }

  // Fallback: Flat 1-row-per-class format ("Date | Day | Start Time | End Time | Slot | Faculty | Subject | Batch")
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = (rows[i] || []).map(c => String(c ?? '').toLowerCase());
    const score = cells.filter(c =>
      /(date|day|faculty|teacher|educator|batch|subject|start|time)/.test(c)
    ).length;
    if (score >= 2) {
      headerRowIdx = i;
      break;
    }
  }

  const headerCols = (rows[headerRowIdx] || []).map(h => String(h ?? '').trim().toLowerCase());
  const findColIdx = (keywords: string[], excludeKeywords: string[] = []) =>
    headerCols.findIndex(
      h =>
        keywords.some(k => h.includes(k)) &&
        !excludeKeywords.some(ex => h.includes(ex))
    );

  const dateIdx = findColIdx(['date']);
  const startIdx = findColIdx(['start', 'time from', 'from time']);
  const endIdx = findColIdx(['end', 'time to', 'to time']);
  const timeIdx = findColIdx(['time', 'timing', 'slot time'], ['start', 'end']);
  const slotIdx = findColIdx(['slot'], ['time']);
  const facIdx = findColIdx(['faculty', 'teacher', 'educator', 'instructor']);
  const subjIdx = findColIdx(['subject', 'sub']);
  const batchIdx = findColIdx(['batch', 'class name', 'program', 'workshop']);
  const typeIdx = findColIdx(['type', 'category', 'mode']);
  const linkIdx = findColIdx(['link', 'meeting', 'zoom url', 'url']);

  const sessions: Partial<ClassSession>[] = [];

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (row.every(c => c === null || c === undefined || String(c).trim() === '')) {
      continue;
    }

    const rawDateCell = dateIdx !== -1 ? row[dateIdx] : row[0];
    const cleanDateISO = normalizeExcelDateCell(rawDateCell);
    if (!cleanDateISO) {
      continue;
    }

    let startVal = startIdx !== -1 ? normalizeExcelTimeCell(row[startIdx]) : '';
    let endVal = endIdx !== -1 ? normalizeExcelTimeCell(row[endIdx]) : '';

    if ((!startVal || !endVal) && timeIdx !== -1 && row[timeIdx]) {
      const range = parseTimeRangeString(row[timeIdx]);
      if (range) {
        startVal = startVal || range.startTime;
        endVal = endVal || range.endTime;
      }
    }

    if (!startVal) startVal = normalizeExcelTimeCell(row[2]) || '05:00 PM';
    if (!endVal) endVal = normalizeExcelTimeCell(row[3]) || '05:55 PM';

    const slotVal = slotIdx !== -1 ? String(row[slotIdx] ?? '').trim() : String(row[4] ?? '').trim();
    const facNameVal = facIdx !== -1 ? String(row[facIdx] ?? '').trim() : String(row[5] ?? '').trim();
    const subjVal = subjIdx !== -1 ? String(row[subjIdx] ?? '').trim() : String(row[6] ?? '').trim();
    const batchVal = batchIdx !== -1 ? String(row[batchIdx] ?? '').trim() : String(row[7] ?? '').trim();
    const typeVal = typeIdx !== -1 ? String(row[typeIdx] ?? '').trim() : String(row[8] ?? 'class').trim();
    const linkVal = linkIdx !== -1 ? String(row[linkIdx] ?? '').trim() : '';

    if (!batchVal && !facNameVal) continue;

    const istDay = getISTDayNameForDate(cleanDateISO);
    const targetNorm = normalizeFacultyName(facNameVal);
    const matchedFac = facultyList.find(f => normalizeFacultyName(f.name) === targetNorm);

    const cleanFacId =
      matchedFac?.id ||
      (targetNorm ? `fac-${targetNorm}` : `fac-${Date.now().toString(36)}`);
    const finalFaculty = matchedFac?.name || facNameVal || 'Educator';
    const finalBatch = batchVal || (matchedFac ? `${matchedFac.subject?.toUpperCase()}_BATCH` : 'GENERAL_BATCH');
    const finalSubject = normalizeSubjectType(subjVal || matchedFac?.subject || 'General');
    const lowerType = typeVal.toLowerCase();
    const resolvedClassType: ClassSession['classType'] = lowerType.includes('doubt')
      ? 'doubt'
      : lowerType.includes('workshop') || finalBatch.toUpperCase().includes('WORKSHOP')
        ? 'workshop'
        : 'class';

    sessions.push({
      dateISO: cleanDateISO,
      dateStr: formatShortDateDDMMYY(cleanDateISO),
      day: istDay,
      startTime: startVal,
      endTime: endVal,
      slotName: slotVal || `${finalBatch} (${finalFaculty.toUpperCase()})`,
      facultyId: cleanFacId,
      facultyName: finalFaculty,
      subject: finalSubject,
      batchName: finalBatch,
      roomNo: finalBatch,
      classType: resolvedClassType,
      isCancelled: false,
      notesStatus: 'pending',
      taskComplete: false,
      directLink: linkVal || undefined,
    });
  }

  return sessions;
}

export function parseCsvLines(content: string): RawCellValue[][] {
  const rawLines = content
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];
  const firstLine = rawLines[0];
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',')
      ? '\t'
      : firstLine.includes(';') && !firstLine.includes(',')
        ? ';'
        : ',';

  return rawLines.map(lineStr => {
    if (delimiter === '\t' || delimiter === ';') {
      return lineStr.split(delimiter).map(c => c.replace(/^"|"$/g, '').trim());
    }
    return lineStr
      .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
      .map(c => c.replace(/^"|"$/g, '').trim());
  });
}

async function readCsvTextWithEncodingFallback(file: File): Promise<string> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      return new TextDecoder('windows-1252').decode(buffer);
    }
  }
  return file.text();
}

/**
 * Parses an uploaded `.xlsx`, `.csv`, or `.json` file into normalized ClassSession records.
 * Both `.xlsx` and `.csv` follow the exact same Matrix & Flat parsing pipeline.
 */
export async function parseTimetableFile(
  file: File,
  facultyList: Faculty[] = []
): Promise<Partial<ClassSession>[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.xlsx')) {
    const sheets = await readXlsxFile(file);
    const allSessions: Partial<ClassSession>[] = [];
    for (const sheet of sheets) {
      const parsed = parseSpreadsheetRowsToSessions(sheet.data as RawCellValue[][], facultyList);
      allSessions.push(...parsed);
    }
    return allSessions;
  }

  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const parsedRaw = JSON.parse(text);
    const list = Array.isArray(parsedRaw)
      ? parsedRaw
      : Array.isArray(parsedRaw?.classes)
        ? parsedRaw.classes
        : [];
    return list.map((item: any) => {
      const dateISO = normalizeExcelDateCell(item.dateISO || item.dateStr) || '';
      return {
        ...item,
        dateISO,
        dateStr: dateISO ? formatShortDateDDMMYY(dateISO) : item.dateStr || '',
        day: dateISO ? getISTDayNameForDate(dateISO) : item.day || 'Monday',
      };
    });
  }

  const csvText = await readCsvTextWithEncodingFallback(file);
  const csvRows = parseCsvLines(csvText);
  return parseSpreadsheetRowsToSessions(csvRows, facultyList);
}
