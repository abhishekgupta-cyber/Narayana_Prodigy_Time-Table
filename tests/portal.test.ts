import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShortDayMonth,
  formatISTTimeOnly,
  getAvailableOwningMonths,
  getCurrentISTWeekAndMonth,
  getISTDayName,
  getISTHour,
  getISTTodayISO,
  getMondayOfWeek,
  getOwningMonthForWeek,
  getWeeksForMonth,
} from '../server/istCalendar.ts';
import {
  buildSessionCookieHeader,
  clearMemoryLoginAttempts,
  signSessionToken,
  verifyAdminPassword,
  verifySessionToken,
} from '../server/auth.ts';
import { createApiHandlers, ApiRequest, ApiResponse } from '../server/apiHandlers.ts';
import { createConsolidatedApiHandler } from '../server/vercelIndex.ts';
import {
  ClassPatchInput,
  DbRepository,
  DEFAULT_PORTAL_SETTINGS,
  NeonDbRepository,
  type SqlExecutor,
  type SqlQuerySpec,
} from '../server/db.ts';
import { PGlite } from '@electric-sql/pglite';
import type {
  BatchFolder,
  ClassSession,
  Faculty,
  PortalSettings,
  PreRestoreBackupSlot,
  RollingBackupSlot,
} from '../src/types';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeExcelDateCell,
  normalizeExcelTimeCell,
  parseCsvLines,
  parseSpreadsheetRowsToSessions,
  parseTimeRangeString,
} from '../src/utils/excelParser';
import { detectScheduleConflicts } from '../src/utils/overlapDetection';
import * as clientWeekUtils from '../src/utils/weekUtils';

class MockDbRepository implements DbRepository {
  faculty: Faculty[] = [];
  batches: BatchFolder[] = [];
  classes: ClassSession[] = [];
  settings: PortalSettings = { ...DEFAULT_PORTAL_SETTINGS };
  loginAttempts = new Map<string, { attempts: number; firstAttemptAt: number; blockedUntil: number | null }>();

  async ensureSchema(): Promise<void> {}

