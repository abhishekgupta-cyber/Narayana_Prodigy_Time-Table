import { neon } from '@neondatabase/serverless';
import type {
  BatchFolder,
  ClassSession,
  Faculty,
  PortalSettings,
  PreRestoreBackupSlot,
  RollingBackupSlot,
} from '../src/types.ts';
import {
  formatISTTimeOnly,
  formatShortDateDDMMYY,
  getISTDayName,
  getISTHour,
  getISTTodayISO,
} from './istCalendar.ts';
import { RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_MS } from './auth.ts';

export const DEFAULT_PORTAL_SETTINGS: PortalSettings = {
  themeMode: 'system',
  showSciParticles: false,
  blurIntensity: 0,
  soundEffects: false,
  autoRollingBackup: true,
  dailyLinkAutoReset: false,
  highCapacityMode: false,
};

export interface SqlQuerySpec {
  text: string;
  params?: any[];
}

export interface SqlExecutor {
  query(text: string, params?: any[]): Promise<Record<string, any>[]>;
  transaction(queries: SqlQuerySpec[]): Promise<any[]>;
}

function createNeonExecutor(databaseUrl: string): SqlExecutor {
  const sql = neon(databaseUrl);
  return {
    query(text: string, params?: any[]) {
      return sql.query(text, params);
    },
    transaction(queries: SqlQuerySpec[]) {
      if (queries.length === 0) return Promise.resolve([]);
      return sql.transaction(txn => queries.map(q => txn.query(q.text, q.params)));
    },
  };
}

export interface ClassPatchInput {
  day?: ClassSession['day'];
  dateStr?: string;
  dateISO?: string;
  startTime?: string;
  endTime?: string;
  slotName?: string;
  subject?: ClassSession['subject'];
  facultyId?: string;
  facultyName?: string;
  batchName?: string;
  roomNo?: string;
  classType?: ClassSession['classType'];
  sessionType?: string;
  isCancelled?: boolean;
  cancellationReason?: string;
  isHoliday?: boolean;
  holidayTitle?: string;
  notesStatus?: ClassSession['notesStatus'];
  notesUrl?: string;
  taskComplete?: boolean;
  directLink?: string;
  zoomMeetingId?: string;
  zoomPassword?: string;
}

