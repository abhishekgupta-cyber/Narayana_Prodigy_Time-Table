import type { IncomingMessage, ServerResponse } from 'http';
import type { BatchFolder, ClassSession, Faculty, PortalSettings } from '../src/types.ts';
import {
  detectScheduleConflicts,
  mergeScheduleForValidation,
} from '../src/utils/overlapDetection.ts';
import {
  buildSessionCookieHeader,
  checkMemoryRateLimit,
  clearMemoryLoginAttempts,
  getAdminSessionFromHeaders,
  getClientIpHash,
  getSessionSecret,
  hashPasswordScrypt,
  type HeaderBag,
  recordMemoryFailedLogin,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyAdminPassword,
  verifyCronBearerAuth,
  verifyCsrfOrigin,
  verifyScryptPassword,
} from './auth.ts';
import { type DbRepository, DEFAULT_PORTAL_SETTINGS, getDbRepository, normalizeFacultySlug } from './db.ts';
import {
  formatShortDateDDMMYY,
  getAvailableOwningMonths,
  getCurrentISTWeekAndMonth,
  getISTDayName,
} from './istCalendar.ts';
import { generateDailyBriefData } from './aiBrief.ts';

export interface ApiRequest {
  method?: string;
  url?: string;
  headers: HeaderBag & Record<string, any>;
  query?: Record<string, any>;
  body?: any;
  socket?: { encrypted?: boolean; remoteAddress?: string };
}

export interface ApiResponse {
  statusCode?: number;
  setHeader(name: string, value: string | string[]): any;
  end(chunk?: any): any;
  status?(code: number): ApiResponse;
  json?(data: any): any;
}

export interface HandlerDeps {
  repo?: DbRepository | null;
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function setNoStoreHeaders(res: ApiResponse): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
}

function sendJson(res: ApiResponse, statusCode: number, data: Record<string, any>): void {
  setNoStoreHeaders(res);
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(data);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

function getQueryParams(req: ApiRequest): URLSearchParams {
  const params = new URLSearchParams();
  if (req.url && req.url.includes('?')) {
    const qs = req.url.slice(req.url.indexOf('?') + 1);
    const urlParams = new URLSearchParams(qs);
    urlParams.forEach((v, k) => {
      if (k !== '__route') params.set(k, v);
    });
  }
  if (req.query) {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === '__route' || params.has(k)) continue;
      if (typeof v === 'string') params.set(k, v);
      else if (Array.isArray(v) && v[0]) params.set(k, v[0]);
    }
  }
  return params;
}

async function readJsonBody(req: ApiRequest): Promise<any> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        throw new Error('INVALID_JSON');
      }
    }
    return req.body;
  }

  const stream = req as unknown as IncomingMessage;
  if (typeof stream.on !== 'function') {
    return {};
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('INVALID_JSON');
  }
}

function sanitizePublicBatch(b: BatchFolder): BatchFolder {
  return {
    id: b.id,
    batchName: b.batchName,
    category: b.category,
    description: b.description,
    driveUrl: b.driveUrl,
    iconType: b.iconType,
    iconColor: b.iconColor,
    chipColor: b.chipColor,
    lastUpdated: b.lastUpdated,
    resourceTypes: Array.isArray(b.resourceTypes) ? b.resourceTypes : [],
  };
}

function sanitizeIncomingClass(raw: any): ClassSession {
  const dateISO = String(raw.dateISO || '').trim();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : '';
  const day = raw.day || (validDate ? getISTDayName(validDate) : 'Monday');
  const dateStr = raw.dateStr || (validDate ? formatShortDateDDMMYY(validDate) : '');

  return {
    id: String(raw.id || `cls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`).trim(),
    day: day as ClassSession['day'],
    dateStr,
    dateISO: validDate,
    startTime: String(raw.startTime || '05:00 PM').trim(),
    endTime: String(raw.endTime || '05:55 PM').trim(),
    slotName: String(raw.slotName || raw.batchName || '').trim(),
    subject: (raw.subject || 'General') as ClassSession['subject'],
    facultyId: String(raw.facultyId || '').trim(),
    facultyName: String(raw.facultyName || 'Educator').trim(),
    batchName: String(raw.batchName || '').trim(),
    roomNo: String(raw.roomNo || '').trim(),
    classType: (raw.classType || 'class') as ClassSession['classType'],
    sessionType: raw.sessionType ? String(raw.sessionType) : undefined,
    isCancelled: Boolean(raw.isCancelled),
    cancellationReason: raw.cancellationReason ? String(raw.cancellationReason) : undefined,
    isHoliday: Boolean(raw.isHoliday),
    holidayTitle: raw.holidayTitle ? String(raw.holidayTitle) : undefined,
    notesStatus: (raw.notesStatus || 'pending') as ClassSession['notesStatus'],
    notesUrl: raw.notesUrl ? String(raw.notesUrl) : undefined,
    taskComplete: Boolean(raw.taskComplete),
    directLink: raw.directLink ? String(raw.directLink) : undefined,
    zoomMeetingId: raw.zoomMeetingId ? String(raw.zoomMeetingId) : undefined,
    zoomPassword: raw.zoomPassword ? String(raw.zoomPassword) : undefined,
  };
}