  async getAllFaculty(): Promise<Faculty[]> {
    return [...this.faculty].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getAllBatches(): Promise<BatchFolder[]> {
    return [...this.batches].sort((a, b) => a.batchName.localeCompare(b.batchName));
  }

  async getAllClasses(includeSensitive: boolean = false): Promise<ClassSession[]> {
    return this.classes.map(c => (includeSensitive ? { ...c } : { ...c, zoomPassword: undefined }));
  }

  async getClassesForFaculty(facultyId: string): Promise<ClassSession[]> {
    return this.classes
      .filter(c => c.facultyId === facultyId || (c.isHoliday && c.batchName === 'ALL_BATCHES'))
      .map(c => ({ ...c, zoomPassword: undefined }));
  }

  async getClassesInDateRange(startDateISO: string, endDateISO: string): Promise<ClassSession[]> {
    return this.classes
      .filter(c => c.dateISO >= startDateISO && c.dateISO <= endDateISO)
      .map(c => ({ ...c }));
  }

  async getAllClassDates(): Promise<string[]> {
    return Array.from(new Set(this.classes.map(c => c.dateISO))).sort();
  }

  async upsertClasses(incoming: ClassSession[]): Promise<number> {
    for (const c of incoming) {
      this.classes = this.classes.filter(
        existing =>
          existing.id !== c.id &&
          !(
            existing.batchName.trim().toUpperCase() === c.batchName.trim().toUpperCase() &&
            existing.dateISO === c.dateISO &&
            existing.startTime.trim().toUpperCase() === c.startTime.trim().toUpperCase()
          )
      );
      this.classes.push({ ...c });
    }
    return incoming.length;
  }

  async insertClass(cls: ClassSession): Promise<ClassSession> {
    await this.upsertClasses([cls]);
    return { ...cls };
  }

  async updateClassById(id: string, patch: ClassPatchInput): Promise<ClassSession | null> {
    const idx = this.classes.findIndex(c => c.id === id);
    if (idx === -1) return null;
    this.classes[idx] = { ...this.classes[idx], ...patch };
    return { ...this.classes[idx] };
  }

  async deleteClassById(id: string): Promise<boolean> {
    const before = this.classes.length;
    this.classes = this.classes.filter(c => c.id !== id);
    return this.classes.length < before;
  }

  async deleteClassesInRange(startDateISO: string, endDateISO: string): Promise<number> {
    const before = this.classes.length;
    this.classes = this.classes.filter(c => c.dateISO < startDateISO || c.dateISO > endDateISO);
    return before - this.classes.length;
  }

  async clearCancelledFlags(): Promise<number> {
    let count = 0;
    this.classes = this.classes.map(c => {
      if (c.isCancelled) {
        count += 1;
        return { ...c, isCancelled: false, cancellationReason: undefined };
      }
      return c;
    });
    return count;
  }

  adminAuth: { passwordHash: string; passwordSalt: string; sessionVersion: number } | null = null;
  rollingBackups: RollingBackupSlot[] = [];
  preRestoreBackups: PreRestoreBackupSlot[] = [];

  async purgeCancelledClasses(): Promise<number> {
    const before = this.classes.length;
    this.classes = this.classes.filter(c => !(c.isCancelled && !c.isHoliday));
    return before - this.classes.length;
  }

  async declareHoliday(dateISO: string, batchTarget: string, holidayTitle: string, endDateISO?: string): Promise<void> {
    const endVal = endDateISO && endDateISO >= dateISO ? endDateISO : dateISO;
    const isAll = !batchTarget || batchTarget.toUpperCase() === 'ALL' || batchTarget.toUpperCase() === 'ALL_BATCHES';
    this.classes.push({
      id: `hol-${dateISO}-${endVal}-${batchTarget}`,
      day: getISTDayName(dateISO),
      dateISO,
      dateStr: dateISO,
      startTime: '09:00 AM',
      endTime: '06:00 PM',
      slotName: holidayTitle,
      subject: 'General',
      facultyId: 'all',
      facultyName: 'All Educators',
      batchName: isAll ? 'ALL_BATCHES' : batchTarget,
      roomNo: 'Holiday',
      classType: 'class',
      isCancelled: true,
      isHoliday: true,
      holidayTitle,
      notesStatus: 'completed',
    });
  }

  async upsertFaculty(fac: Faculty): Promise<Faculty> {
    const idx = this.faculty.findIndex(f => f.id === fac.id);
    if (idx >= 0) this.faculty[idx] = { ...fac };
    else this.faculty.push({ ...fac });
    return { ...fac };
  }

  async updateFacultyById(id: string, patch: Partial<Faculty>): Promise<Faculty | null> {
    const idx = this.faculty.findIndex(f => f.id === id);
    if (idx === -1) return null;
    this.faculty[idx] = { ...this.faculty[idx], ...patch, id };
    return { ...this.faculty[idx] };
  }

  async deleteFacultyById(id: string): Promise<boolean> {
    const before = this.faculty.length;
    this.faculty = this.faculty.filter(f => f.id !== id);
    return this.faculty.length < before;
  }

  async upsertBatch(batch: BatchFolder): Promise<BatchFolder> {
    const idx = this.batches.findIndex(b => b.id === batch.id);
    if (idx >= 0) this.batches[idx] = { ...batch };
    else this.batches.push({ ...batch });
    return { ...batch };
  }

  async renameBatch(oldName: string, newName: string): Promise<void> {
    this.classes = this.classes.map(c => (c.batchName === oldName ? { ...c, batchName: newName } : c));
    this.batches = this.batches.map(b => (b.batchName === oldName ? { ...b, batchName: newName } : b));
  }

  async deleteBatchById(id: string): Promise<boolean> {
    const before = this.batches.length;
    this.batches = this.batches.filter(b => b.id !== id);
    return this.batches.length < before;
  }

  async getSettings(): Promise<PortalSettings> {
    return { ...this.settings };
  }

  async saveSettings(next: PortalSettings): Promise<PortalSettings> {
    this.settings = { ...DEFAULT_PORTAL_SETTINGS, ...next };
    return { ...this.settings };
  }

  async getAdminAuthState(): Promise<{ passwordHash: string; passwordSalt: string; sessionVersion: number } | null> {
    return this.adminAuth ? { ...this.adminAuth } : null;
  }

  async getEffectiveSessionVersion(): Promise<number> {
    return this.adminAuth ? this.adminAuth.sessionVersion : 1;
  }

  async updateAdminPasswordHash(hash: string, salt: string): Promise<number> {
    const nextVersion = this.adminAuth ? this.adminAuth.sessionVersion + 1 : 2;
    this.adminAuth = { passwordHash: hash, passwordSalt: salt, sessionVersion: nextVersion };
    return nextVersion;
  }

  async getRollingBackups(): Promise<RollingBackupSlot[]> {
    const order: RollingBackupSlot['dayName'][] = [
      'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
    ];
    return [...this.rollingBackups].sort(
      (a, b) => order.indexOf(a.dayName) - order.indexOf(b.dayName)
    );
  }

  async getPreRestoreBackups(): Promise<PreRestoreBackupSlot[]> {
    return this.preRestoreBackups.slice(0, 3);
  }

  async triggerRollingBackup(
    type: RollingBackupSlot['type'],
    now: Date = new Date()
  ): Promise<RollingBackupSlot> {
    const dateISO = getISTTodayISO(now);
    const dayName = getISTDayName(dateISO, now) as RollingBackupSlot['dayName'];
    const snapshot = this.classes.map(({ zoomPassword: _z, ...safe }) => ({ ...safe }));
    const slot: RollingBackupSlot = {
      id: `roll-${dayName.toLowerCase()}`,
      dayName,
      dateISO,
      timestamp: formatISTTimeOnly(now),
      size: `${Math.max(1, Buffer.byteLength(JSON.stringify(snapshot), 'utf8'))} B`,
      recordCount: snapshot.length,
      status: 'Success',
      type,
      classesSnapshot: snapshot,
    };
    this.rollingBackups = [
      ...this.rollingBackups.filter(b => b.dayName !== dayName),
      slot,
    ];
    return slot;
  }

  async runMorningCatchupBackupIfNeeded(now: Date = new Date()): Promise<RollingBackupSlot | null> {
    if (getISTHour(now) < 6) return null;
    if (!this.settings.autoRollingBackup) return null;
    const dateISO = getISTTodayISO(now);
    const dayName = getISTDayName(dateISO, now) as RollingBackupSlot['dayName'];
    const existing = this.rollingBackups.find(b => b.dayName === dayName);
    if (existing && existing.dateISO >= dateISO) {
      return null;
    }
    return this.triggerRollingBackup('Morning Auto-Backup', now);
  }

  async restoreFromSnapshot(
    classes: ClassSession[],
    reason: string = 'Pre-Restore Safety Snapshot',
    now: Date = new Date()
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot }> {
    if (!Array.isArray(classes) || classes.length === 0) {
      throw new Error('Cannot restore an empty backup snapshot.');
    }
    const existing = this.classes.map(({ zoomPassword: _z, ...safe }) => ({ ...safe }));
    const pre: PreRestoreBackupSlot = {
      id: `pre-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now.toISOString(),
      timestamp: `${getISTTodayISO(now)} · ${formatISTTimeOnly(now)}`,
      recordCount: existing.length,
      reason,
      classesSnapshot: existing,
    };
    this.preRestoreBackups = [pre, ...this.preRestoreBackups].slice(0, 3);
    this.classes = classes.map(({ zoomPassword: _z, ...safe }) => ({ ...safe }));
    return { restoredCount: this.classes.length, preRestoreBackup: pre };
  }

  async restoreFromPreRestoreBackup(
    id: string,
    now: Date = new Date()
  ): Promise<{ restoredCount: number; preRestoreBackup: PreRestoreBackupSlot } | null> {
    const slot = this.preRestoreBackups.find(p => p.id === id);
    if (!slot) return null;
    return this.restoreFromSnapshot(slot.classesSnapshot, `Rollback from (${slot.timestamp})`, now);
  }

  async checkLoginRateLimit(ipHash: string, nowMs: number = Date.now()) {
    const entry = this.loginAttempts.get(ipHash);
    if (!entry) return { allowed: true, retryAfterSec: 0 };
    if (entry.blockedUntil && nowMs < entry.blockedUntil) {
      return { allowed: false, retryAfterSec: Math.ceil((entry.blockedUntil - nowMs) / 1000) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  async recordFailedLogin(ipHash: string, nowMs: number = Date.now()) {
    const prev = this.loginAttempts.get(ipHash);
    const attempts = (prev?.attempts || 0) + 1;
    const blocked = attempts >= 5;
    const blockedUntil = blocked ? nowMs + 15 * 60 * 1000 : null;
    this.loginAttempts.set(ipHash, {
      attempts,
      firstAttemptAt: prev?.firstAttemptAt || nowMs,
      blockedUntil,
    });
    return { blocked, retryAfterSec: blocked ? 900 : 0 };
  }

  async clearLoginAttempts(ipHash: string): Promise<void> {
    this.loginAttempts.delete(ipHash);
  }
}

function createMockResponse() {
  const headers: Record<string, string | string[]> = {};
  let statusCode = 200;
  let rawBody = '';

  const res: ApiResponse = {
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = value;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: any) {
      rawBody = JSON.stringify(data);
    },
    end(chunk?: any) {
      if (chunk !== undefined) rawBody = String(chunk);
    },
  };

  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    jsonBody<T = any>(): T {
      return JSON.parse(rawBody || '{}') as T;
    },
  };
}

function makeTestEnv() {
  return {
    ADMIN_PASSWORD: 'TestStrongAdminPassword!2026',
    SESSION_SECRET: 'test-session-secret-key-at-least-32-chars',
  };
}

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader || '';
  return raw.split(';')[0];
}

// ---------------------------------------------------------------------------
// 1. IST Calendar, Monday-Start Weeks & Majority-Days Rule Tests
// ---------------------------------------------------------------------------
test('IST calendar resolves Asia/Kolkata date boundaries cleanly', () => {
  // 2026-11-30 18:29:59 UTC == 2026-11-30 23:59:59 IST
  const beforeMidnightIST = new Date('2026-11-30T18:29:59.000Z');
  assert.equal(getISTTodayISO(beforeMidnightIST), '2026-11-30');
  assert.equal(clientWeekUtils.getISTTodayISO(beforeMidnightIST), '2026-11-30');

  // 2026-11-30 18:30:00 UTC == 2026-12-01 00:00:00 IST
  const afterMidnightIST = new Date('2026-11-30T18:30:00.000Z');
  assert.equal(getISTTodayISO(afterMidnightIST), '2026-12-01');
  assert.equal(clientWeekUtils.getISTTodayISO(afterMidnightIST), '2026-12-01');
});

test('Monday-first weeks and 4-vs-3 majority-days month ownership rule', () => {
  // Week 2026-11-30 (Mon) .. 2026-12-06 (Sun) -> 1 day in Nov, 6 days in Dec -> owns 2026-12
  assert.equal(getMondayOfWeek('2026-12-02'), '2026-11-30');
  assert.equal(getMondayOfWeek('2026-12-06'), '2026-11-30'); // Sunday belongs to same week
  assert.equal(getOwningMonthForWeek('2026-11-30'), '2026-12');

  // Week 2026-12-28 (Mon) .. 2027-01-03 (Sun) -> 4 days Dec (28,29,30,31), 3 days Jan -> owns 2026-12
  assert.equal(getOwningMonthForWeek('2026-12-28'), '2026-12');

  // Week 2025-12-29 (Mon) .. 2026-01-04 (Sun) -> 3 days Dec (29,30,31), 4 days Jan -> owns 2026-01
  assert.equal(getOwningMonthForWeek('2025-12-29'), '2026-01');

  const decWeeks = getWeeksForMonth('2026-12', new Date('2026-12-02T09:00:00Z'));
  assert.equal(decWeeks.length, 5);
  assert.equal(decWeeks[0].label, 'Week 1 (30 Nov - 06 Dec)');
  assert.equal(decWeeks[0].isCurrent, true);
  assert.equal(decWeeks[4].label, 'Week 5 (28 Dec - 03 Jan)');

  // Verify client weekUtils matches server istCalendar identically
  const clientDecWeeks = clientWeekUtils.getWeeksForMonth('2026-12', new Date('2026-12-02T09:00:00Z'));
  assert.deepEqual(
    clientDecWeeks.map(w => ({ id: w.id, label: w.label, owningMonth: w.owningMonth, isCurrent: w.isCurrent })),
    decWeeks.map(w => ({ id: w.id, label: w.label, owningMonth: w.owningMonth, isCurrent: w.isCurrent }))
  );

  // Month options & current IST week default
  const current = getCurrentISTWeekAndMonth(new Date('2026-12-02T09:00:00Z'));
  assert.equal(current.owningMonth, '2026-12');
  assert.equal(current.week.startDate, '2026-11-30');
  assert.equal(current.week.endDate, '2026-12-06');
  assert.equal(formatShortDayMonth('2026-12-06'), '06 Dec');

  const months = getAvailableOwningMonths(['2026-12-02', '2027-01-05'], new Date('2026-12-02T09:00:00Z'));
  assert.deepEqual(
    months.map(m => m.yearMonth),
    ['2026-12', '2027-01']
  );
});

// ---------------------------------------------------------------------------
// 2. Auth, Rate-Limiting, RBAC & CSRF Tests
// ---------------------------------------------------------------------------
test('Server-only password check rejects missing config & invalid passwords', () => {
  assert.deepEqual(verifyAdminPassword('anything', {}), { ok: false, configured: false });
  const env = makeTestEnv();
  assert.deepEqual(verifyAdminPassword('NARAYANA', env), { ok: false, configured: true });
  assert.deepEqual(verifyAdminPassword(env.ADMIN_PASSWORD, env), { ok: true, configured: true });
});

test('Unauthenticated and cross-origin write attempts return 401 / 403', async () => {
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const handlers = createApiHandlers({ repo, env, now: () => new Date('2026-12-02T09:00:00Z') });

  const unauthChecks: Array<{
    fn: (req: ApiRequest, res: ApiResponse) => Promise<any>;
    method: string;
    body?: any;
    url?: string;
  }> = [
    { fn: handlers.adminBootstrap, method: 'GET' },
    { fn: handlers.adminClasses, method: 'POST', body: { classes: [] } },
    { fn: handlers.adminClasses, method: 'PATCH', body: { id: 'c1', updates: { roomNo: '101' } } },
    { fn: handlers.adminClasses, method: 'DELETE', url: '/api/admin/classes?id=c1' },
    { fn: handlers.adminBatches, method: 'POST', body: { batchName: 'B1' } },
    { fn: handlers.adminFaculty, method: 'POST', body: { name: 'Dr. A' } },
    { fn: handlers.adminSettings, method: 'GET' },
    { fn: handlers.adminSettings, method: 'PUT', body: { settings: {} } },
  ];

  for (const chk of unauthChecks) {
    const mockRes = createMockResponse();
    await chk.fn(
      {
        method: chk.method,
        url: chk.url || '/api/admin/test',
        headers: { host: 'localhost:3000' },
        body: chk.body,
      },
      mockRes.res
    );
    assert.equal(mockRes.statusCode, 401, `Expected 401 for unauthenticated ${chk.method} ${chk.url}`);
  }

  // Tampered token -> 401
  const tamperedRes = createMockResponse();
  await handlers.adminBootstrap(
    {
      method: 'GET',
      headers: { host: 'localhost:3000', cookie: 'np_admin_session=forged.signature' },
    },
    tamperedRes.res
  );
  assert.equal(tamperedRes.statusCode, 401);

  // Valid admin cookie + mismatched Origin -> 403
  const validToken = signSessionToken(env.SESSION_SECRET, new Date('2026-12-02T09:00:00Z').getTime());
  const csrfRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'https://evil-attacker.example',
        cookie: `np_admin_session=${encodeURIComponent(validToken)}`,
      },
      body: { classes: [] },
    },
    csrfRes.res
  );
  assert.equal(csrfRes.statusCode, 403);
});

test('Admin login issues httpOnly signed cookie and rate-limits after 5 failures', async () => {
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const nowMs = new Date('2026-12-02T09:00:00Z').getTime();
  const handlers = createApiHandlers({ repo, env, now: () => new Date(nowMs) });
  clearMemoryLoginAttempts('10.0.0.99');

  // 4 failures -> 401, 5th failure -> 429
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = createMockResponse();
    await handlers.authLogin(
      {
        method: 'POST',
        headers: { host: 'localhost:3000', 'x-forwarded-for': '203.0.113.55' },
        body: { password: 'wrong-password' },
      },
      r.res
    );
    assert.equal(r.statusCode, attempt < 5 ? 401 : 429);
  }

  // Subsequent attempt while locked -> 429 even with valid password
  const lockedRes = createMockResponse();
  await handlers.authLogin(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '203.0.113.55' },
      body: { password: env.ADMIN_PASSWORD },
    },
    lockedRes.res
  );
  assert.equal(lockedRes.statusCode, 429);

  // Valid login from another IP succeeds and issues HttpOnly cookie
  const okRes = createMockResponse();
  await handlers.authLogin(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '198.51.100.10' },
      body: { password: env.ADMIN_PASSWORD },
    },
    okRes.res
  );
  assert.equal(okRes.statusCode, 200);
  const setCookie = String(okRes.headers['set-cookie'] || '');
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('np_admin_session='));

  const cookiePair = extractSessionCookie(setCookie);
  const sessRes = createMockResponse();
  await handlers.authSession(
    {
      method: 'GET',
      headers: { host: 'localhost:3000', cookie: cookiePair },
    },
    sessRes.res
  );
  assert.equal(sessRes.statusCode, 200);
  assert.equal(sessRes.jsonBody().authenticated, true);

  // Verify token expiry
  const expired = verifySessionToken(
    decodeURIComponent(cookiePair.split('=')[1]),
    env.SESSION_SECRET,
    nowMs + 13 * 60 * 60 * 1000
  );
  assert.equal(expired, null);

  // Verify HTTPS cookie flags
  const httpsCookie = buildSessionCookieHeader('abc', 3600, { 'x-forwarded-proto': 'https' });
  assert.ok(httpsCookie.includes('SameSite=None'));
  assert.ok(httpsCookie.includes('Secure'));
});

// ---------------------------------------------------------------------------
// 3. Public GET Isolation & Cache-Control Headers
// ---------------------------------------------------------------------------
test('Public endpoints strip admin fields, isolate by facultyId, and enforce Cache-Control: no-store', async () => {
  const repo = new MockDbRepository();
  repo.faculty = [
    {
      id: 'fac-1',
      name: 'Dr. Ananya Sharma',
      subject: 'Physics',
      initials: 'AS',
      color: '#0284c7',
      borderColor: '#38bdf8',
      badgeBg: 'bg-sky-500/15',
      classesThisWeek: 0,
    },
    {
      id: 'fac-2',
      name: 'Prof. Rohan Verma',
      subject: 'Chemistry',
      initials: 'RV',
      color: '#059669',
      borderColor: '#34d399',
      badgeBg: 'bg-emerald-500/15',
      classesThisWeek: 0,
    },
  ];
  repo.batches = [
    {
      id: 'b-1',
      batchName: 'CH_MED_01',
      category: 'BATCH',
      description: 'Medical Batch 1',
      driveUrl: 'https://drive.google.com/batch1',
      iconType: 'srg',
      iconColor: '#38bdf8',
      chipColor: 'bg-sky-500/15',
      lastUpdated: '2026-12-01',
      resourceTypes: ['Notes'],
    },
    {
      id: 'b-2',
      batchName: 'CH_ENG_01',
      category: 'BATCH',
      description: 'Engineering Batch 1',
      driveUrl: 'https://drive.google.com/batch2',
      iconType: 'roots',
      iconColor: '#10b981',
      chipColor: 'bg-emerald-500/15',
      lastUpdated: '2026-12-01',
      resourceTypes: ['Notes'],
    },
  ];
  repo.classes = [
    {
      id: 'cls-1',
      day: 'Monday',
      dateStr: '30-11-26',
      dateISO: '2026-11-30',
      startTime: '05:00 PM',
      endTime: '05:55 PM',
      slotName: 'CH_MED_01',
      subject: 'Physics',
      facultyId: 'fac-1',
      facultyName: 'Dr. Ananya Sharma',
      batchName: 'CH_MED_01',
      roomNo: 'R-101',
      classType: 'class',
      isCancelled: false,
      notesStatus: 'pending',
      zoomPassword: 'secret-zoom-password',
    },
    {
      id: 'cls-2',
      day: 'Tuesday',
      dateStr: '01-12-26',
      dateISO: '2026-12-01',
      startTime: '06:00 PM',
      endTime: '06:55 PM',
      slotName: 'CH_ENG_01',
      subject: 'Chemistry',
      facultyId: 'fac-2',
      facultyName: 'Prof. Rohan Verma',
      batchName: 'CH_ENG_01',
      roomNo: 'R-102',
      classType: 'class',
      isCancelled: false,
      notesStatus: 'pending',
      zoomPassword: 'other-secret-password',
    },
  ];

  const handlers = createApiHandlers({
    repo,
    env: makeTestEnv(),
    now: () => new Date('2026-12-02T09:00:00Z'),
  });

  const bootRes = createMockResponse();
  await handlers.publicBootstrap({ method: 'GET', headers: {} }, bootRes.res);
  assert.equal(bootRes.statusCode, 200);
  assert.ok(String(bootRes.headers['cache-control']).includes('no-store'));
  const bootBody = bootRes.jsonBody();
  assert.equal(bootBody.settings, undefined);
  assert.equal(bootBody.classes, undefined);
  assert.equal(bootBody.facultyList.length, 2);

  const ttRes = createMockResponse();
  await handlers.publicTimetable(
    {
      method: 'GET',
      url: '/api/public/timetable?facultyId=fac-1',
      headers: {},
    },
    ttRes.res
  );
  assert.equal(ttRes.statusCode, 200);
  assert.ok(String(ttRes.headers['cache-control']).includes('no-store'));
  const ttBody = ttRes.jsonBody();
  assert.equal(ttBody.classes.length, 1);
  assert.equal(ttBody.classes[0].id, 'cls-1');
  assert.equal(ttBody.classes[0].zoomPassword, undefined);
  assert.deepEqual(
    ttBody.batches.map((b: BatchFolder) => b.batchName),
    ['CH_MED_01']
  );

  // Unknown faculty returns 404
  const missingRes = createMockResponse();
  await handlers.publicTimetable(
    { method: 'GET', url: '/api/public/timetable?facultyId=non-existent', headers: {} },
    missingRes.res
  );
  assert.equal(missingRes.statusCode, 404);
});

// ---------------------------------------------------------------------------
// 4. Bug A (Persistent Delete) & Bug B (.xlsx Date Parsing + Combined Classes)
// ---------------------------------------------------------------------------
test('Bug A: admin DELETE removes class permanently and returns 404 on repeat delete', async () => {
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const handlers = createApiHandlers({ repo, env, now: () => new Date('2026-12-02T09:00:00Z') });
  const token = signSessionToken(env.SESSION_SECRET, new Date('2026-12-02T09:00:00Z').getTime());
  const headers = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    cookie: `np_admin_session=${encodeURIComponent(token)}`,
  };

  // Create class
  const createRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'POST',
      headers,
      body: {
        classItem: {
          id: 'cls-bug-a',
          dateISO: '2026-12-02',
          startTime: '05:00 PM',
          endTime: '05:55 PM',
          subject: 'Physics',
          facultyId: 'fac-1',
          facultyName: 'Dr. Ananya Sharma',
          batchName: 'CH_MED_01',
        },
      },
    },
    createRes.res
  );
  assert.equal(createRes.statusCode, 200);
  assert.equal(repo.classes.length, 1);

  // Delete class
  const delRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'DELETE',
      url: '/api/admin/classes?id=cls-bug-a',
      headers,
    },
    delRes.res
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(repo.classes.length, 0);

  // Repeat delete -> 404
  const delAgainRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'DELETE',
      url: '/api/admin/classes?id=cls-bug-a',
      headers,
    },
    delAgainRes.res
  );
  assert.equal(delAgainRes.statusCode, 404);
});

test('Bug B: Excel date parsing avoids -1 day shift and combined classes are allowed', async () => {
  // Excel Date cell at 00:00:00Z and Excel serial 46356 -> 2026-11-30
  assert.equal(normalizeExcelDateCell(new Date(Date.UTC(2026, 10, 30))), '2026-11-30');
  assert.equal(normalizeExcelDateCell(46356), '2026-11-30');
  assert.equal(normalizeExcelDateCell('30-11-2026'), '2026-11-30');
  assert.equal(normalizeExcelDateCell('02 Dec 2026'), '2026-12-02');
  assert.equal(normalizeExcelTimeCell('17:00'), '05:00 PM');
  assert.equal(normalizeExcelTimeCell(0.75), '06:00 PM');

  // Spreadsheet rows where the SAME faculty teaches 2 batches simultaneously (combined class)
  const rows = [
    ['Date', 'Start Time', 'End Time', 'Faculty Name', 'Subject', 'Batch Name'],
    [new Date(Date.UTC(2026, 11, 2)), '05:00 PM', '05:55 PM', 'Dr. Ananya Sharma', 'Physics', 'CH_MED_01'],
    [new Date(Date.UTC(2026, 11, 2)), '05:00 PM', '05:55 PM', 'Dr. Ananya Sharma', 'Physics', 'CH_MED_02'],
  ];

  const parsed = parseSpreadsheetRowsToSessions(rows, [
    {
      id: 'fac-ananya',
      name: 'Dr. Ananya Sharma',
      subject: 'Physics',
      initials: 'AS',
      color: '#0284c7',
      borderColor: '#38bdf8',
      badgeBg: 'bg-sky-500/15',
      classesThisWeek: 0,
    },
  ]);

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].dateISO, '2026-12-02');
  assert.equal(parsed[0].day, 'Wednesday');
  assert.equal(parsed[1].dateISO, '2026-12-02');

  // Combined class detection allows same-faculty same-time across different batches
  const conflictCheck = detectScheduleConflicts(parsed);
  assert.equal(conflictCheck.hasConflicts, false);
  assert.equal(conflictCheck.combinedClassesCount, 1);

  // Server POST accepts combined class cleanly (200)
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const handlers = createApiHandlers({ repo, env, now: () => new Date('2026-12-02T09:00:00Z') });
  const token = signSessionToken(env.SESSION_SECRET, new Date('2026-12-02T09:00:00Z').getTime());
  const headers = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    cookie: `np_admin_session=${encodeURIComponent(token)}`,
  };

  const uploadRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'POST',
      headers,
      body: { classes: parsed },
    },
    uploadRes.res
  );
  assert.equal(uploadRes.statusCode, 200);
  assert.equal(uploadRes.jsonBody().count, 2);

  // Real partial overlap at a DIFFERENT time for the same faculty still returns 409 conflict
  const conflictRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'POST',
      headers,
      body: {
        classes: [
          {
            id: 'cls-overlap-1',
            dateISO: '2026-12-02',
            startTime: '05:30 PM',
            endTime: '06:30 PM',
            subject: 'Physics',
            facultyId: 'fac-ananya',
            facultyName: 'Dr. Ananya Sharma',
            batchName: 'CH_MED_03',
          },
        ],
      },
    },
    conflictRes.res
  );
  assert.equal(conflictRes.statusCode, 409);
  assert.equal(conflictRes.jsonBody().hasConflicts, true);
});

test('Matrix Timetable Format: parses both real attached CSV files and Excel-equivalent matrix sheets identically', async () => {
  // Verify time-range parsing with Windows-1252 / UTF-8 en-dash & single PM suffix
  assert.deepEqual(parseTimeRangeString('4:15–4:45 PM'), { startTime: '04:15 PM', endTime: '04:45 PM' });
  assert.deepEqual(parseTimeRangeString('4:00\uFFFD5:00 PM'), { startTime: '04:00 PM', endTime: '05:00 PM' });
  assert.deepEqual(parseTimeRangeString('05:15 PM – 06:45 PM'), { startTime: '05:15 PM', endTime: '06:45 PM' });
  assert.deepEqual(parseTimeRangeString('11:00–12:30 PM'), { startTime: '11:00 AM', endTime: '12:30 PM' });

  const decodeCsvFile = (relPath: string) => {
    const buf = fs.readFileSync(path.resolve(process.cwd(), relPath));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      return new TextDecoder('windows-1252').decode(buf);
    }
  };

  const file1Text = decodeCsvFile('public/assets/aistudio/23-_NOV_TO_29_NOV_98371905.csv');
  const file2Text = decodeCsvFile('public/assets/aistudio/23-NOV_TO_29-_NOV_e7a0497c.csv');

  const sessions1 = parseSpreadsheetRowsToSessions(parseCsvLines(file1Text));
  const sessions2 = parseSpreadsheetRowsToSessions(parseCsvLines(file2Text));

  // File 1 has 48 classes across Roots, Horizon MWF, Horizon TTS, Foundation, 9thNSEJS (30 Nov - 05 Dec 2026)
  assert.ok(sessions1.length > 40, `Expected > 40 classes in File 1, got ${sessions1.length}`);
  assert.equal(sessions1[0].dateISO, '2026-11-30');
  assert.equal(sessions1[0].day, 'Monday');
  assert.equal(sessions1[0].startTime, '05:00 PM');
  assert.equal(sessions1[0].endTime, '05:55 PM');
  assert.equal(sessions1[0].batchName, 'Horizon MWF');
  assert.equal(sessions1[0].subject, 'Maths');
  assert.equal(sessions1[0].facultyName, 'Ram Niwas Sir');

  // Tuesday 4:00-5:00 PM must resolve to 04:00 PM - 05:00 PM (not 04:00 AM)
  const tue4pm = sessions1.filter(s => s.dateISO === '2026-12-01' && s.startTime === '04:00 PM');
  assert.equal(tue4pm.length, 2);
  assert.deepEqual(
    tue4pm.map(s => s.batchName).sort(),
    ['9thNSEJS', 'Foundation']
  );

  // File 2 has 7 classes on Monday 30-11-2026 across 9thINJSO, 10th Elevate(JEE), 10th Elevate(NEET)
  assert.equal(sessions2.length, 7);
  assert.equal(sessions2.find(s => s.batchName === '9thINJSO' && s.subject === 'Botany')?.facultyName, 'Vimal Sir');

  // Combined stacked sheet (File 1 + File 2 stacked) parses identically & has ZERO conflicts!
  const stackedRows = [...parseCsvLines(file1Text), ...parseCsvLines(file2Text)];
  const stackedSessions = parseSpreadsheetRowsToSessions(stackedRows);
  assert.equal(stackedSessions.length, sessions1.length + sessions2.length);

  const conflictResult = detectScheduleConflicts(stackedSessions);
  assert.equal(conflictResult.hasConflicts, false, conflictResult.summary);
  assert.ok(conflictResult.combinedClassesCount >= 10);
});

// ---------------------------------------------------------------------------
// 5. Phase 4-6: Purge Cancelled, Scrypt Password Change & Session Revocation,
//    Morning Cron, Catch-Up Backup, Strict Restore Validation & Pre-Restore Rollback
// ---------------------------------------------------------------------------
test('Purge Cancelled removes cancelled classes only and leaves holiday classes intact', async () => {
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const now = new Date('2026-12-02T09:00:00Z');
  const handlers = createApiHandlers({ repo, env, now: () => now });
  const token = signSessionToken(env.SESSION_SECRET, now.getTime(), 1);
  const headers = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    cookie: `np_admin_session=${encodeURIComponent(token)}`,
  };

  repo.classes = [
    {
      id: 'cls-active',
      day: 'Wednesday',
      dateStr: '02-12-26',
      dateISO: '2026-12-02',
      startTime: '05:00 PM',
      endTime: '05:55 PM',
      slotName: 'S1',
      subject: 'Physics',
      facultyId: 'f1',
      facultyName: 'Dr. A',
      batchName: 'B1',
      roomNo: 'R1',
      classType: 'class',
      isCancelled: false,
      notesStatus: 'pending',
    },
    {
      id: 'cls-cancelled',
      day: 'Wednesday',
      dateStr: '02-12-26',
      dateISO: '2026-12-02',
      startTime: '06:00 PM',
      endTime: '06:55 PM',
      slotName: 'S2',
      subject: 'Maths',
      facultyId: 'f2',
      facultyName: 'Dr. B',
      batchName: 'B1',
      roomNo: 'R1',
      classType: 'class',
      isCancelled: true,
      isHoliday: false,
      notesStatus: 'pending',
    },
    {
      id: 'cls-holiday',
      day: 'Thursday',
      dateStr: '03-12-26',
      dateISO: '2026-12-03',
      startTime: '09:00 AM',
      endTime: '06:00 PM',
      slotName: 'HOLIDAY',
      subject: 'General',
      facultyId: 'all',
      facultyName: 'All Educators',
      batchName: 'ALL_BATCHES',
      roomNo: 'Holiday',
      classType: 'class',
      isCancelled: true,
      isHoliday: true,
      holidayTitle: 'Sports Day',
      notesStatus: 'completed',
    },
  ];

  const purgeRes = createMockResponse();
  await handlers.adminClasses(
    {
      method: 'PATCH',
      headers,
      body: { action: 'purge-cancelled' },
    },
    purgeRes.res
  );
  assert.equal(purgeRes.statusCode, 200);
  assert.equal(purgeRes.jsonBody().deletedCount, 1);
  assert.deepEqual(
    repo.classes.map(c => c.id),
    ['cls-active', 'cls-holiday']
  );
});

test('Scrypt admin password rotation revokes old session cookies and switches active login credential', async () => {
  const repo = new MockDbRepository();
  const env = makeTestEnv();
  const nowMs = new Date('2026-12-02T09:00:00Z').getTime();
  const handlers = createApiHandlers({ repo, env, now: () => new Date(nowMs) });

  // Log in initially using env.ADMIN_PASSWORD
  const loginRes1 = createMockResponse();
  await handlers.authLogin(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '198.51.100.1' },
      body: { password: env.ADMIN_PASSWORD },
    },
    loginRes1.res
  );
  assert.equal(loginRes1.statusCode, 200);
  const oldCookie = extractSessionCookie(loginRes1.headers['set-cookie']);

  // Short password -> 400
  const shortRes = createMockResponse();
  await handlers.authChangePassword(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', cookie: oldCookie },
      body: { currentPassword: env.ADMIN_PASSWORD, newPassword: 'short', confirmPassword: 'short' },
    },
    shortRes.res
  );
  assert.equal(shortRes.statusCode, 400);

  // Mismatch confirmPassword -> 400
  const mismatchRes = createMockResponse();
  await handlers.authChangePassword(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', cookie: oldCookie },
      body: {
        currentPassword: env.ADMIN_PASSWORD,
        newPassword: 'NewStrongPassword!99',
        confirmPassword: 'DifferentPassword!99',
      },
    },
    mismatchRes.res
  );
  assert.equal(mismatchRes.statusCode, 400);

  // Wrong current password -> 401
  const wrongCurRes = createMockResponse();
  await handlers.authChangePassword(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', cookie: oldCookie },
      body: {
        currentPassword: 'WrongCurrentPassword!',
        newPassword: 'NewStrongPassword!99',
        confirmPassword: 'NewStrongPassword!99',
      },
    },
    wrongCurRes.res
  );
  assert.equal(wrongCurRes.statusCode, 401);

  // Successful password change
  const newPass = 'RotatedNarayanaAdmin!2026';
  const changeRes = createMockResponse();
  await handlers.authChangePassword(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', cookie: oldCookie },
      body: {
        currentPassword: env.ADMIN_PASSWORD,
        newPassword: newPass,
        confirmPassword: newPass,
      },
    },
    changeRes.res
  );
  assert.equal(changeRes.statusCode, 200);
  assert.equal(repo.adminAuth?.sessionVersion, 2);
  const newCookie = extractSessionCookie(changeRes.headers['set-cookie']);

  // Old cookie MUST immediately fail protected admin routes (401)
  const oldSessionCheck = createMockResponse();
  await handlers.adminBootstrap(
    { method: 'GET', headers: { host: 'localhost:3000', cookie: oldCookie } },
    oldSessionCheck.res
  );
  assert.equal(oldSessionCheck.statusCode, 401);

  // New cookie succeeds
  const newSessionCheck = createMockResponse();
  await handlers.adminSettings(
    { method: 'GET', headers: { host: 'localhost:3000', cookie: newCookie } },
    newSessionCheck.res
  );
  assert.equal(newSessionCheck.statusCode, 200);

  // Old env password is now rejected
  const oldLoginFail = createMockResponse();
  await handlers.authLogin(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '198.51.100.2' },
      body: { password: env.ADMIN_PASSWORD },
    },
    oldLoginFail.res
  );
  assert.equal(oldLoginFail.statusCode, 401);

  // New scrypt password works
  const newLoginOk = createMockResponse();
  await handlers.authLogin(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '198.51.100.3' },
      body: { password: newPass },
    },
    newLoginOk.res
  );
  assert.equal(newLoginOk.statusCode, 200);
});

test('Morning Cron endpoint, post-06:00 IST catch-up backup, and strict snapshot restore/rollback', async () => {
  const repo = new MockDbRepository();
  const env = { ...makeTestEnv(), CRON_SECRET: 'cron-secret-test-value' };
  // 2026-12-03T04:00:00Z == 2026-12-03 09:30 AM IST (Thursday)
  const thursdayMorningIST = new Date('2026-12-03T04:00:00.000Z');
  const handlers = createApiHandlers({ repo, env, now: () => thursdayMorningIST });

  // Seed existing Mon/Tue/Wed rolling backup slots (must remain untouched!)
  repo.rollingBackups = [
    {
      id: 'roll-monday',
      dayName: 'Monday',
      dateISO: '2026-11-30',
      timestamp: '06:00 AM',
      size: '120 B',
      recordCount: 1,
      status: 'Success',
      type: 'Morning Auto-Backup',
      classesSnapshot: [],
    },
    {
      id: 'roll-tuesday',
      dayName: 'Tuesday',
      dateISO: '2026-12-01',
      timestamp: '06:00 AM',
      size: '120 B',
      recordCount: 1,
      status: 'Success',
      type: 'Morning Auto-Backup',
      classesSnapshot: [],
    },
  ];
  repo.classes = [
    {
      id: 'cls-live-1',
      day: 'Thursday',
      dateStr: '03-12-26',
      dateISO: '2026-12-03',
      startTime: '05:00 PM',
      endTime: '05:55 PM',
      slotName: 'S1',
      subject: 'Physics',
      facultyId: 'f1',
      facultyName: 'Dr. Ananya',
      batchName: 'HORIZON',
      roomNo: 'R1',
      classType: 'class',
      isCancelled: false,
      notesStatus: 'pending',
      zoomPassword: 'sensitive-zoom-pass',
    },
  ];

  // 1) Cron without bearer auth -> 401
  const cronUnauth = createMockResponse();
  await handlers.cronDailyBackup({ method: 'GET', headers: {} }, cronUnauth.res);
  assert.equal(cronUnauth.statusCode, 401);

  // 2) Cron skips when autoRollingBackup is false
  repo.settings.autoRollingBackup = false;
  const cronSkip = createMockResponse();
  await handlers.cronDailyBackup(
    { method: 'GET', headers: { authorization: `Bearer ${env.CRON_SECRET}` } },
    cronSkip.res
  );
  assert.equal(cronSkip.statusCode, 200);
  assert.equal(cronSkip.jsonBody().skipped, true);

  // 3) Re-enable autoRollingBackup -> adminBootstrap triggers catch-up for Thursday ONLY, strips zoomPassword, keeps Mon/Tue
  repo.settings.autoRollingBackup = true;
  const token = signSessionToken(env.SESSION_SECRET, thursdayMorningIST.getTime(), 1);
  const headers = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    cookie: `np_admin_session=${encodeURIComponent(token)}`,
  };
  const bootRes = createMockResponse();
  await handlers.adminBootstrap({ method: 'GET', headers }, bootRes.res);
  assert.equal(bootRes.statusCode, 200);
  const bootBody = bootRes.jsonBody();
  assert.equal(bootBody.rollingBackups.length, 3);
  const thuSlot = bootBody.rollingBackups.find((b: RollingBackupSlot) => b.dayName === 'Thursday');
  assert.ok(thuSlot);
  assert.equal(thuSlot.dateISO, '2026-12-03');
  assert.equal(thuSlot.classesSnapshot[0].zoomPassword, undefined);

  // 4) Strict restore validation rejects missing confirm / invalid record -> 400
  const noConfirmRes = createMockResponse();
  await handlers.adminBackups(
    {
      method: 'POST',
      headers,
      body: { action: 'restore', classes: repo.classes },
    },
    noConfirmRes.res
  );
  assert.equal(noConfirmRes.statusCode, 400);

  const badRecordRes = createMockResponse();
  await handlers.adminBackups(
    {
      method: 'POST',
      headers,
      body: { action: 'restore', confirm: true, classes: [{ id: 'bad' }] },
    },
    badRecordRes.res
  );
  assert.equal(badRecordRes.statusCode, 400);

  // 5) Valid restore saves pre-restore safety snapshot of previous live data, replaces DB cleanly
  const restoreRes = createMockResponse();
  await handlers.adminBackups(
    {
      method: 'POST',
      headers,
      body: {
        action: 'restore',
        confirm: true,
        reason: 'Unit Test Restore',
        classes: [
          {
            id: 'cls-restored-1',
            dateISO: '2026-12-04',
            startTime: '04:00 PM',
            endTime: '05:00 PM',
            subject: 'Chemistry',
            facultyId: 'f2',
            facultyName: 'Prof. Verma',
            batchName: 'ROOTS',
          },
        ],
      },
    },
    restoreRes.res
  );
  assert.equal(restoreRes.statusCode, 200);
  assert.equal(restoreRes.jsonBody().restoredCount, 1);
  assert.equal(restoreRes.jsonBody().classes[0].id, 'cls-restored-1');
  assert.equal(restoreRes.jsonBody().preRestoreBackups.length, 1);
  assert.equal(restoreRes.jsonBody().preRestoreBackups[0].classesSnapshot[0].id, 'cls-live-1');

  // 6) Rollback via preRestoreBackup restores cls-live-1 cleanly
  const preId = restoreRes.jsonBody().preRestoreBackups[0].id;
  const rollbackRes = createMockResponse();
  await handlers.adminBackups(
    {
      method: 'POST',
      headers,
      body: { action: 'restore-pre', confirm: true, id: preId },
    },
    rollbackRes.res
  );
  assert.equal(rollbackRes.statusCode, 200);
  assert.equal(rollbackRes.jsonBody().classes[0].id, 'cls-live-1');
});

// ---------------------------------------------------------------------------
// 6. Real PostgreSQL (Local PGlite) SQL Execution Tests (Zero Production DB)
// ---------------------------------------------------------------------------
function createPgliteExecutor(pg: PGlite): SqlExecutor {
  return {
    async query(text: string, params: any[] = []) {
      const result = await pg.query(text, params);
      return (result.rows || []) as Record<string, any>[];
    },
    async transaction(queries: SqlQuerySpec[]) {
      if (queries.length === 0) return [];
      const results: any[] = [];
      await pg.transaction(async tx => {
        for (const q of queries) {
          const r = await tx.query(q.text, q.params || []);
          results.push(r.rows || []);
        }
      });
      return results;
    },
  };
}

test('Real Postgres SQL (local PGlite): schema DDL, catch-up idempotency, scrypt version increment & 3-slot restore pruning', async () => {
  const pg = new PGlite();
  try {
    const repo = new NeonDbRepository(createPgliteExecutor(pg));
    await repo.ensureSchema();

    // Upsert dummy classes including 1 cancelled & 1 holiday
    await repo.upsertClasses([
      {
        id: 'pg-c1',
        day: 'Monday',
        dateStr: '30-11-26',
        dateISO: '2026-11-30',
        startTime: '05:00 PM',
        endTime: '05:55 PM',
        slotName: 'S1',
        subject: 'Physics',
        facultyId: 'pg-f1',
        facultyName: 'Dummy Faculty One',
        batchName: 'DUMMY_BATCH_A',
        roomNo: 'R-1',
        classType: 'class',
        isCancelled: false,
        notesStatus: 'pending',
        zoomPassword: 'secret-pass-not-in-backup',
      },
      {
        id: 'pg-c2',
        day: 'Monday',
        dateStr: '30-11-26',
        dateISO: '2026-11-30',
        startTime: '06:00 PM',
        endTime: '06:55 PM',
        slotName: 'S2',
        subject: 'Chemistry',
        facultyId: 'pg-f1',
        facultyName: 'Dummy Faculty One',
        batchName: 'DUMMY_BATCH_A',
        roomNo: 'R-1',
        classType: 'class',
        isCancelled: true,
        isHoliday: false,
        notesStatus: 'pending',
      },
      {
        id: 'pg-hol',
        day: 'Tuesday',
        dateStr: '01-12-26',
        dateISO: '2026-12-01',
        startTime: '09:00 AM',
        endTime: '06:00 PM',
        slotName: 'HOLIDAY',
        subject: 'General',
        facultyId: 'all',
        facultyName: 'All Educators',
        batchName: 'ALL_BATCHES',
        roomNo: 'Holiday',
        classType: 'class',
        isCancelled: true,
        isHoliday: true,
        holidayTitle: 'Dummy Holiday',
        notesStatus: 'completed',
      },
    ]);

    // Purge cancelled leaves pg-c1 & pg-hol
    const purged = await repo.purgeCancelledClasses();
    assert.equal(purged, 1);
    const remaining = await repo.getAllClasses(false);
    assert.deepEqual(
      remaining.map(c => c.id).sort(),
      ['pg-c1', 'pg-hol']
    );

    // Morning catch-up SQL idempotency: before 06:00 IST -> null, after 06:00 IST -> inserts once, second call -> null
    const beforeSixAM = new Date('2026-12-03T00:15:00.000Z'); // 05:45 AM IST
    assert.equal(await repo.runMorningCatchupBackupIfNeeded(beforeSixAM), null);

    const afterSixAM = new Date('2026-12-03T01:00:00.000Z'); // 06:30 AM IST (Thursday)
    const firstSlot = await repo.runMorningCatchupBackupIfNeeded(afterSixAM);
    assert.ok(firstSlot);
    assert.equal(firstSlot.dayName, 'Thursday');
    assert.equal(firstSlot.dateISO, '2026-12-03');
    assert.equal(firstSlot.classesSnapshot[0].zoomPassword, undefined);

    const duplicateCatchup = await repo.runMorningCatchupBackupIfNeeded(
      new Date('2026-12-03T04:00:00.000Z')
    );
    assert.equal(duplicateCatchup, null);

    // Admin password hash SQL rotation increments session_version sequentially
    assert.equal(await repo.getEffectiveSessionVersion(), 1);
    const sv2 = await repo.updateAdminPasswordHash('hash1', 'salt1');
    assert.equal(sv2, 2);
    const sv3 = await repo.updateAdminPasswordHash('hash2', 'salt2');
    assert.equal(sv3, 3);

    // Transactional restore pruning keeps strictly last 3 pre-restore safety backups
    for (let i = 1; i <= 4; i++) {
      await repo.restoreFromSnapshot(
        [
          {
            id: `pg-restored-${i}`,
            day: 'Friday',
            dateStr: '04-12-26',
            dateISO: '2026-12-04',
            startTime: '05:00 PM',
            endTime: '05:55 PM',
            slotName: 'S1',
            subject: 'Maths',
            facultyId: 'pg-f1',
            facultyName: 'Dummy Faculty One',
            batchName: 'DUMMY_BATCH_A',
            roomNo: 'R-1',
            classType: 'class',
            isCancelled: false,
            notesStatus: 'pending',
          },
        ],
        `Test Restore #${i}`,
        new Date(Date.UTC(2026, 11, 4, 2, i, 0))
      );
    }

    const preSlots = await repo.getPreRestoreBackups();
    assert.equal(preSlots.length, 3);
    assert.equal(preSlots[0].reason, 'Test Restore #4');
    assert.equal(preSlots[2].reason, 'Test Restore #2');
  } finally {
    await pg.close();
  }
});