export interface DbRepository {
  ensureSchema(): Promise<void>;
  getAllFaculty(): Promise<Faculty[]>;
  getAllBatches(): Promise<BatchFolder[]>;
  getAllClasses(includeSensitive?: boolean): Promise<ClassSession[]>;
  getClassesForFaculty(facultyId: string): Promise<ClassSession[]>;
  getClassesInDateRange(startDateISO: string, endDateISO: string): Promise<ClassSession[]>;
  getAllClassDates(): Promise<string[]>;
  upsertClasses(classes: ClassSession[]): Promise<number>;
  insertClass(cls: ClassSession): Promise<ClassSession>;
  updateClassById(id: string, patch: ClassPatchInput): Promise<ClassSession | null>;
  deleteClassById(id: string): Promise<boolean>;
  deleteClassesInRange(startDateISO: string, endDateISO: string): Promise<number>;
  clearCancelledFlags(): Promise<number>;
  purgeCancelledClasses(): Promise<number>;
  declareHoliday(dateISO: string, batchTarget: string, holidayTitle: string, endDateISO?: string): Promise<void>;
  upsertFaculty(fac: Faculty): Promise<Faculty>;
  updateFacultyById(id: string, patch: Partial<Faculty>): Promise<Faculty | null>;
  deleteFacultyById(id: string): Promise<boolean>;
  upsertBatch(batch: BatchFolder): Promise<BatchFolder>;
  renameBatch(oldName: string, newName: string): Promise<void>;
  deleteBatchById(id: string): Promise<boolean>;
  getSettings(): Promise<PortalSettings>;
  saveSettings(settings: PortalSettings): Promise<PortalSettings>;
  getAdminAuthState(): Promise<{ passwordHash: string; passwordSalt: string; sessionVersion: number } | null>;
  getEffectiveSessionVersion(): Promise<number>;
  updateAdminPasswordHash(hash: string, salt: string): Promise<number>;
  getRollingBackups(): Promise<RollingBackupSlot[]>;
  getPreRestoreBackups(): Promise<PreRestoreBackupSlot[]>;
  triggerRollingBackup(type: RollingBackupSlot['type'], now?: Date): Promise<RollingBackupSlot>;
  runMorningCatchupBackupIfNeeded(now?: Date): Promise<RollingBackupSlot | null>;
  restoreFromSnapshot(
    classes: ClassSession[],
    reason?: string,
    now?: Date
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot }>;
  restoreFromPreRestoreBackup(
    id: string,
    now?: Date
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot } | null>;
  checkLoginRateLimit(ipHash: string, nowMs?: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
  recordFailedLogin(ipHash: string, nowMs?: number): Promise<{ blocked: boolean; retryAfterSec: number }>;
  clearLoginAttempts(ipHash: string): Promise<void>;
}

const FACULTY_COLORS = [
  { color: '#0284c7', borderColor: '#38bdf8', badgeBg: 'bg-sky-500/15 text-sky-400 border border-sky-500/30' },
  { color: '#059669', borderColor: '#34d399', badgeBg: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' },
  { color: '#d97706', borderColor: '#fbbf24', badgeBg: 'bg-amber-500/15 text-amber-400 border border-amber-500/30' },
  { color: '#7c3aed', borderColor: '#a78bfa', badgeBg: 'bg-purple-500/15 text-purple-400 border border-purple-500/30' },
  { color: '#e11d48', borderColor: '#fb7185', badgeBg: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' },
];

export function normalizeFacultySlug(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\b(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?|sir|mam|ma'am|madam|educator|faculty|teacher)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function makeInitials(name: string): string {
  const words = (name || '')
    .replace(/\b(sir|mam|ma'am|madam|dr\.?|mr\.?|ms\.?)\b/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'NP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function mapRowToClass(row: Record<string, any>, includeSensitive: boolean): ClassSession {
  const dateISO = String(row.date_iso || row.class_date || '').slice(0, 10);
  const mapped: ClassSession = {
    id: String(row.id),
    day: (row.day_name || getISTDayName(dateISO)) as ClassSession['day'],
    dateStr: dateISO ? formatShortDateDDMMYY(dateISO) : '',
    dateISO,
    startTime: String(row.start_time || ''),
    endTime: String(row.end_time || ''),
    slotName: String(row.slot_name || ''),
    subject: (row.subject || 'General') as ClassSession['subject'],
    facultyId: String(row.faculty_id || ''),
    facultyName: String(row.faculty_name || ''),
    batchName: String(row.batch_name || ''),
    roomNo: String(row.room_no || ''),
    classType: (row.class_type || 'class') as ClassSession['classType'],
    sessionType: row.session_type ? String(row.session_type) : undefined,
    isCancelled: Boolean(row.is_cancelled),
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : undefined,
    isHoliday: Boolean(row.is_holiday),
    holidayTitle: row.holiday_title ? String(row.holiday_title) : undefined,
    notesStatus: (row.notes_status || 'pending') as ClassSession['notesStatus'],
    notesUrl: row.notes_url ? String(row.notes_url) : undefined,
    taskComplete: Boolean(row.task_complete),
    directLink: row.direct_link ? String(row.direct_link) : undefined,
    zoomMeetingId: row.zoom_meeting_id ? String(row.zoom_meeting_id) : undefined,
  };
  if (includeSensitive && row.zoom_password) {
    mapped.zoomPassword = String(row.zoom_password);
  }
  return mapped;
}

function mapRowToFaculty(row: Record<string, any>): Faculty {
  return {
    id: String(row.id),
    name: String(row.name),
    subject: (row.subject || 'General') as Faculty['subject'],
    initials: String(row.initials || makeInitials(String(row.name || ''))),
    color: String(row.color || '#0284c7'),
    borderColor: String(row.border_color || '#38bdf8'),
    badgeBg: String(row.badge_bg || 'bg-sky-500/15 text-sky-400 border border-sky-500/30'),
    classesThisWeek: 0,
    phone: row.phone ? String(row.phone) : undefined,
    email: row.email ? String(row.email) : undefined,
  };
}

function mapRowToBatch(row: Record<string, any>): BatchFolder {
  let resourceTypes: string[] = [];
  if (Array.isArray(row.resource_types)) {
    resourceTypes = row.resource_types.map(String);
  } else if (typeof row.resource_types === 'string') {
    try {
      const parsed = JSON.parse(row.resource_types);
      if (Array.isArray(parsed)) resourceTypes = parsed.map(String);
    } catch {
      resourceTypes = [];
    }
  }
  return {
    id: String(row.id),
    batchName: String(row.batch_name),
    category: String(row.category || 'BATCH'),
    description: String(row.description || ''),
    driveUrl: String(row.drive_url || ''),
    iconType: (row.icon_type || 'srg') as BatchFolder['iconType'],
    iconColor: String(row.icon_color || '#38bdf8'),
    chipColor: String(row.chip_color || 'bg-sky-500/15 text-sky-400 border border-sky-500/30'),
    lastUpdated: row.updated_at ? new Date(row.updated_at).toISOString().slice(0, 10) : '',
    resourceTypes,
  };
}

const DAYS_MONDAY_FIRST: RollingBackupSlot['dayName'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function stripSensitiveFromSnapshot(classes: ClassSession[]): ClassSession[] {
  return classes.map(c => {
    const { zoomPassword: _secret, ...safe } = c;
    return safe;
  });
}

function formatByteSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function mapRowToRollingBackup(row: Record<string, any>): RollingBackupSlot {
  let snapshot: ClassSession[] = [];
  if (Array.isArray(row.classes_snapshot)) {
    snapshot = row.classes_snapshot;
  } else if (typeof row.classes_snapshot === 'string') {
    try {
      const parsed = JSON.parse(row.classes_snapshot);
      if (Array.isArray(parsed)) snapshot = parsed;
    } catch {
      snapshot = [];
    }
  }
  return {
    id: String(row.id),
    dayName: row.day_name as RollingBackupSlot['dayName'],
    dateISO: String(row.date_iso || '').slice(0, 10),
    timestamp: String(row.timestamp_ist || ''),
    size: String(row.size_label || '0 B'),
    recordCount: Number(row.record_count ?? snapshot.length),
    status: (row.status || 'Success') as RollingBackupSlot['status'],
    type: (row.backup_type || 'Morning Auto-Backup') as RollingBackupSlot['type'],
    classesSnapshot: stripSensitiveFromSnapshot(snapshot),
  };
}

function mapRowToPreRestoreBackup(row: Record<string, any>): PreRestoreBackupSlot {
  let snapshot: ClassSession[] = [];
  if (Array.isArray(row.classes_snapshot)) {
    snapshot = row.classes_snapshot;
  } else if (typeof row.classes_snapshot === 'string') {
    try {
      const parsed = JSON.parse(row.classes_snapshot);
      if (Array.isArray(parsed)) snapshot = parsed;
    } catch {
      snapshot = [];
    }
  }
  return {
    id: String(row.id),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : '',
    timestamp: String(row.timestamp_ist || ''),
    recordCount: Number(row.record_count ?? snapshot.length),
    reason: String(row.reason || 'Pre-Restore Safety Snapshot'),
    classesSnapshot: stripSensitiveFromSnapshot(snapshot),
  };
}

export class NeonDbRepository implements DbRepository {
  private sql: SqlExecutor;
  private ddlSql: SqlExecutor;
  private schemaPromise: Promise<void> | null = null;

  constructor(
    databaseUrlOrExecutor: string | SqlExecutor,
    unpooledUrlOrExecutor?: string | SqlExecutor
  ) {
    this.sql =
      typeof databaseUrlOrExecutor === 'string'
        ? createNeonExecutor(databaseUrlOrExecutor)
        : databaseUrlOrExecutor;
    this.ddlSql =
      typeof unpooledUrlOrExecutor === 'string' && unpooledUrlOrExecutor.trim()
        ? createNeonExecutor(unpooledUrlOrExecutor.trim())
        : unpooledUrlOrExecutor && typeof unpooledUrlOrExecutor !== 'string'
          ? unpooledUrlOrExecutor
          : this.sql;
  }

  async ensureSchema(): Promise<void> {
    if (!this.schemaPromise) {
      this.schemaPromise = this.runSchemaDDL().catch(err => {
        this.schemaPromise = null;
        throw err;
      });
    }
    return this.schemaPromise;
  }

  private async runSchemaDDL(): Promise<void> {
    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS faculty (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT 'General',
        initials TEXT NOT NULL DEFAULT 'NP',
        color TEXT NOT NULL DEFAULT '#0284c7',
        border_color TEXT NOT NULL DEFAULT '#38bdf8',
        badge_bg TEXT NOT NULL DEFAULT 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
        phone TEXT,
        email TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY,
        batch_name TEXT UNIQUE NOT NULL,
        category TEXT NOT NULL DEFAULT 'BATCH',
        description TEXT NOT NULL DEFAULT '',
        drive_url TEXT NOT NULL DEFAULT '',
        meeting_url TEXT NOT NULL DEFAULT '',
        icon_type TEXT NOT NULL DEFAULT 'srg',
        icon_color TEXT NOT NULL DEFAULT '#38bdf8',
        chip_color TEXT NOT NULL DEFAULT 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
        resource_types JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS classes (
        id TEXT PRIMARY KEY,
        day_name TEXT NOT NULL,
        class_date DATE NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        slot_name TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT 'General',
        faculty_id TEXT NOT NULL,
        faculty_name TEXT NOT NULL,
        batch_name TEXT NOT NULL,
        room_no TEXT NOT NULL DEFAULT '',
        class_type TEXT NOT NULL DEFAULT 'class',
        session_type TEXT,
        is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
        cancellation_reason TEXT,
        is_holiday BOOLEAN NOT NULL DEFAULT FALSE,
        holiday_title TEXT,
        notes_status TEXT NOT NULL DEFAULT 'pending',
        notes_url TEXT,
        task_complete BOOLEAN NOT NULL DEFAULT FALSE,
        direct_link TEXT,
        zoom_meeting_id TEXT,
        zoom_password TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.ddlSql.query(`
      CREATE INDEX IF NOT EXISTS idx_classes_date_faculty_batch
      ON classes (class_date, faculty_id, batch_name)
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS login_attempts (
        ip_hash TEXT PRIMARY KEY,
        attempts INT NOT NULL DEFAULT 0,
        first_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        blocked_until TIMESTAMPTZ
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS rolling_backups (
        id TEXT PRIMARY KEY,
        day_name TEXT NOT NULL UNIQUE,
        date_iso DATE NOT NULL,
        timestamp_ist TEXT NOT NULL,
        size_label TEXT NOT NULL,
        record_count INT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Success',
        backup_type TEXT NOT NULL DEFAULT 'Morning Auto-Backup',
        classes_snapshot JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS pre_restore_backups (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        timestamp_ist TEXT NOT NULL,
        record_count INT NOT NULL,
        reason TEXT NOT NULL DEFAULT 'Pre-Restore Safety Snapshot',
        classes_snapshot JSONB NOT NULL
      )
    `);

    await this.ddlSql.query(`
      CREATE TABLE IF NOT EXISTS admin_auth (
        id TEXT PRIMARY KEY DEFAULT 'admin',
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        session_version INT NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  }

  async getAllFaculty(): Promise<Faculty[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, name, subject, initials, color, border_color, badge_bg, phone, email FROM faculty ORDER BY name ASC`
    );
    return rows.map(mapRowToFaculty);
  }

  async getAllBatches(): Promise<BatchFolder[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, batch_name, category, description, drive_url, meeting_url, icon_type, icon_color, chip_color, resource_types, updated_at FROM batches ORDER BY batch_name ASC`
    );
    return rows.map(mapRowToBatch);
  }

  async getAllClasses(includeSensitive: boolean = false): Promise<ClassSession[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(`
      SELECT id, day_name, TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso,
             start_time, end_time, slot_name, subject, faculty_id, faculty_name,
             batch_name, room_no, class_type, session_type,
             is_cancelled, cancellation_reason, is_holiday, holiday_title,
             notes_status, notes_url, task_complete,
             direct_link, zoom_meeting_id, zoom_password
      FROM classes
      ORDER BY class_date ASC, start_time ASC, batch_name ASC
    `);
    return rows.map(r => mapRowToClass(r, includeSensitive));
  }

  async getClassesForFaculty(facultyId: string): Promise<ClassSession[]> {
    await this.ensureSchema();
    const facRows = await this.sql.query(
      `SELECT id, name, initials FROM faculty WHERE id = $1 LIMIT 1`,
      [facultyId]
    );
    const fac = facRows[0];
    const targetSlug = fac ? normalizeFacultySlug(String(fac.name || '')) : '';

    // Fetch candidate classes by faculty_id or holiday rows, plus match faculty_name slug cleanly in JS
    // so historical rows uploaded with slightly different ID format still scope accurately to the faculty.
    const rows = await this.sql.query(`
      SELECT id, day_name, TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso,
             start_time, end_time, slot_name, subject, faculty_id, faculty_name,
             batch_name, room_no, class_type, session_type,
             is_cancelled, cancellation_reason, is_holiday, holiday_title,
             notes_status, notes_url, task_complete,
             direct_link, zoom_meeting_id
      FROM classes
      ORDER BY class_date ASC, start_time ASC, batch_name ASC
    `);

    const filtered = rows.filter(r => {
      if (r.is_holiday && String(r.batch_name || '').toUpperCase() === 'ALL_BATCHES') {
        return true;
      }
      if (String(r.faculty_id) === facultyId) {
        return true;
      }
      if (targetSlug) {
        const rowSlug = normalizeFacultySlug(String(r.faculty_name || ''));
        if (rowSlug && rowSlug === targetSlug) {
          return true;
        }
      }
      return false;
    });

    return filtered.map(r => mapRowToClass(r, false));
  }

  async getClassesInDateRange(startDateISO: string, endDateISO: string): Promise<ClassSession[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, day_name, TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso,
              start_time, end_time, slot_name, subject, faculty_id, faculty_name,
              batch_name, room_no, class_type, session_type,
              is_cancelled, cancellation_reason, is_holiday, holiday_title,
              notes_status, notes_url, task_complete,
              direct_link, zoom_meeting_id, zoom_password
       FROM classes
       WHERE class_date >= $1::date AND class_date <= $2::date
       ORDER BY class_date ASC, start_time ASC, batch_name ASC`,
      [startDateISO, endDateISO]
    );
    return rows.map(r => mapRowToClass(r, true));
  }

  async getAllClassDates(): Promise<string[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT DISTINCT TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso FROM classes ORDER BY date_iso ASC`
    );
    return rows.map(r => String(r.date_iso));
  }

  private async ensureFacultyAndBatchesExist(classes: ClassSession[]): Promise<void> {
    const existingFaculty = await this.getAllFaculty();
    const facById = new Map(existingFaculty.map(f => [f.id, f]));
    const facBySlug = new Map(existingFaculty.map(f => [normalizeFacultySlug(f.name), f]));

    const existingBatches = await this.getAllBatches();
    const batchUpperSet = new Set(existingBatches.map(b => b.batchName.trim().toUpperCase()));

    const newFacultyQueries: Array<{ text: string; params: any[] }> = [];
    const newBatchQueries: Array<{ text: string; params: any[] }> = [];

    for (const c of classes) {
      const facName = (c.facultyName || '').trim();
      const slug = normalizeFacultySlug(facName);
      if (
        facName &&
        !/^(all\s+educators|educator|holiday|institute)$/i.test(facName) &&
        !facById.has(c.facultyId) &&
        (!slug || !facBySlug.has(slug))
      ) {
        const facId = (c.facultyId || '').trim() || `fac-${slug || Date.now()}`;
        const palette = FACULTY_COLORS[existingFaculty.length % FACULTY_COLORS.length];
        const newFac: Faculty = {
          id: facId,
          name: facName,
          subject: c.subject || 'General',
          initials: makeInitials(facName),
          color: palette.color,
          borderColor: palette.borderColor,
          badgeBg: palette.badgeBg,
          classesThisWeek: 0,
        };
        existingFaculty.push(newFac);
        facById.set(newFac.id, newFac);
        if (slug) facBySlug.set(slug, newFac);

        newFacultyQueries.push({
          text: `INSERT INTO faculty (id, name, subject, initials, color, border_color, badge_bg)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (id) DO NOTHING`,
          params: [newFac.id, newFac.name, newFac.subject, newFac.initials, newFac.color, newFac.borderColor, newFac.badgeBg],
        });
      }

      const batchName = (c.batchName || '').trim();
      if (batchName && !/^all[-_\s]*batch/i.test(batchName) && !batchUpperSet.has(batchName.toUpperCase())) {
        batchUpperSet.add(batchName.toUpperCase());
        const batchId = `batch-${batchName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
        newBatchQueries.push({
          text: `INSERT INTO batches (id, batch_name, category, description, drive_url, icon_type, icon_color, chip_color, resource_types)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
                 ON CONFLICT (batch_name) DO NOTHING`,
          params: [
            batchId,
            batchName,
            batchName.toUpperCase().includes('WORKSHOP') ? 'WORKSHOP' : 'BATCH',
            `Course materials and lecture notes for ${batchName}`,
            '',
            'srg',
            '#38bdf8',
            'bg-sky-500/15 text-sky-400 border border-sky-500/30',
            JSON.stringify(['Lecture Notes', 'DPPs']),
          ],
        });
      }
    }

    if (newFacultyQueries.length > 0) {
      await this.sql.transaction(newFacultyQueries);
    }
    if (newBatchQueries.length > 0) {
      await this.sql.transaction(newBatchQueries);
    }
  }

  async upsertClasses(classes: ClassSession[]): Promise<number> {
    await this.ensureSchema();
    if (!classes.length) return 0;

    await this.ensureFacultyAndBatchesExist(classes);

    // Replace existing slot entries matching (UPPER(batch_name), class_date, UPPER(start_time))
    // before inserting/upserting by ID so re-uploading an updated timetable never creates duplicates
    // while combined classes (same faculty, different batches) stay completely intact!
    const queries: Array<{ text: string; params: any[] }> = [];

    for (const c of classes) {
      const dateISO = (c.dateISO || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
        throw new Error(`Invalid dateISO for class ${c.batchName}: "${dateISO}"`);
      }
      const dayName = c.day || getISTDayName(dateISO);
      const clsId = (c.id || '').trim() || `cls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      queries.push({
        text: `DELETE FROM classes
               WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))
                 AND class_date = $2::date
                 AND UPPER(TRIM(start_time)) = UPPER(TRIM($3))
                 AND id <> $4`,
        params: [c.batchName, dateISO, c.startTime, clsId],
      });

      queries.push({
        text: `INSERT INTO classes (
                 id, day_name, class_date, start_time, end_time, slot_name,
                 subject, faculty_id, faculty_name, batch_name, room_no,
                 class_type, session_type, is_cancelled, cancellation_reason,
                 is_holiday, holiday_title, notes_status, notes_url, task_complete,
                 direct_link, zoom_meeting_id, zoom_password, updated_at
               ) VALUES (
                 $1, $2, $3::date, $4, $5, $6,
                 $7, $8, $9, $10, $11,
                 $12, $13, $14, $15,
                 $16, $17, $18, $19, $20,
                 $21, $22, $23, NOW()
               )
               ON CONFLICT (id) DO UPDATE SET
                 day_name = EXCLUDED.day_name,
                 class_date = EXCLUDED.class_date,
                 start_time = EXCLUDED.start_time,
                 end_time = EXCLUDED.end_time,
                 slot_name = EXCLUDED.slot_name,
                 subject = EXCLUDED.subject,
                 faculty_id = EXCLUDED.faculty_id,
                 faculty_name = EXCLUDED.faculty_name,
                 batch_name = EXCLUDED.batch_name,
                 room_no = EXCLUDED.room_no,
                 class_type = EXCLUDED.class_type,
                 session_type = EXCLUDED.session_type,
                 is_cancelled = EXCLUDED.is_cancelled,
                 cancellation_reason = EXCLUDED.cancellation_reason,
                 is_holiday = EXCLUDED.is_holiday,
                 holiday_title = EXCLUDED.holiday_title,
                 notes_status = EXCLUDED.notes_status,
                 notes_url = EXCLUDED.notes_url,
                 task_complete = EXCLUDED.task_complete,
                 direct_link = EXCLUDED.direct_link,
                 zoom_meeting_id = EXCLUDED.zoom_meeting_id,
                 zoom_password = EXCLUDED.zoom_password,
                 updated_at = NOW()`,
        params: [
          clsId,
          dayName,
          dateISO,
          c.startTime || '05:00 PM',
          c.endTime || '05:55 PM',
          c.slotName || '',
          c.subject || 'General',
          c.facultyId || '',
          c.facultyName || '',
          c.batchName || '',
          c.roomNo || '',
          c.classType || 'class',
          c.sessionType || null,
          Boolean(c.isCancelled),
          c.cancellationReason || null,
          Boolean(c.isHoliday),
          c.holidayTitle || null,
          c.notesStatus || 'pending',
          c.notesUrl || null,
          Boolean(c.taskComplete),
          c.directLink || null,
          c.zoomMeetingId || null,
          c.zoomPassword || null,
        ],
      });
    }

    // Execute in chunked transactions so even large workbooks stay well inside serverless limits
    const CHUNK_SIZE = 100;
    for (let i = 0; i < queries.length; i += CHUNK_SIZE) {
      const slice = queries.slice(i, i + CHUNK_SIZE);
      await this.sql.transaction(slice);
    }

    return classes.length;
  }

  async insertClass(cls: ClassSession): Promise<ClassSession> {
    await this.upsertClasses([cls]);
    const rows = await this.sql.query(
      `SELECT id, day_name, TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso,
              start_time, end_time, slot_name, subject, faculty_id, faculty_name,
              batch_name, room_no, class_type, session_type,
              is_cancelled, cancellation_reason, is_holiday, holiday_title,
              notes_status, notes_url, task_complete,
              direct_link, zoom_meeting_id, zoom_password
       FROM classes WHERE id = $1 LIMIT 1`,
      [cls.id]
    );
    return rows[0] ? mapRowToClass(rows[0], true) : cls;
  }

  async updateClassById(id: string, patch: ClassPatchInput): Promise<ClassSession | null> {
    await this.ensureSchema();
    const existingRows = await this.sql.query(
      `SELECT id, day_name, TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso,
              start_time, end_time, slot_name, subject, faculty_id, faculty_name,
              batch_name, room_no, class_type, session_type,
              is_cancelled, cancellation_reason, is_holiday, holiday_title,
              notes_status, notes_url, task_complete,
              direct_link, zoom_meeting_id, zoom_password
       FROM classes WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!existingRows[0]) return null;

    const current = mapRowToClass(existingRows[0], true);
    const nextDateISO = patch.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(patch.dateISO.trim())
      ? patch.dateISO.trim()
      : current.dateISO;

    const next: ClassSession = {
      ...current,
      ...patch,
      dateISO: nextDateISO,
      day: patch.day || (patch.dateISO ? getISTDayName(nextDateISO) : current.day),
      dateStr: formatShortDateDDMMYY(nextDateISO),
    };

    await this.sql.query(
      `UPDATE classes SET
         day_name = $2,
         class_date = $3::date,
         start_time = $4,
         end_time = $5,
         slot_name = $6,
         subject = $7,
         faculty_id = $8,
         faculty_name = $9,
         batch_name = $10,
         room_no = $11,
         class_type = $12,
         session_type = $13,
         is_cancelled = $14,
         cancellation_reason = $15,
         is_holiday = $16,
         holiday_title = $17,
         notes_status = $18,
         notes_url = $19,
         task_complete = $20,
         direct_link = $21,
         zoom_meeting_id = $22,
         zoom_password = $23,
         updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        next.day,
        next.dateISO,
        next.startTime,
        next.endTime,
        next.slotName,
        next.subject,
        next.facultyId,
        next.facultyName,
        next.batchName,
        next.roomNo,
        next.classType,
        next.sessionType || null,
        Boolean(next.isCancelled),
        next.cancellationReason || null,
        Boolean(next.isHoliday),
        next.holidayTitle || null,
        next.notesStatus || 'pending',
        next.notesUrl || null,
        Boolean(next.taskComplete),
        next.directLink || null,
        next.zoomMeetingId || null,
        next.zoomPassword || null,
      ]
    );

    return next;
  }

  async deleteClassById(id: string): Promise<boolean> {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE id = $1 RETURNING id`,
      [id]
    );
    return deleted.length > 0;
  }

  async deleteClassesInRange(startDateISO: string, endDateISO: string): Promise<number> {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE class_date >= $1::date AND class_date <= $2::date RETURNING id`,
      [startDateISO, endDateISO]
    );
    return deleted.length;
  }

  async clearCancelledFlags(): Promise<number> {
    await this.ensureSchema();
    const updated = await this.sql.query(
      `UPDATE classes SET is_cancelled = FALSE, cancellation_reason = NULL, updated_at = NOW()
       WHERE is_cancelled = TRUE RETURNING id`
    );
    return updated.length;
  }

  async purgeCancelledClasses(): Promise<number> {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE is_cancelled = TRUE AND COALESCE(is_holiday, FALSE) = FALSE RETURNING id`
    );
    return deleted.length;
  }

  async declareHoliday(
    dateISO: string,
    batchTarget: string,
    holidayTitle: string,
    endDateISO?: string
  ): Promise<void> {
    await this.ensureSchema();
    const startISO = dateISO.trim();
    const rawEnd = (endDateISO || '').trim();
    const effectiveEnd = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd >= startISO ? rawEnd : startISO;

    const startDt = new Date(`${startISO}T00:00:00.000Z`);
    const endDt = new Date(`${effectiveEnd}T00:00:00.000Z`);
    const dates: string[] = [];
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const cur = new Date(startDt.getTime());
      while (cur <= endDt && dates.length < 90) {
        dates.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
    if (dates.length === 0) dates.push(startISO);

    const lastISO = dates[dates.length - 1];
    const target = (batchTarget || 'ALL').trim();
    const isAllBatches =
      !target || target.toUpperCase() === 'ALL' || target.toUpperCase() === 'ALL_BATCHES';
    const title = (holidayTitle || 'Academic Holiday').trim();
    const reason = `HOLIDAY: ${title}`;

    if (isAllBatches) {
      const updated = await this.sql.query(
        `UPDATE classes
         SET is_holiday = TRUE,
             is_cancelled = TRUE,
             holiday_title = $3,
             cancellation_reason = $4,
             updated_at = NOW()
         WHERE class_date >= $1::date AND class_date <= $2::date
         RETURNING TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso`,
        [dates[0], lastISO, title, reason]
      );
      const coveredDates = new Set(updated.map(r => String(r.date_iso)));
      const placeholders: ClassSession[] = dates
        .filter(d => !coveredDates.has(d))
        .map(d => ({
          id: `cls-hol-${d}-all`,
          day: getISTDayName(d),
          dateISO: d,
          dateStr: formatShortDateDDMMYY(d),
          startTime: '09:00 AM',
          endTime: '06:00 PM',
          slotName: title.toUpperCase(),
          subject: 'General',
          facultyId: 'all',
          facultyName: 'All Educators',
          batchName: 'ALL_BATCHES',
          roomNo: 'Institute Wide',
          classType: 'class',
          isCancelled: true,
          cancellationReason: reason,
          isHoliday: true,
          holidayTitle: title,
          notesStatus: 'completed',
        }));
      if (placeholders.length > 0) {
        await this.upsertClasses(placeholders);
      }
      return;
    }

    const updated = await this.sql.query(
      `UPDATE classes
       SET is_holiday = TRUE,
           is_cancelled = TRUE,
           holiday_title = $4,
           cancellation_reason = $5,
           updated_at = NOW()
       WHERE class_date >= $1::date
         AND class_date <= $2::date
         AND UPPER(TRIM(batch_name)) = UPPER(TRIM($3))
       RETURNING TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso`,
      [dates[0], lastISO, target, title, reason]
    );
    const coveredDates = new Set(updated.map(r => String(r.date_iso)));
    const batchSlug = target.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'batch';
    const placeholders: ClassSession[] = dates
      .filter(d => !coveredDates.has(d))
      .map(d => ({
        id: `cls-hol-${d}-${batchSlug}`,
        day: getISTDayName(d),
        dateISO: d,
        dateStr: formatShortDateDDMMYY(d),
        startTime: '09:00 AM',
        endTime: '06:00 PM',
        slotName: title.toUpperCase(),
        subject: 'General',
        facultyId: 'all',
        facultyName: 'All Educators',
        batchName: target,
        roomNo: 'Holiday',
        classType: 'class',
        isCancelled: true,
        cancellationReason: reason,
        isHoliday: true,
        holidayTitle: title,
        notesStatus: 'completed',
      }));
    if (placeholders.length > 0) {
      await this.upsertClasses(placeholders);
    }
  }

  async upsertFaculty(fac: Faculty): Promise<Faculty> {
    await this.ensureSchema();
    await this.sql.query(
      `INSERT INTO faculty (id, name, subject, initials, color, border_color, badge_bg, phone, email)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         subject = EXCLUDED.subject,
         initials = EXCLUDED.initials,
         color = EXCLUDED.color,
         border_color = EXCLUDED.border_color,
         badge_bg = EXCLUDED.badge_bg,
         phone = EXCLUDED.phone,
         email = EXCLUDED.email`,
      [
        fac.id,
        fac.name,
        fac.subject || 'General',
        fac.initials || makeInitials(fac.name),
        fac.color || '#0284c7',
        fac.borderColor || '#38bdf8',
        fac.badgeBg || 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
        fac.phone || null,
        fac.email || null,
      ]
    );
    return fac;
  }

  async updateFacultyById(id: string, patch: Partial<Faculty>): Promise<Faculty | null> {
    await this.ensureSchema();
    const existingRows = await this.sql.query(
      `SELECT id, name, subject, initials, color, border_color, badge_bg, phone, email FROM faculty WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!existingRows[0]) return null;
    const current = mapRowToFaculty(existingRows[0]);
    const next: Faculty = {
      ...current,
      ...patch,
      id,
    };
    await this.upsertFaculty(next);
    if (patch.name && patch.name !== current.name) {
      await this.sql.query(
        `UPDATE classes SET faculty_name = $2, updated_at = NOW() WHERE faculty_id = $1`,
        [id, next.name]
      );
    }
    return next;
  }

  async deleteFacultyById(id: string): Promise<boolean> {
    await this.ensureSchema();
    const deleted = await this.sql.query(`DELETE FROM faculty WHERE id = $1 RETURNING id`, [id]);
    return deleted.length > 0;
  }

  async upsertBatch(batch: BatchFolder): Promise<BatchFolder> {
    await this.ensureSchema();
    await this.sql.query(
      `INSERT INTO batches (id, batch_name, category, description, drive_url, icon_type, icon_color, chip_color, resource_types, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         batch_name = EXCLUDED.batch_name,
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         drive_url = EXCLUDED.drive_url,
         icon_type = EXCLUDED.icon_type,
         icon_color = EXCLUDED.icon_color,
         chip_color = EXCLUDED.chip_color,
         resource_types = EXCLUDED.resource_types,
         updated_at = NOW()`,
      [
        batch.id,
        batch.batchName,
        batch.category || 'BATCH',
        batch.description || '',
        batch.driveUrl || '',
        batch.iconType || 'srg',
        batch.iconColor || '#38bdf8',
        batch.chipColor || 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
        JSON.stringify(Array.isArray(batch.resourceTypes) ? batch.resourceTypes : []),
      ]
    );
    return batch;
  }

  async renameBatch(oldName: string, newName: string): Promise<void> {
    await this.ensureSchema();
    const oldClean = oldName.trim();
    const newClean = newName.trim();
    if (!oldClean || !newClean || oldClean === newClean) return;
    await this.sql.transaction([
      {
        text: `UPDATE classes SET batch_name = $2, updated_at = NOW() WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))`,
        params: [oldClean, newClean],
      },
      {
        text: `UPDATE batches SET batch_name = $2, updated_at = NOW() WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))`,
        params: [oldClean, newClean],
      },
    ]);
  }

  async deleteBatchById(id: string): Promise<boolean> {
    await this.ensureSchema();
    const deleted = await this.sql.query(`DELETE FROM batches WHERE id = $1 RETURNING id`, [id]);
    return deleted.length > 0;
  }

  async getSettings(): Promise<PortalSettings> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT value FROM app_settings WHERE key = 'portal_settings' LIMIT 1`
    );
    if (!rows[0] || !rows[0].value) {
      return { ...DEFAULT_PORTAL_SETTINGS };
    }
    const raw = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    // Strip any accidental adminPassword property before returning
    const { adminPassword: _ignored, ...rest } = raw || {};
    return { ...DEFAULT_PORTAL_SETTINGS, ...rest };
  }

  async saveSettings(settings: PortalSettings): Promise<PortalSettings> {
    await this.ensureSchema();
    const { adminPassword: _ignored, ...safe } = settings as PortalSettings & { adminPassword?: unknown };
    const merged: PortalSettings = { ...DEFAULT_PORTAL_SETTINGS, ...safe };
    await this.sql.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('portal_settings', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(merged)]
    );
    return merged;
  }

  async getAdminAuthState(): Promise<{ passwordHash: string; passwordSalt: string; sessionVersion: number } | null> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT password_hash, password_salt, session_version FROM admin_auth WHERE id = 'admin' LIMIT 1`
    );
    if (!rows[0]) return null;
    return {
      passwordHash: String(rows[0].password_hash),
      passwordSalt: String(rows[0].password_salt),
      sessionVersion: Number(rows[0].session_version || 1),
    };
  }

  async getEffectiveSessionVersion(): Promise<number> {
    const state = await this.getAdminAuthState();
    return state ? state.sessionVersion : 1;
  }

  async updateAdminPasswordHash(hash: string, salt: string): Promise<number> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `INSERT INTO admin_auth (id, password_hash, password_salt, session_version, updated_at)
       VALUES ('admin', $1, $2, 2, NOW())
       ON CONFLICT (id) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         password_salt = EXCLUDED.password_salt,
         session_version = admin_auth.session_version + 1,
         updated_at = NOW()
       RETURNING session_version`,
      [hash, salt]
    );
    return Number(rows[0]?.session_version || 2);
  }

  async getRollingBackups(): Promise<RollingBackupSlot[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, day_name, TO_CHAR(date_iso, 'YYYY-MM-DD') AS date_iso,
              timestamp_ist, size_label, record_count, status, backup_type, classes_snapshot
       FROM rolling_backups`
    );
    const mapped = rows.map(mapRowToRollingBackup);
    return mapped.sort(
      (a, b) => DAYS_MONDAY_FIRST.indexOf(a.dayName) - DAYS_MONDAY_FIRST.indexOf(b.dayName)
    );
  }