function requireRepo(deps: HandlerDeps, res: ApiResponse): DbRepository | null {
  const env = deps.env || process.env;
  const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);
  if (!repo) {
    sendJson(res, 503, {
      success: false,
      error: 'Database connection is not configured (DATABASE_URL missing on server).',
    });
    return null;
  }
  return repo;
}

async function requireAdmin(req: ApiRequest, res: ApiResponse, deps: HandlerDeps): Promise<boolean> {
  const env = deps.env || process.env;
  const nowMs = (deps.now ? deps.now() : new Date()).getTime();
  const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);

  let expectedSv: number | undefined;
  if (repo) {
    try {
      expectedSv = await repo.getEffectiveSessionVersion();
    } catch {
      expectedSv = 1;
    }
  }

  const session = getAdminSessionFromHeaders(req.headers, env, nowMs, expectedSv);
  if (!session) {
    sendJson(res, 401, {
      success: false,
      error: 'Administrator authentication required.',
    });
    return false;
  }

  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    if (!verifyCsrfOrigin(req.headers)) {
      sendJson(res, 403, {
        success: false,
        error: 'Forbidden: Cross-origin request blocked.',
      });
      return false;
    }
  }
  return true;
}

export function createApiHandlers(deps: HandlerDeps = {}) {
  const env = deps.env || process.env;
  const getNow = deps.now || (() => new Date());

  return {
    async health(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);
      const ist = getCurrentISTWeekAndMonth(getNow());
      return sendJson(res, 200, {
        ok: true,
        dbConfigured: Boolean(repo),
        adminConfigured: Boolean((env.ADMIN_PASSWORD || '').trim()),
        currentIST: ist,
      });
    },

    async authLogin(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      if (!verifyCsrfOrigin(req.headers)) {
        return sendJson(res, 403, { success: false, error: 'Forbidden origin' });
      }

      const nowMs = getNow().getTime();
      const ipHash = getClientIpHash(req.headers, req.socket?.remoteAddress);
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);

      // Check rate limiting (DB-backed if available, memory fallback otherwise)
      try {
        const limit = repo
          ? await repo.checkLoginRateLimit(ipHash, nowMs)
          : checkMemoryRateLimit(ipHash, nowMs);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSec));
          return sendJson(res, 429, {
            success: false,
            error: `Too many failed login attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
            retryAfterSec: limit.retryAfterSec,
          });
        }
      } catch {
        const limit = checkMemoryRateLimit(ipHash, nowMs);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSec));
          return sendJson(res, 429, {
            success: false,
            error: 'Too many failed login attempts. Please wait and try again.',
            retryAfterSec: limit.retryAfterSec,
          });
        }
      }

      let body: any;
      try {
        body = await readJsonBody(req);
      } catch (e: any) {
        return sendJson(res, e?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
          success: false,
          error: 'Invalid request body',
        });
      }

      const candidatePassword = typeof body?.password === 'string' ? body.password : '';

      let authState: { passwordHash: string; passwordSalt: string; sessionVersion: number } | null = null;
      if (repo) {
        try {
          authState = await repo.getAdminAuthState();
        } catch {
          authState = null;
        }
      }

      let passwordOk = false;
      let sessionVersion = 1;
      if (authState) {
        passwordOk = verifyScryptPassword(candidatePassword, authState.passwordHash, authState.passwordSalt);
        sessionVersion = authState.sessionVersion;
      } else {
        const check = verifyAdminPassword(candidatePassword, env);
        if (!check.configured) {
          return sendJson(res, 503, {
            success: false,
            error: 'ADMIN_PASSWORD is not configured on the server.',
          });
        }
        passwordOk = check.ok;
      }

      if (!passwordOk) {
        try {
          const failure = repo
            ? await repo.recordFailedLogin(ipHash, nowMs)
            : recordMemoryFailedLogin(ipHash, nowMs);
          if (failure.blocked) {
            res.setHeader('Retry-After', String(failure.retryAfterSec));
            return sendJson(res, 429, {
              success: false,
              error: 'Too many failed attempts. Login temporarily locked for 15 minutes.',
              retryAfterSec: failure.retryAfterSec,
            });
          }
        } catch {
          recordMemoryFailedLogin(ipHash, nowMs);
        }
        return sendJson(res, 401, {
          success: false,
          error: 'Incorrect administrator password.',
        });
      }

      // Valid login: clear rate-limit and issue signed httpOnly cookie
      try {
        if (repo) await repo.clearLoginAttempts(ipHash);
      } catch {
        // non-fatal
      }
      clearMemoryLoginAttempts(ipHash);

      const secret = getSessionSecret(env);
      if (!secret) {
        return sendJson(res, 503, {
          success: false,
          error: 'SESSION_SECRET or ADMIN_PASSWORD must be configured on the server.',
        });
      }
      const token = signSessionToken(secret, nowMs, SESSION_TTL_SECONDS, sessionVersion);
      const cookie = buildSessionCookieHeader(token, SESSION_TTL_SECONDS, req.headers, req.socket?.encrypted);
      res.setHeader('Set-Cookie', cookie);

      return sendJson(res, 200, {
        success: true,
        user: {
          id: 'usr-admin',
          name: 'Admin Director',
          role: 'admin',
          initials: 'AD',
        },
      });
    },

    async authLogout(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      const cookie = buildSessionCookieHeader('', 0, req.headers, req.socket?.encrypted);
      res.setHeader('Set-Cookie', cookie);
      return sendJson(res, 200, { success: true });
    },

    async authSession(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      const nowMs = getNow().getTime();
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);
      let expectedSv: number | undefined;
      if (repo) {
        try {
          expectedSv = await repo.getEffectiveSessionVersion();
        } catch {
          expectedSv = 1;
        }
      }
      const session = getAdminSessionFromHeaders(req.headers, env, nowMs, expectedSv);
      if (!session) {
        return sendJson(res, 200, {
          authenticated: false,
          role: null,
          user: null,
        });
      }
      return sendJson(res, 200, {
        authenticated: true,
        role: 'admin',
        user: {
          id: 'usr-admin',
          name: 'Admin Director',
          role: 'admin',
          initials: 'AD',
        },
      });
    },

    async authChangePassword(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      if (!(await requireAdmin(req, res, deps))) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;

      let body: any;
      try {
        body = await readJsonBody(req);
      } catch (e: any) {
        return sendJson(res, e?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
          success: false,
          error: 'Invalid request body',
        });
      }

      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword.trim() : '';
      const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword.trim() : '';

      if (!currentPassword.trim()) {
        return sendJson(res, 400, { success: false, error: 'Current administrator password is required.' });
      }
      if (newPassword.length < 8) {
        return sendJson(res, 400, { success: false, error: 'New password must be at least 8 characters.' });
      }
      if (newPassword !== confirmPassword) {
        return sendJson(res, 400, { success: false, error: 'New password and confirmation do not match.' });
      }

      try {
        const authState = await repo.getAdminAuthState();
        const currentOk = authState
          ? verifyScryptPassword(currentPassword, authState.passwordHash, authState.passwordSalt)
          : verifyAdminPassword(currentPassword, env).ok;

        if (!currentOk) {
          return sendJson(res, 401, {
            success: false,
            error: 'Current administrator password is incorrect.',
          });
        }

        const { hash, salt } = hashPasswordScrypt(newPassword);
        const newSessionVersion = await repo.updateAdminPasswordHash(hash, salt);

        const secret = getSessionSecret(env);
        if (!secret) {
          return sendJson(res, 503, {
            success: false,
            error: 'SESSION_SECRET or ADMIN_PASSWORD must be configured on the server.',
          });
        }
        const nowMs = getNow().getTime();
        const freshToken = signSessionToken(secret, nowMs, SESSION_TTL_SECONDS, newSessionVersion);
        const cookie = buildSessionCookieHeader(
          freshToken,
          SESSION_TTL_SECONDS,
          req.headers,
          req.socket?.encrypted
        );
        res.setHeader('Set-Cookie', cookie);

        return sendJson(res, 200, {
          success: true,
          message: 'Administrator password updated. All other sessions have been signed out.',
        });
      } catch (err: any) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || 'Failed to update administrator password.',
        });
      }
    },

    async publicBootstrap(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      const now = getNow();
      const currentIST = getCurrentISTWeekAndMonth(now);
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);

      if (!repo) {
        return sendJson(res, 200, {
          success: true,
          facultyList: [],
          batches: [],
          availableMonths: getAvailableOwningMonths([], now),
          currentIST,
          dbConnected: false,
        });
      }

      try {
        const [facultyList, batches, allDates] = await Promise.all([
          repo.getAllFaculty(),
          repo.getAllBatches(),
          repo.getAllClassDates(),
        ]);
        const availableMonths = getAvailableOwningMonths(allDates, now);

        return sendJson(res, 200, {
          success: true,
          facultyList,
          batches: batches.map(sanitizePublicBatch),
          availableMonths,
          currentIST,
          dbConnected: true,
        });
      } catch {
        return sendJson(res, 200, {
          success: true,
          facultyList: [],
          batches: [],
          availableMonths: getAvailableOwningMonths([], now),
          currentIST,
          dbConnected: false,
        });
      }
    },

    async publicTimetable(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      const repo = requireRepo(deps, res);
      if (!repo) return;

      const params = getQueryParams(req);
      const facultyId = (params.get('facultyId') || '').trim();
      if (!facultyId) {
        return sendJson(res, 400, {
          success: false,
          error: 'facultyId query parameter is required.',
        });
      }

      const weekStart = (params.get('weekStart') || '').trim();
      const weekEnd = (params.get('weekEnd') || '').trim();

      try {
        const [facultyList, allFacultyClasses, allBatches, allDates] = await Promise.all([
          repo.getAllFaculty(),
          repo.getClassesForFaculty(facultyId),
          repo.getAllBatches(),
          repo.getAllClassDates(),
        ]);

        const faculty = facultyList.find(f => f.id === facultyId);
        if (!faculty) {
          return sendJson(res, 404, {
            success: false,
            error: 'Faculty profile not found.',
          });
        }

        const filteredClasses =
          weekStart && weekEnd
            ? allFacultyClasses.filter(c => c.dateISO >= weekStart && c.dateISO <= weekEnd)
            : allFacultyClasses;

        // Return Drive links of batches taught by this faculty (or all batch folders that have classes for this faculty)
        const facultyBatchNames = new Set(
          allFacultyClasses
            .map(c => (c.batchName || '').trim().toUpperCase())
            .filter(Boolean)
        );
        const relevantBatches = allBatches
          .filter(b => facultyBatchNames.has(b.batchName.trim().toUpperCase()))
          .map(sanitizePublicBatch);

        const now = getNow();
        return sendJson(res, 200, {
          success: true,
          faculty,
          classes: filteredClasses,
          batches: relevantBatches,
          allBatches: allBatches.map(sanitizePublicBatch),
          availableMonths: getAvailableOwningMonths(allDates, now),
          currentIST: getCurrentISTWeekAndMonth(now),
        });
      } catch (err: any) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || 'Failed to load faculty timetable.',
        });
      }
    },

    async adminBootstrap(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      if (!(await requireAdmin(req, res, deps))) return;
      const env = deps.env || process.env;
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);
      const now = getNow();

      if (!repo) {
        return sendJson(res, 200, {
          success: true,
          classes: [],
          facultyList: [],
          batches: [],
          settings: { ...DEFAULT_PORTAL_SETTINGS },
          rollingBackups: [],
          preRestoreBackups: [],
          availableMonths: [],
          currentIST: getCurrentISTWeekAndMonth(now),
          dbConnected: false,
          warning: 'Database is not yet configured. Admin logged in successfully.',
        });
      }

      try {
        // Idempotent post-06:00 AM IST catch-up backup when autoRollingBackup is enabled
        try {
          await repo.runMorningCatchupBackupIfNeeded(now);
        } catch {
          // Non-fatal: do not block portal bootstrap
        }

        const [classes, facultyList, batches, settings, rollingBackups, preRestoreBackups] =
          await Promise.all([
            repo.getAllClasses(true),
            repo.getAllFaculty(),
            repo.getAllBatches(),
            repo.getSettings(),
            repo.getRollingBackups(),
            repo.getPreRestoreBackups(),
          ]);

        const availableMonths = getAvailableOwningMonths(
          classes.map(c => c.dateISO),
          now
        );

        return sendJson(res, 200, {
          success: true,
          classes,
          facultyList,
          batches,
          settings,
          rollingBackups,
          preRestoreBackups,
          availableMonths,
          currentIST: getCurrentISTWeekAndMonth(now),
          dbConnected: true,
        });
      } catch {
        return sendJson(res, 200, {
          success: true,
          classes: [],
          facultyList: [],
          batches: [],
          settings: { ...DEFAULT_PORTAL_SETTINGS },
          rollingBackups: [],
          preRestoreBackups: [],
          availableMonths: [],
          currentIST: getCurrentISTWeekAndMonth(now),
          dbConnected: false,
          warning: 'Database connection offline or credentials changed. Admin logged in successfully.',
        });
      }
    },

    async adminClasses(req: ApiRequest, res: ApiResponse) {
      if (!(await requireAdmin(req, res, deps))) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;

      const method = (req.method || 'GET').toUpperCase();

      if (method === 'POST') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch (e: any) {
          return sendJson(res, e?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
            success: false,
            error: 'Invalid JSON payload',
          });
        }

        const rawList = Array.isArray(body?.classes)
          ? body.classes
          : body?.classItem
            ? [body.classItem]
            : [];

        if (rawList.length === 0) {
          return sendJson(res, 400, {
            success: false,
            error: 'At least one class session is required.',
          });
        }

        const sanitized = rawList.map(sanitizeIncomingClass);
        const invalidDates = sanitized.filter(c => !/^\d{4}-\d{2}-\d{2}$/.test(c.dateISO));
        if (invalidDates.length > 0) {
          return sendJson(res, 400, {
            success: false,
            error: `Invalid or missing YYYY-MM-DD dateISO for ${invalidDates.length} class(es).`,
          });
        }

        // Resolve facultyId from existing faculty list by normalized name when missing/generated
        const existingFaculty = await repo.getAllFaculty();
        const facBySlug = new Map(existingFaculty.map(f => [normalizeFacultySlug(f.name), f]));
        const resolved = sanitized.map(c => {
          const slug = normalizeFacultySlug(c.facultyName);
          const matched = slug ? facBySlug.get(slug) : undefined;
          return matched ? { ...c, facultyId: matched.id, facultyName: matched.name } : c;
        });

        const force = Boolean(body?.force);
        if (!force) {
          const dates = resolved.map(c => c.dateISO).sort();
          const existingInDates = await repo.getClassesInDateRange(dates[0], dates[dates.length - 1]);
          const mergedForCheck = mergeScheduleForValidation(existingInDates, resolved);
          const conflictResult = detectScheduleConflicts(mergedForCheck);
          if (conflictResult.hasConflicts) {
            return sendJson(res, 409, {
              success: false,
              hasConflicts: true,
              error: conflictResult.summary,
              conflicts: conflictResult,
            });
          }
        }

        try {
          const count = await repo.upsertClasses(resolved);
          const allClasses = await repo.getAllClasses(true);
          const facultyList = await repo.getAllFaculty();
          const batches = await repo.getAllBatches();
          const now = getNow();
          return sendJson(res, 200, {
            success: true,
            count,
            classes: allClasses,
            facultyList,
            batches,
            availableMonths: getAvailableOwningMonths(
              allClasses.map(c => c.dateISO),
              now
            ),
          });
        } catch (err: any) {
          return sendJson(res, 500, {
            success: false,
            error: err?.message || 'Failed to save classes to database.',
          });
        }
      }

      if (method === 'PATCH') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
        }

        const action = String(body?.action || 'update');
        try {
          if (action === 'declare-holiday') {
            const dateISO = String(body?.dateISO || body?.startDateISO || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
              return sendJson(res, 400, { success: false, error: 'Valid dateISO (YYYY-MM-DD) is required.' });
            }
            const rawEnd = String(body?.endDateISO || '').trim();
            if (rawEnd) {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
                return sendJson(res, 400, { success: false, error: 'Valid endDateISO (YYYY-MM-DD) is required.' });
              }
              if (rawEnd < dateISO) {
                return sendJson(res, 400, { success: false, error: 'End date must be on or after start date.' });
              }
              const diffDays =
                Math.round(
                  (new Date(`${rawEnd}T00:00:00.000Z`).getTime() -
                    new Date(`${dateISO}T00:00:00.000Z`).getTime()) /
                    86400000
                ) + 1;
              if (diffDays > 90) {
                return sendJson(res, 400, { success: false, error: 'Holiday range cannot exceed 90 days at once.' });
              }
            }
            await repo.declareHoliday(
              dateISO,
              String(body?.batchTarget || 'ALL'),
              String(body?.holidayTitle || 'Academic Holiday'),
              rawEnd || undefined
            );
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, classes });
          }

          if (action === 'clear-cancelled') {
            const updatedCount = await repo.clearCancelledFlags();
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, updatedCount, classes });
          }

          if (action === 'purge-cancelled') {
            const deletedCount = await repo.purgeCancelledClasses();
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, deletedCount, classes });
          }

          const id = String(body?.id || '').trim();
          const updates = body?.updates;
          if (!id || !updates || typeof updates !== 'object') {
            return sendJson(res, 400, { success: false, error: 'Class id and updates object are required.' });
          }

          const updated = await repo.updateClassById(id, updates);
          if (!updated) {
            return sendJson(res, 404, { success: false, error: 'Class session not found.' });
          }
          return sendJson(res, 200, { success: true, classSession: updated });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Failed to update class.' });
        }
      }

      if (method === 'DELETE') {
        const params = getQueryParams(req);
        const id = (params.get('id') || '').trim();
        const weekStart = (params.get('weekStart') || '').trim();
        const weekEnd = (params.get('weekEnd') || '').trim();

        try {
          if (id) {
            const deleted = await repo.deleteClassById(id);
            if (!deleted) {
              return sendJson(res, 404, { success: false, error: 'Class session not found.' });
            }
            return sendJson(res, 200, { success: true, deletedId: id });
          }

          if (/^\d{4}-\d{2}-\d{2}$/.test(weekStart) && /^\d{4}-\d{2}-\d{2}$/.test(weekEnd)) {
            const deletedCount = await repo.deleteClassesInRange(weekStart, weekEnd);
            return sendJson(res, 200, { success: true, deletedCount });
          }

          return sendJson(res, 400, {
            success: false,
            error: 'Provide either ?id=... or ?weekStart=YYYY-MM-DD&weekEnd=YYYY-MM-DD.',
          });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Delete failed.' });
        }
      }

      return sendJson(res, 405, { success: false, error: 'Method not allowed' });
    },

    async adminBatches(req: ApiRequest, res: ApiResponse) {
      if (!(await requireAdmin(req, res, deps))) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;

      const method = (req.method || 'GET').toUpperCase();
      if (method === 'POST' || method === 'PATCH') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
        }

        try {
          if (body?.action === 'rename') {
            const oldName = String(body.oldName || '').trim();
            const newName = String(body.newName || '').trim();
            if (!oldName || !newName) {
              return sendJson(res, 400, { success: false, error: 'oldName and newName are required.' });
            }
            await repo.renameBatch(oldName, newName);
            const [batches, classes] = await Promise.all([repo.getAllBatches(), repo.getAllClasses(true)]);
            return sendJson(res, 200, { success: true, batches, classes });
          }

          const batch = body?.batch || body;
          if (!batch?.batchName) {
            return sendJson(res, 400, { success: false, error: 'batchName is required.' });
          }
          const saved = await repo.upsertBatch({
            id: String(batch.id || `batch-${Date.now()}`),
            batchName: String(batch.batchName).trim(),
            category: String(batch.category || 'BATCH').trim(),
            description: String(batch.description || '').trim(),
            driveUrl: String(batch.driveUrl || '').trim(),
            iconType: (batch.iconType || 'srg') as BatchFolder['iconType'],
            iconColor: String(batch.iconColor || '#38bdf8'),
            chipColor: String(batch.chipColor || 'bg-sky-500/15 text-sky-400 border border-sky-500/30'),
            lastUpdated: new Date().toISOString().slice(0, 10),
            resourceTypes: Array.isArray(batch.resourceTypes) ? batch.resourceTypes : ['Lecture Notes', 'DPPs'],
          });
          const batches = await repo.getAllBatches();
          return sendJson(res, 200, { success: true, batch: saved, batches });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Batch save failed.' });
        }
      }

      if (method === 'DELETE') {
        const params = getQueryParams(req);
        const id = (params.get('id') || '').trim();
        if (!id) {
          return sendJson(res, 400, { success: false, error: 'Batch id is required.' });
        }
        try {
          const deleted = await repo.deleteBatchById(id);
          if (!deleted) {
            return sendJson(res, 404, { success: false, error: 'Batch not found.' });
          }
          const batches = await repo.getAllBatches();
          return sendJson(res, 200, { success: true, batches });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Batch delete failed.' });
        }
      }

      return sendJson(res, 405, { success: false, error: 'Method not allowed' });
    },

    async adminFaculty(req: ApiRequest, res: ApiResponse) {
      if (!(await requireAdmin(req, res, deps))) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;

      const method = (req.method || 'GET').toUpperCase();
      if (method === 'POST') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
        }
        const fac = body?.faculty || body;
        if (!fac?.name) {
          return sendJson(res, 400, { success: false, error: 'Faculty name is required.' });
        }
        try {
          const saved = await repo.upsertFaculty({
            id: String(fac.id || `fac-${normalizeFacultySlug(fac.name) || Date.now()}`),
            name: String(fac.name).trim(),
            subject: (fac.subject || 'General') as Faculty['subject'],
            initials: String(fac.initials || String(fac.name).slice(0, 2).toUpperCase()),
            color: String(fac.color || '#0284c7'),
            borderColor: String(fac.borderColor || '#38bdf8'),
            badgeBg: String(fac.badgeBg || 'bg-sky-500/15 text-sky-400 border border-sky-500/30'),
            classesThisWeek: 0,
            phone: fac.phone ? String(fac.phone) : undefined,
            email: fac.email ? String(fac.email) : undefined,
          });
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, faculty: saved, facultyList });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Faculty save failed.' });
        }
      }

      if (method === 'PATCH') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
        }
        const id = String(body?.id || body?.faculty?.id || '').trim();
        const updates = body?.updates || body?.faculty || {};
        if (!id) {
          return sendJson(res, 400, { success: false, error: 'Faculty id is required.' });
        }
        try {
          const updated = await repo.updateFacultyById(id, updates);
          if (!updated) {
            return sendJson(res, 404, { success: false, error: 'Faculty not found.' });
          }
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, faculty: updated, facultyList });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Faculty update failed.' });
        }
      }

      if (method === 'DELETE') {
        const params = getQueryParams(req);
        const id = (params.get('id') || '').trim();
        if (!id) {
          return sendJson(res, 400, { success: false, error: 'Faculty id is required.' });
        }
        try {
          const deleted = await repo.deleteFacultyById(id);
          if (!deleted) {
            return sendJson(res, 404, { success: false, error: 'Faculty not found.' });
          }
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, facultyList });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Faculty delete failed.' });
        }
      }

      return sendJson(res, 405, { success: false, error: 'Method not allowed' });
    },

    async adminSettings(req: ApiRequest, res: ApiResponse) {
      if (!(await requireAdmin(req, res, deps))) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;

      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET') {
        try {
          const settings = await repo.getSettings();
          return sendJson(res, 200, { success: true, settings });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Failed to read settings.' });
        }
      }

      if (method === 'PUT' || method === 'POST' || method === 'PATCH') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
        }
        try {
          const incoming: PortalSettings = body?.settings || body;
          const saved = await repo.saveSettings(incoming);
          return sendJson(res, 200, { success: true, settings: saved });
        } catch (err: any) {
          return sendJson(res, 500, { success: false, error: err?.message || 'Failed to save settings.' });
        }
      }

      return sendJson(res, 405, { success: false, error: 'Method not allowed' });
    },

    async adminBackups(req: ApiRequest, res: ApiResponse) {
      if (!(await requireAdmin(req, res, deps))) return;
      const env = deps.env || process.env;
      const repo = deps.repo !== undefined ? deps.repo : getDbRepository(env);

      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET') {
        if (!repo) {
          return sendJson(res, 200, {
            success: true,
            rollingBackups: [],
            preRestoreBackups: [],
            dbConnected: false,
            warning: 'Database not configured yet.',
          });
        }
        try {
          const [rollingBackups, preRestoreBackups] = await Promise.all([
            repo.getRollingBackups(),
            repo.getPreRestoreBackups(),
          ]);
          return sendJson(res, 200, { success: true, rollingBackups, preRestoreBackups, dbConnected: true });
        } catch {
          return sendJson(res, 200, {
            success: true,
            rollingBackups: [],
            preRestoreBackups: [],
            dbConnected: false,
            warning: 'Database offline or pending connection.',
          });
        }
      }

      const activeRepo = requireRepo(deps, res);
      if (!activeRepo) return;

      if (method === 'POST') {
        let body: any;
        try {
          body = await readJsonBody(req);
        } catch (e: any) {
          return sendJson(res, e?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
            success: false,
            error: 'Invalid JSON payload',
          });
        }

        const now = getNow();
        const action = String(body?.action || '').trim();

        try {
          if (action === 'trigger') {
            const slot = await repo.triggerRollingBackup('Manual Snapshot', now);
            const [rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getRollingBackups(),
              repo.getPreRestoreBackups(),
            ]);
            return sendJson(res, 200, {
              success: true,
              slot,
              rollingBackups,
              preRestoreBackups,
            });
          }

          if (action === 'restore') {
            if (body?.confirm !== true) {
              return sendJson(res, 400, {
                success: false,
                error: 'Explicit restore confirmation is required.',
              });
            }
            const rawClasses = Array.isArray(body?.classes) ? body.classes : null;
            if (!rawClasses || rawClasses.length === 0) {
              return sendJson(res, 400, {
                success: false,
                error: 'Backup snapshot must contain at least one valid class record.',
              });
            }
            for (let i = 0; i < rawClasses.length; i++) {
              const item = rawClasses[i];
              if (!item || typeof item !== 'object') {
                return sendJson(res, 400, {
                  success: false,
                  error: `Invalid record at index ${i}.`,
                });
              }
              const dateISO = String(item.dateISO || '').trim();
              const batchName = String(item.batchName || '').trim();
              const startTime = String(item.startTime || '').trim();
              const facultyName = String(item.facultyName || '').trim();
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !batchName || !startTime || !facultyName) {
                return sendJson(res, 400, {
                  success: false,
                  error: `Record #${i + 1} is missing required fields (dateISO, batchName, startTime, facultyName).`,
                });
              }
            }

            const sanitized = rawClasses.map(sanitizeIncomingClass);
            const reason = String(body?.reason || 'Backup Snapshot Restore').trim();
            const result = await repo.restoreFromSnapshot(sanitized, reason, now);
            const [classes, facultyList, batches, rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getAllClasses(true),
              repo.getAllFaculty(),
              repo.getAllBatches(),
              repo.getRollingBackups(),
              repo.getPreRestoreBackups(),
            ]);

            return sendJson(res, 200, {
              success: true,
              restoredCount: result.restoredCount,
              preRestoreBackup: result.preRestoreBackup,
              classes,
              facultyList,
              batches,
              rollingBackups,
              preRestoreBackups,
              availableMonths: getAvailableOwningMonths(
                classes.map(c => c.dateISO),
                now
              ),
            });
          }

          if (action === 'restore-pre') {
            if (body?.confirm !== true) {
              return sendJson(res, 400, {
                success: false,
                error: 'Explicit rollback confirmation is required.',
              });
            }
            const id = String(body?.id || '').trim();
            if (!id) {
              return sendJson(res, 400, {
                success: false,
                error: 'Safety backup id is required.',
              });
            }
            const result = await repo.restoreFromPreRestoreBackup(id, now);
            if (!result) {
              return sendJson(res, 404, {
                success: false,
                error: 'Pre-restore safety backup not found.',
              });
            }
            const [classes, facultyList, batches, rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getAllClasses(true),
              repo.getAllFaculty(),
              repo.getAllBatches(),
              repo.getRollingBackups(),
              repo.getPreRestoreBackups(),
            ]);

            return sendJson(res, 200, {
              success: true,
              restoredCount: result.restoredCount,
              preRestoreBackup: result.preRestoreBackup,
              classes,
              facultyList,
              batches,
              rollingBackups,
              preRestoreBackups,
              availableMonths: getAvailableOwningMonths(
                classes.map(c => c.dateISO),
                now
              ),
            });
          }

          return sendJson(res, 400, { success: false, error: 'Unsupported backup action.' });
        } catch (err: any) {
          return sendJson(res, 500, {
            success: false,
            error: err?.message || 'Backup operation failed.',
          });
        }
      }

      return sendJson(res, 405, { success: false, error: 'Method not allowed' });
    },

    async cronDailyBackup(req: ApiRequest, res: ApiResponse) {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'POST') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }

      const authCheck = verifyCronBearerAuth(req.headers, env);
      if (!authCheck.configured) {
        return sendJson(res, 503, {
          success: false,
          error: 'CRON_SECRET is not configured on the server.',
        });
      }
      if (!authCheck.ok) {
        return sendJson(res, 401, {
          success: false,
          error: 'Unauthorized cron request.',
        });
      }

      const repo = requireRepo(deps, res);
      if (!repo) return;

      try {
        const settings = await repo.getSettings();
        if (!settings.autoRollingBackup) {
          return sendJson(res, 200, {
            success: true,
            skipped: true,
            reason: 'Automated morning rolling backup is disabled in portal settings.',
          });
        }
        const now = getNow();
        const slot = await repo.triggerRollingBackup('Morning Auto-Backup', now);
        return sendJson(res, 200, {
          success: true,
          skipped: false,
          slot: {
            id: slot.id,
            dayName: slot.dayName,
            dateISO: slot.dateISO,
            timestamp: slot.timestamp,
            recordCount: slot.recordCount,
            size: slot.size,
            type: slot.type,
          },
        });
      } catch (err: any) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || 'Scheduled morning backup failed.',
        });
      }
    },

    async aiDailyBrief(req: ApiRequest, res: ApiResponse) {
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        return sendJson(res, 405, { success: false, error: 'Method not allowed' });
      }
      let body: any = {};
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { success: false, error: 'Invalid JSON payload' });
      }
      const result = await generateDailyBriefData(body, env);
      return sendJson(res, 200, result);
    },
  };
}