test('Consolidated Vercel API router & fresh empty DB lifecycle (local PGlite)', async () => {
  const pg = new PGlite();
  try {
    const repo = new NeonDbRepository(createPgliteExecutor(pg));
    const env = {
      ADMIN_PASSWORD: 'FreshStartAdminPass!2026',
      SESSION_SECRET: 'fresh-start-session-secret-32chars-min',
      CRON_SECRET: 'fresh-start-cron-secret',
    };
    const handlers = createApiHandlers({ repo, env });
    const router = createConsolidatedApiHandler(handlers);

    // 1) Fresh DB health & public/bootstrap via Vercel rewrite (?__route=...)
    const healthRes = createMockResponse();
    await router(
      { method: 'GET', url: '/api/index?__route=health', query: { __route: 'health' }, headers: {} },
      healthRes.res
    );
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.jsonBody().ok, true);

    const pubBootRes = createMockResponse();
    await router(
      { method: 'GET', url: '/api/public/bootstrap', headers: {} },
      pubBootRes.res
    );
    assert.equal(pubBootRes.statusCode, 200);
    assert.deepEqual(pubBootRes.jsonBody().facultyList, []);

    // 2) Unknown API route returns 404 JSON with no-store
    const notFoundRes = createMockResponse();
    await router(
      { method: 'GET', url: '/api/index?__route=does/not/exist', query: { __route: 'does/not/exist' }, headers: {} },
      notFoundRes.res
    );
    assert.equal(notFoundRes.statusCode, 404);
    assert.equal(notFoundRes.jsonBody().success, false);

    // 3) Admin login on fresh DB -> upload 1 class -> query via rewrite ?__route=public/timetable&facultyId=...
    const loginRes = createMockResponse();
    await router(
      {
        method: 'POST',
        url: '/api/index?__route=auth/login',
        query: { __route: 'auth/login' },
        headers: { host: 'prodigy.vercel.app', origin: 'https://prodigy.vercel.app', 'x-forwarded-proto': 'https' },
        body: { password: env.ADMIN_PASSWORD },
      },
      loginRes.res
    );
    assert.equal(loginRes.statusCode, 200);
    const cookieHeader = String(loginRes.headers['set-cookie']).split(';')[0];

    const addRes = createMockResponse();
    await router(
      {
        method: 'POST',
        url: '/api/index?__route=admin/classes',
        query: { __route: 'admin/classes' },
        headers: {
          host: 'prodigy.vercel.app',
          origin: 'https://prodigy.vercel.app',
          cookie: cookieHeader,
        },
        body: {
          classes: [
            {
              id: 'fresh-cls-1',
              dateISO: '2026-12-07',
              startTime: '05:00 PM',
              endTime: '05:55 PM',
              subject: 'Physics',
              facultyId: 'fac-fresh-1',
              facultyName: 'Dr. Fresh Start',
              batchName: 'BATCH_ALPHA',
            },
          ],
        },
      },
      addRes.res
    );
    assert.equal(addRes.statusCode, 200);
    assert.equal(addRes.jsonBody().classes.length, 1);

    const ttRes = createMockResponse();
    await router(
      {
        method: 'GET',
        url: '/api/index?__route=public/timetable',
        query: { __route: 'public/timetable', facultyId: 'fac-fresh-1' },
        headers: {},
      },
      ttRes.res
    );
    assert.equal(ttRes.statusCode, 200);
    assert.equal(ttRes.jsonBody().classes.length, 1);
    assert.equal(ttRes.jsonBody().classes[0].id, 'fresh-cls-1');

    // 4) Trigger backup on fresh DB -> 1 record backed up
    const bakRes = createMockResponse();
    await router(
      {
        method: 'POST',
        url: '/api/index?__route=admin/backups',
        query: { __route: 'admin/backups' },
        headers: {
          host: 'prodigy.vercel.app',
          origin: 'https://prodigy.vercel.app',
          cookie: cookieHeader,
        },
        body: { action: 'trigger' },
      },
      bakRes.res
    );
    assert.equal(bakRes.statusCode, 200);
    assert.equal(bakRes.jsonBody().slot.recordCount, 1);
  } finally {
    await pg.close();
  }
});