  async getPreRestoreBackups(): Promise<PreRestoreBackupSlot[]> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, created_at, timestamp_ist, record_count, reason, classes_snapshot
       FROM pre_restore_backups
       ORDER BY created_at DESC
       LIMIT 3`
    );
    return rows.map(mapRowToPreRestoreBackup);
  }

  async triggerRollingBackup(
    type: RollingBackupSlot['type'],
    now: Date = new Date()
  ): Promise<RollingBackupSlot> {
    await this.ensureSchema();
    const dateISO = getISTTodayISO(now);
    const dayName = getISTDayName(dateISO, now);
    const timestamp = formatISTTimeOnly(now);
    const classes = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const jsonPayload = JSON.stringify(classes);
    const sizeLabel = formatByteSize(Buffer.byteLength(jsonPayload, 'utf-8'));
    const slotId = `roll-${dayName.toLowerCase()}`;

    const rows = await this.sql.query(
      `INSERT INTO rolling_backups (
         id, day_name, date_iso, timestamp_ist, size_label, record_count, status, backup_type, classes_snapshot, updated_at
       ) VALUES (
         $1, $2, $3::date, $4, $5, $6, 'Success', $7, $8::jsonb, NOW()
       )
       ON CONFLICT (day_name) DO UPDATE SET
         date_iso = EXCLUDED.date_iso,
         timestamp_ist = EXCLUDED.timestamp_ist,
         size_label = EXCLUDED.size_label,
         record_count = EXCLUDED.record_count,
         status = 'Success',
         backup_type = EXCLUDED.backup_type,
         classes_snapshot = EXCLUDED.classes_snapshot,
         updated_at = NOW()
       RETURNING id, day_name, TO_CHAR(date_iso, 'YYYY-MM-DD') AS date_iso,
                 timestamp_ist, size_label, record_count, status, backup_type, classes_snapshot`,
      [slotId, dayName, dateISO, timestamp, sizeLabel, classes.length, type, jsonPayload]
    );
    return mapRowToRollingBackup(rows[0]);
  }

  async runMorningCatchupBackupIfNeeded(now: Date = new Date()): Promise<RollingBackupSlot | null> {
    await this.ensureSchema();
    if (getISTHour(now) < 6) {
      return null;
    }
    const settings = await this.getSettings();
    if (!settings.autoRollingBackup) {
      return null;
    }

    const dateISO = getISTTodayISO(now);
    const dayName = getISTDayName(dateISO, now);
    const timestamp = formatISTTimeOnly(now);
    const classes = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const jsonPayload = JSON.stringify(classes);
    const sizeLabel = formatByteSize(Buffer.byteLength(jsonPayload, 'utf-8'));
    const slotId = `roll-${dayName.toLowerCase()}`;

    // Atomic idempotent upsert: updates only if today's IST date has not yet been backed up
    const rows = await this.sql.query(
      `INSERT INTO rolling_backups (
         id, day_name, date_iso, timestamp_ist, size_label, record_count, status, backup_type, classes_snapshot, updated_at
       ) VALUES (
         $1, $2, $3::date, $4, $5, $6, 'Success', 'Morning Auto-Backup', $7::jsonb, NOW()
       )
       ON CONFLICT (day_name) DO UPDATE SET
         date_iso = EXCLUDED.date_iso,
         timestamp_ist = EXCLUDED.timestamp_ist,
         size_label = EXCLUDED.size_label,
         record_count = EXCLUDED.record_count,
         status = 'Success',
         backup_type = 'Morning Auto-Backup',
         classes_snapshot = EXCLUDED.classes_snapshot,
         updated_at = NOW()
       WHERE rolling_backups.date_iso < EXCLUDED.date_iso
       RETURNING id, day_name, TO_CHAR(date_iso, 'YYYY-MM-DD') AS date_iso,
                 timestamp_ist, size_label, record_count, status, backup_type, classes_snapshot`,
      [slotId, dayName, dateISO, timestamp, sizeLabel, classes.length, jsonPayload]
    );
    return rows[0] ? mapRowToRollingBackup(rows[0]) : null;
  }

  async restoreFromSnapshot(
    classes: ClassSession[],
    reason: string = 'Pre-Restore Safety Snapshot',
    now: Date = new Date()
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot }> {
    await this.ensureSchema();
    if (!Array.isArray(classes) || classes.length === 0) {
      throw new Error('Cannot restore an empty backup snapshot.');
    }

    // Deduplicate incoming IDs while preserving full schedule rows cleanly
    const seenIds = new Set<string>();
    const prepared: ClassSession[] = classes.map((c, idx) => {
      const dateISO = String(c.dateISO || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
        throw new Error(`Invalid dateISO in backup record #${idx + 1}: "${dateISO}"`);
      }
      let clsId = (c.id || '').trim() || `cls-restored-${Date.now()}-${idx}`;
      if (seenIds.has(clsId)) {
        clsId = `${clsId}-${idx}`;
      }
      seenIds.add(clsId);
      const { zoomPassword: _omit, ...rest } = c;
      return {
        ...rest,
        id: clsId,
        dateISO,
        day: c.day || getISTDayName(dateISO),
        dateStr: c.dateStr || formatShortDateDDMMYY(dateISO),
      };
    });

    await this.ensureFacultyAndBatchesExist(prepared);

    const existingClasses = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const preId = `pre-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
    const preTimestamp = `${getISTTodayISO(now)} · ${formatISTTimeOnly(now)}`;
    const preSnapshotJson = JSON.stringify(existingClasses);

    const txQueries: SqlQuerySpec[] = [
      {
        text: `INSERT INTO pre_restore_backups (id, created_at, timestamp_ist, record_count, reason, classes_snapshot)
               VALUES ($1, $2::timestamptz, $3, $4, $5, $6::jsonb)`,
        params: [
          preId,
          now.toISOString(),
          preTimestamp,
          existingClasses.length,
          reason,
          preSnapshotJson,
        ],
      },
      {
        text: `DELETE FROM pre_restore_backups
               WHERE id NOT IN (
                 SELECT id FROM pre_restore_backups ORDER BY created_at DESC LIMIT 3
               )`,
        params: [],
      },
      {
        text: `DELETE FROM classes`,
        params: [],
      },
    ];

    for (const c of prepared) {
      txQueries.push({
        text: `INSERT INTO classes (
                 id, day_name, class_date, start_time, end_time, slot_name,
                 subject, faculty_id, faculty_name, batch_name, room_no,
                 class_type, session_type, is_cancelled, cancellation_reason,
                 is_holiday, holiday_title, notes_status, notes_url, task_complete,
                 direct_link, zoom_meeting_id, updated_at
               ) VALUES (
                 $1, $2, $3::date, $4, $5, $6,
                 $7, $8, $9, $10, $11,
                 $12, $13, $14, $15,
                 $16, $17, $18, $19, $20,
                 $21, $22, NOW()
               )`,
        params: [
          c.id,
          c.day,
          c.dateISO,
          c.startTime || '05:00 PM',
          c.endTime || '05:55 PM',
          c.slotName || '',
          c.subject || 'General',
          c.facultyId || '',
          c.facultyName || '',
          c.batchName || '',
          c.roomNo || '',
          c.classType || 'class',
          c.sessionType || null,
          Boolean(c.isCancelled),
          c.cancellationReason || null,
          Boolean(c.isHoliday),
          c.holidayTitle || null,
          c.notesStatus || 'pending',
          c.notesUrl || null,
          Boolean(c.taskComplete),
          c.directLink || null,
          c.zoomMeetingId || null,
        ],
      });
    }

    await this.sql.transaction(txQueries);

    return {
      restoredCount: prepared.length,
      preRestoreBackup: {
        id: preId,
        createdAt: now.toISOString(),
        timestamp: preTimestamp,
        recordCount: existingClasses.length,
        reason,
        classesSnapshot: existingClasses,
      },
    };
  }

  async restoreFromPreRestoreBackup(
    id: string,
    now: Date = new Date()
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot } | null> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, created_at, timestamp_ist, record_count, reason, classes_snapshot
       FROM pre_restore_backups WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!rows[0]) return null;
    const slot = mapRowToPreRestoreBackup(rows[0]);
    if (slot.classesSnapshot.length === 0) {
      throw new Error('Selected safety backup contains 0 records.');
    }
    return this.restoreFromSnapshot(
      slot.classesSnapshot,
      `Rollback from Pre-Restore Slot (${slot.timestamp})`,
      now
    );
  }

  async checkLoginRateLimit(ipHash: string, nowMs: number = Date.now()): Promise<{ allowed: boolean; retryAfterSec: number }> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT attempts, first_attempt_at, blocked_until FROM login_attempts WHERE ip_hash = $1 LIMIT 1`,
      [ipHash]
    );
    const row = rows[0];
    if (!row) return { allowed: true, retryAfterSec: 0 };

    if (row.blocked_until) {
      const blockedMs = new Date(row.blocked_until).getTime();
      if (nowMs < blockedMs) {
        return { allowed: false, retryAfterSec: Math.ceil((blockedMs - nowMs) / 1000) };
      }
    }

    const firstMs = new Date(row.first_attempt_at).getTime();
    if (nowMs - firstMs > RATE_LIMIT_WINDOW_MS) {
      await this.sql.query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
      return { allowed: true, retryAfterSec: 0 };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  async recordFailedLogin(ipHash: string, nowMs: number = Date.now()): Promise<{ blocked: boolean; retryAfterSec: number }> {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT attempts, first_attempt_at FROM login_attempts WHERE ip_hash = $1 LIMIT 1`,
      [ipHash]
    );
    const row = rows[0];
    const nowIso = new Date(nowMs).toISOString();

    if (!row || nowMs - new Date(row.first_attempt_at).getTime() > RATE_LIMIT_WINDOW_MS) {
      await this.sql.query(
        `INSERT INTO login_attempts (ip_hash, attempts, first_attempt_at, blocked_until)
         VALUES ($1, 1, $2::timestamptz, NULL)
         ON CONFLICT (ip_hash) DO UPDATE SET attempts = 1, first_attempt_at = $2::timestamptz, blocked_until = NULL`,
        [ipHash, nowIso]
      );
      return { blocked: false, retryAfterSec: 0 };
    }

    const nextAttempts = Number(row.attempts) + 1;
    const blocked = nextAttempts >= RATE_LIMIT_MAX_ATTEMPTS;
    const blockedUntilIso = blocked ? new Date(nowMs + RATE_LIMIT_WINDOW_MS).toISOString() : null;

    await this.sql.query(
      `UPDATE login_attempts SET attempts = $2, blocked_until = $3::timestamptz WHERE ip_hash = $1`,
      [ipHash, nextAttempts, blockedUntilIso]
    );
    return {
      blocked,
      retryAfterSec: blocked ? Math.ceil(RATE_LIMIT_WINDOW_MS / 1000) : 0,
    };
  }

  async clearLoginAttempts(ipHash: string): Promise<void> {
    await this.ensureSchema();
    await this.sql.query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
  }
}

let cachedRepo: { url: string; unpooledUrl: string; repo: NeonDbRepository } | null = null;

export function getDbRepository(env: Record<string, string | undefined> = process.env): NeonDbRepository | null {
  let url = (env.DATABASE_URL || '').trim();
  let unpooledUrl = (env.DATABASE_URL_UNPOOLED || '').trim();

  // Cleanup: Do not attempt connection to old deleted database instances or placeholders
  if (url.includes('biv1bb27') || url.includes('placeholder')) {
    url = '';
    unpooledUrl = '';
  }

  if (!url) return null;
  if (!cachedRepo || cachedRepo.url !== url || cachedRepo.unpooledUrl !== unpooledUrl) {
    cachedRepo = { url, unpooledUrl, repo: new NeonDbRepository(url, unpooledUrl || undefined) };
  }
  return cachedRepo.repo;
}