test('Multi-day holiday range & ALL_BATCHES marks all batches across every day without duplicates', async () => {
  const pg = new PGlite();
  const repo = new NeonDbRepository(createPgliteExecutor(pg));
  try {
    await repo.ensureSchema();
    await repo.upsertFaculty({
      id: 'fac-hol-1',
      name: 'Dr. Test',
      subject: 'Physics',
      initials: 'DT',
      color: '#0072BC',
      borderColor: '#38bdf8',
      badgeBg: '',
      classesThisWeek: 0,
    });
    await repo.upsertClasses([
      {
        id: 'hol-cls-a',
        day: 'Thursday',
        dateStr: '10-12-26',
        dateISO: '2026-12-10',
        startTime: '05:00 PM',
        endTime: '05:55 PM',
        slotName: 'S1',
        subject: 'Physics',
        facultyId: 'fac-hol-1',
        facultyName: 'Dr. Test',
        batchName: 'BATCH_A',
        roomNo: 'R-101',
        classType: 'class',
        isCancelled: false,
        isHoliday: false,
        notesStatus: 'pending',
      },
      {
        id: 'hol-cls-b',
        day: 'Thursday',
        dateStr: '10-12-26',
        dateISO: '2026-12-10',
        startTime: '06:00 PM',
        endTime: '06:55 PM',
        slotName: 'S2',
        subject: 'Physics',
        facultyId: 'fac-hol-1',
        facultyName: 'Dr. Test',
        batchName: 'BATCH_B',
        roomNo: 'R-102',
        classType: 'class',
        isCancelled: false,
        isHoliday: false,
        notesStatus: 'pending',
      },
    ]);

    // Declare 3-day holiday (2026-12-10 to 2026-12-12) for ALL_BATCHES
    await repo.declareHoliday('2026-12-10', 'ALL_BATCHES', 'Winter Break', '2026-12-12');
    // Calling again is idempotent (no duplicate placeholder cards)
    await repo.declareHoliday('2026-12-10', 'ALL_BATCHES', 'Winter Break', '2026-12-12');

    const all = await repo.getAllClasses(true);
    // 2 existing classes on Dec 10 marked holiday + 1 ALL_BATCHES card on Dec 11 + 1 on Dec 12 = 4 total
    assert.equal(all.length, 4);
    assert.ok(all.every(c => c.isHoliday && c.isCancelled && c.holidayTitle === 'Winter Break'));
    assert.deepEqual(
      all.map(c => c.dateISO).sort(),
      ['2026-12-10', '2026-12-10', '2026-12-11', '2026-12-12']
    );
  } finally {
    await pg.close();
  }
});



