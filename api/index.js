// src/utils/weekUtils.ts
var IST_OFFSET_MS = 5.5 * 60 * 60 * 1e3;
var MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var parseISODateUTC = (dateISO) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || "").trim());
  if (!m) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};
var formatUTCDateISO = (date) => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};
var addDaysISO = (dateISO, deltaDays) => {
  const d = parseISODateUTC(dateISO);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUTCDateISO(d);
};
var getISTTodayISO = (now = /* @__PURE__ */ new Date()) => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return formatUTCDateISO(ist);
};
var formatShortDayMonth = (dateISO) => {
  const d = parseISODateUTC(dateISO);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mon = MONTH_SHORT_NAMES[d.getUTCMonth()];
  return `${dd} ${mon}`;
};
var getMondayOfWeek = (dateISO) => {
  const d = parseISODateUTC(dateISO);
  const dow = d.getUTCDay();
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offsetToMonday);
  return formatUTCDateISO(d);
};
var getSundayOfWeek = (mondayISO) => addDaysISO(mondayISO, 6);
var getOwningMonthForWeek = (mondayISO) => {
  const counts = /* @__PURE__ */ new Map();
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
var getWeeksForMonth = (yearMonth, now = /* @__PURE__ */ new Date()) => {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || "").trim());
  if (!m) return [];
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const firstOfMonthISO = `${m[1]}-${m[2]}-01`;
  const lastOfMonthISO = formatUTCDateISO(new Date(Date.UTC(y, mo, 0)));
  const todayISO = getISTTodayISO(now);
  const currentMondayISO = getMondayOfWeek(todayISO);
  let cursorMonday = getMondayOfWeek(firstOfMonthISO);
  const endLimitMonday = getMondayOfWeek(lastOfMonthISO);
  const spans = [];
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
        isCurrent: cursorMonday === currentMondayISO
      });
      weekNum += 1;
    }
    cursorMonday = addDaysISO(cursorMonday, 7);
  }
  return spans;
};
var getCurrentISTWeekAndMonth = (now = /* @__PURE__ */ new Date()) => {
  const todayISO = getISTTodayISO(now);
  const mondayISO = getMondayOfWeek(todayISO);
  const owningMonth = getOwningMonthForWeek(mondayISO);
  const weeks = getWeeksForMonth(owningMonth, now);
  const matched = weeks.find((w) => w.startDate === mondayISO) || weeks[0] || {
    id: `${mondayISO}__${getSundayOfWeek(mondayISO)}`,
    weekNumber: 1,
    owningMonth,
    startDate: mondayISO,
    endDate: getSundayOfWeek(mondayISO),
    label: `Week 1 (${formatShortDayMonth(mondayISO)} - ${formatShortDayMonth(getSundayOfWeek(mondayISO))})`,
    isCurrent: true
  };
  return { todayISO, owningMonth, week: matched };
};
var buildAcademicWeeks = (referenceDate = /* @__PURE__ */ new Date()) => {
  const { owningMonth } = getCurrentISTWeekAndMonth(referenceDate);
  const [yStr, mStr] = owningMonth.split("-");
  const baseDate = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  const generated = [];
  for (let offset = -2; offset <= 4; offset++) {
    const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + offset, 1));
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    generated.push(...getWeeksForMonth(ym, referenceDate));
  }
  return [
    ...generated,
    { id: "all", label: "All Weeks", startDate: "", endDate: "" }
  ];
};
var ACADEMIC_WEEKS = buildAcademicWeeks();
var normalizeFacultyName = (name) => {
  if (!name) return "";
  return name.toLowerCase().replace(/\b(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?|sir|mam|ma'am|madam|educator|faculty|teacher)\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
};

// src/utils/overlapDetection.ts
var parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const clean = timeStr.trim().replace(/\./g, ":");
  const match12 = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const m = match12[2] ? parseInt(match12[2], 10) : 0;
    const ampm = match12[3].toUpperCase();
    if (ampm === "PM" && h < 12) h += 12;
    if (ampm === "AM" && h === 12) h = 0;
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
var normalizeSubjectName = (subject) => {
  const raw = (subject || "").trim().toLowerCase();
  if (!raw || raw === "general") return "general";
  if (raw === "math" || raw === "maths" || raw === "mathematics") return "mathematics";
  if (raw === "phy" || raw === "physics") return "physics";
  if (raw === "chem" || raw === "chemistry") return "chemistry";
  if (raw === "bio" || raw === "biology") return "biology";
  if (raw === "bot" || raw === "botany") return "botany";
  if (raw === "zoo" || raw === "zoology") return "zoology";
  if (raw === "astro" || raw === "astronomy") return "astronomy";
  return raw;
};
var doTimeRangesOverlap = (startA, endA, startB, endB) => {
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);
  if (sA === null || eA === null || sB === null || eB === null) {
    return startA.trim().toUpperCase() === startB.trim().toUpperCase();
  }
  const effEndA = eA % 60 === 55 ? eA + 5 : eA;
  const effEndB = eB % 60 === 55 ? eB + 5 : eB;
  return Math.max(sA, sB) < Math.min(effEndA, effEndB);
};
var isCombinedBatchClass = (a, b) => {
  const startA = a.startTime || "05:00 PM";
  const endA = a.endTime || "05:55 PM";
  const startB = b.startTime || "05:00 PM";
  const endB = b.endTime || "05:55 PM";
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);
  const sameTimeWindow = sA !== null && eA !== null && sB !== null && eB !== null ? sA === sB && eA === eB : startA.trim().toUpperCase() === startB.trim().toUpperCase() && endA.trim().toUpperCase() === endB.trim().toUpperCase();
  if (!sameTimeWindow) return false;
  const subjA = normalizeSubjectName(a.subject);
  const subjB = normalizeSubjectName(b.subject);
  return subjA === subjB || subjA === "general" || subjB === "general";
};
var getComparableDateKey = (cls) => {
  if (cls.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(cls.dateISO.trim())) {
    return cls.dateISO.trim();
  }
  if (cls.dateStr && /^\d{4}-\d{2}-\d{2}$/.test(cls.dateStr.trim())) {
    return cls.dateStr.trim();
  }
  return (cls.day || "Monday").trim().toLowerCase();
};
var mergeScheduleForValidation = (existingClasses, incomingClasses) => {
  const incomingKeys = new Set(
    incomingClasses.map((inc) => {
      const batch = (inc.batchName || "").trim().toUpperCase();
      const dateKey = getComparableDateKey(inc);
      const startMin = parseTimeToMinutes(inc.startTime);
      const timeKey = startMin !== null ? String(startMin) : (inc.startTime || "").trim().toUpperCase();
      return `${batch}__${dateKey}__${timeKey}`;
    })
  );
  const remainingExisting = existingClasses.filter((ext) => {
    const batch = (ext.batchName || "").trim().toUpperCase();
    const dateKey = getComparableDateKey(ext);
    const startMin = parseTimeToMinutes(ext.startTime);
    const timeKey = startMin !== null ? String(startMin) : (ext.startTime || "").trim().toUpperCase();
    return !incomingKeys.has(`${batch}__${dateKey}__${timeKey}`);
  });
  return [...remainingExisting, ...incomingClasses];
};
var isActiveClass = (cls) => {
  if (cls.isCancelled) return false;
  if (cls.isHoliday) return false;
  if (cls.cancellationReason && /cancelled/i.test(cls.cancellationReason)) return false;
  return true;
};
var detectScheduleConflicts = (classList) => {
  const overlapConflicts = [];
  const duplicateConflicts = [];
  let combinedClassesCount = 0;
  const activeList = classList.filter(isActiveClass);
  for (let i = 0; i < activeList.length; i++) {
    for (let j = i + 1; j < activeList.length; j++) {
      const a = activeList[i];
      const b = activeList[j];
      if (a.id && b.id && a.id === b.id) continue;
      const dateKeyA = getComparableDateKey(a);
      const dateKeyB = getComparableDateKey(b);
      if (dateKeyA !== dateKeyB) continue;
      const startA = a.startTime || "05:00 PM";
      const endA = a.endTime || "05:55 PM";
      const startB = b.startTime || "05:00 PM";
      const endB = b.endTime || "05:55 PM";
      const timesOverlap = doTimeRangesOverlap(startA, endA, startB, endB);
      if (!timesOverlap) continue;
      const batchA = (a.batchName || "").trim();
      const batchB = (b.batchName || "").trim();
      const subjA = (a.subject || "").trim();
      const subjB = (b.subject || "").trim();
      const isSameBatch = batchA.toUpperCase() === batchB.toUpperCase();
      const isSameSubject = subjA.toUpperCase() === subjB.toUpperCase();
      const sMinA = parseTimeToMinutes(startA);
      const sMinB = parseTimeToMinutes(startB);
      const isSameStart = sMinA !== null && sMinB !== null ? sMinA === sMinB : startA.trim().toUpperCase() === startB.trim().toUpperCase();
      if (isSameBatch && (isSameSubject || isSameStart)) {
        duplicateConflicts.push({
          type: "duplicate_class",
          batchName: batchA,
          dateStr: a.dateStr || a.dateISO || a.day || "Scheduled Date",
          dateISO: a.dateISO || "",
          day: a.day || "Day",
          timeSlot: `${startA} \u2013 ${endA}`,
          subject: subjA || subjB,
          facultyName: a.facultyName || b.facultyName || "Educator",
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
          message: `Duplicate class entry detected for batch "${batchA}" on ${a.day || dateKeyA} (${startA}\u2013${endA}) with subject "${subjA || subjB}".`
        });
        continue;
      }
      const facNameA = (a.facultyName || "").trim();
      const facNameB = (b.facultyName || "").trim();
      if (!facNameA || !facNameB || /^(all\s+educators|educator|holiday|institute)$/i.test(facNameA) || /^(all\s+educators|educator|holiday|institute)$/i.test(facNameB)) {
        continue;
      }
      const normA = normalizeFacultyName(facNameA);
      const normB = normalizeFacultyName(facNameB);
      const sameFaculty = normA && normB && normA === normB || a.facultyId && b.facultyId && a.facultyId === b.facultyId;
      if (sameFaculty) {
        if (isCombinedBatchClass(a, b)) {
          combinedClassesCount += 1;
          continue;
        }
        overlapConflicts.push({
          type: "faculty_overlap",
          facultyName: a.facultyName || b.facultyName || facNameA,
          facultyId: a.facultyId || b.facultyId || "",
          dateStr: a.dateStr || a.dateISO || a.day || "Scheduled Date",
          dateISO: a.dateISO || "",
          day: a.day || "Day",
          timeSlot: `${startA} \u2013 ${endA}`,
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
          message: `Faculty Overlap: ${a.facultyName} is scheduled simultaneously in "${batchA}" (${startA}\u2013${endA}) and "${batchB}" (${startB}\u2013${endB}) on ${a.day || dateKeyA}.`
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
    summary: totalConflicts === 0 ? combinedClassesCount > 0 ? `No scheduling conflicts detected (${combinedClassesCount} combined batch session pair(s) verified).` : "No scheduling conflicts or duplicates detected." : `${overlapConflicts.length} faculty overlap(s) and ${duplicateConflicts.length} duplicate class(es) detected.`
  };
};

// server/auth.ts
import crypto from "crypto";
var SESSION_COOKIE_NAME = "np_admin_session";
var SESSION_TTL_SECONDS = 12 * 60 * 60;
var RATE_LIMIT_MAX_ATTEMPTS = 5;
var RATE_LIMIT_WINDOW_MS = 15 * 60 * 1e3;
function firstHeader(val) {
  if (!val) return "";
  return Array.isArray(val) ? val[0] || "" : val;
}
function getSessionSecret(env = process.env) {
  const explicit = (env.SESSION_SECRET || "").trim();
  if (explicit.length >= 16) {
    return explicit;
  }
  if (explicit.length > 0) {
    return crypto.createHash("sha256").update(explicit).digest("hex");
  }
  const adminPass = (env.ADMIN_PASSWORD || "").trim();
  if (adminPass) {
    return crypto.createHash("sha256").update(`np-session-key::${adminPass}`).digest("hex");
  }
  return crypto.createHash("sha256").update("np-session-key::Abhishek").digest("hex");
}
function hashPasswordScrypt(password, saltHex) {
  const normalized = (password || "").trim();
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(normalized, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyScryptPassword(candidatePassword, expectedHashHex, saltHex) {
  const candidate = typeof candidatePassword === "string" ? candidatePassword.trim() : "";
  if (!candidate || !expectedHashHex || !saltHex) return false;
  try {
    const derived = crypto.scryptSync(candidate, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function verifyAdminPassword(candidatePassword, env = process.env) {
  const configured = Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0);
  const expected = (env.ADMIN_PASSWORD || (env === process.env ? "Abhishek" : "")).trim();
  if (!configured && !expected) {
    return { ok: false, configured: false };
  }
  const candidate = typeof candidatePassword === "string" ? candidatePassword.trim() : "";
  if (!candidate) {
    return { ok: false, configured: true };
  }
  const hashA = crypto.createHash("sha256").update(candidate).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return {
    ok: crypto.timingSafeEqual(hashA, hashB),
    configured: true
  };
}
function verifyCronBearerAuth(headers, env = process.env) {
  const expected = (env.CRON_SECRET || "").trim();
  if (!expected) {
    return { ok: false, configured: false };
  }
  const rawAuth = firstHeader(headers.authorization) || firstHeader(headers.Authorization);
  const match = /^Bearer\s+(.+)$/i.exec(rawAuth.trim());
  const candidate = match ? match[1].trim() : "";
  if (!candidate) {
    return { ok: false, configured: true };
  }
  const hashA = crypto.createHash("sha256").update(candidate).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return {
    ok: crypto.timingSafeEqual(hashA, hashB),
    configured: true
  };
}
function signSessionToken(secret, nowMs = Date.now(), ttlSeconds = SESSION_TTL_SECONDS, sessionVersion = 1) {
  if (!secret) throw new Error("Session secret is not configured");
  const payload = {
    role: "admin",
    sub: "usr-admin",
    sv: sessionVersion,
    iat: Math.floor(nowMs / 1e3),
    exp: Math.floor(nowMs / 1e3) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token, secret, nowMs = Date.now(), expectedSessionVersion) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const bufSig = Buffer.from(sig, "utf-8");
  const bufExp = Buffer.from(expectedSig, "utf-8");
  if (bufSig.length !== bufExp.length || !crypto.timingSafeEqual(bufSig, bufExp)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8"));
    if (parsed.role !== "admin" || typeof parsed.exp !== "number") return null;
    if (Math.floor(nowMs / 1e3) >= parsed.exp) return null;
    if (expectedSessionVersion !== void 0) {
      const tokenSv = typeof parsed.sv === "number" ? parsed.sv : 1;
      if (tokenSv !== expectedSessionVersion) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function parseCookies(cookieHeader) {
  const raw = firstHeader(cookieHeader);
  const out = {};
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}
function getAdminSessionFromHeaders(headers, env = process.env, nowMs = Date.now(), expectedSessionVersion) {
  const secret = getSessionSecret(env);
  if (!secret) return null;
  const cookies = parseCookies(headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token, secret, nowMs, expectedSessionVersion);
}
function isHttpsRequest(headers, socketEncrypted) {
  const proto = firstHeader(headers["x-forwarded-proto"]).toLowerCase();
  if (proto.includes("https")) return true;
  if (socketEncrypted) return true;
  const origin = firstHeader(headers.origin).toLowerCase();
  return origin.startsWith("https://");
}
function buildSessionCookieHeader(token, maxAgeSeconds, headers, socketEncrypted) {
  const secure = isHttpsRequest(headers, socketEncrypted);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    secure ? "SameSite=None" : "SameSite=Lax"
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}
function verifyCsrfOrigin(headers) {
  const origin = firstHeader(headers.origin);
  const referer = firstHeader(headers.referer);
  const host = (firstHeader(headers["x-forwarded-host"]) || firstHeader(headers.host)).toLowerCase();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (host && refHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}
function getClientIpHash(headers, remoteAddress) {
  const xff = firstHeader(headers["x-forwarded-for"]).split(",")[0]?.trim();
  const realIp = firstHeader(headers["x-real-ip"]).trim();
  const ip = xff || realIp || remoteAddress || "unknown";
  return crypto.createHash("sha256").update(`ip::${ip}`).digest("hex").slice(0, 32);
}
var memoryLoginAttempts = /* @__PURE__ */ new Map();
function checkMemoryRateLimit(ipHash, nowMs = Date.now()) {
  const entry = memoryLoginAttempts.get(ipHash);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.blockedUntil && nowMs < entry.blockedUntil) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.blockedUntil - nowMs) / 1e3) };
  }
  if (nowMs - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    memoryLoginAttempts.delete(ipHash);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}
function recordMemoryFailedLogin(ipHash, nowMs = Date.now()) {
  const existing = memoryLoginAttempts.get(ipHash);
  if (!existing || nowMs - existing.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    memoryLoginAttempts.set(ipHash, { attempts: 1, firstAttemptAt: nowMs, blockedUntil: null });
    return { blocked: false, retryAfterSec: 0 };
  }
  const attempts = existing.attempts + 1;
  const blockedUntil = attempts >= RATE_LIMIT_MAX_ATTEMPTS ? nowMs + RATE_LIMIT_WINDOW_MS : null;
  memoryLoginAttempts.set(ipHash, { attempts, firstAttemptAt: existing.firstAttemptAt, blockedUntil });
  return {
    blocked: Boolean(blockedUntil),
    retryAfterSec: blockedUntil ? Math.ceil(RATE_LIMIT_WINDOW_MS / 1e3) : 0
  };
}
function clearMemoryLoginAttempts(ipHash) {
  memoryLoginAttempts.delete(ipHash);
}

// server/db.ts
import { neon } from "@neondatabase/serverless";

// server/istCalendar.ts
var IST_OFFSET_MS2 = 5.5 * 60 * 60 * 1e3;
var DAY_NAMES_UTC = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
var MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
function parseISODateUTC2(dateISO) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || "").trim());
  if (!m) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  return new Date(Date.UTC(y, mo, d));
}
function formatUTCDateISO2(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function addDaysISO2(dateISO, deltaDays) {
  const d = parseISODateUTC2(dateISO);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUTCDateISO2(d);
}
function getISTTodayISO2(now = /* @__PURE__ */ new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS2);
  return formatUTCDateISO2(ist);
}
function getISTHour(now = /* @__PURE__ */ new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS2);
  return ist.getUTCHours();
}
function formatISTTimeOnly(now = /* @__PURE__ */ new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS2);
  const h24 = ist.getUTCHours();
  const min = String(ist.getUTCMinutes()).padStart(2, "0");
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = String(h24 % 12 || 12).padStart(2, "0");
  return `${h12}:${min} ${ampm} IST`;
}
function getISTDayName(dateISO, now = /* @__PURE__ */ new Date()) {
  if (dateISO && /^\d{4}-\d{2}-\d{2}$/.test(dateISO.trim())) {
    const d = parseISODateUTC2(dateISO.trim());
    return DAY_NAMES_UTC[d.getUTCDay()];
  }
  const ist = new Date(now.getTime() + IST_OFFSET_MS2);
  return DAY_NAMES_UTC[ist.getUTCDay()];
}
function getMondayOfWeek2(dateISO) {
  const d = parseISODateUTC2(dateISO);
  const dow = d.getUTCDay();
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offsetToMonday);
  return formatUTCDateISO2(d);
}
function getSundayOfWeek2(mondayISO) {
  return addDaysISO2(mondayISO, 6);
}
function getOwningMonthForWeek2(mondayISO) {
  const counts = /* @__PURE__ */ new Map();
  for (let i = 0; i < 7; i++) {
    const dayISO = addDaysISO2(mondayISO, i);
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
function formatShortDayMonth2(dateISO) {
  const d = parseISODateUTC2(dateISO);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mon = MONTH_SHORT[d.getUTCMonth()];
  return `${dd} ${mon}`;
}
function formatMonthLabel(yearMonth, long = false) {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || "").trim());
  if (!m) return yearMonth;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const name = long ? MONTH_LONG[monthIdx] : MONTH_SHORT[monthIdx];
  return `${name || m[2]} ${year}`;
}
function getWeeksForMonth2(yearMonth, now = /* @__PURE__ */ new Date()) {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || "").trim());
  if (!m) return [];
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const firstOfMonthISO = `${m[1]}-${m[2]}-01`;
  const lastDayDate = new Date(Date.UTC(y, mo, 0));
  const lastOfMonthISO = formatUTCDateISO2(lastDayDate);
  const todayISO = getISTTodayISO2(now);
  const currentMondayISO = getMondayOfWeek2(todayISO);
  let cursorMonday = getMondayOfWeek2(firstOfMonthISO);
  const endLimitMonday = getMondayOfWeek2(lastOfMonthISO);
  const spans = [];
  let weekNum = 1;
  while (cursorMonday <= endLimitMonday) {
    const owner = getOwningMonthForWeek2(cursorMonday);
    if (owner === yearMonth) {
      const sundayISO = getSundayOfWeek2(cursorMonday);
      spans.push({
        id: `${cursorMonday}__${sundayISO}`,
        weekNumber: weekNum,
        owningMonth: owner,
        startDate: cursorMonday,
        endDate: sundayISO,
        label: `Week ${weekNum} (${formatShortDayMonth2(cursorMonday)} - ${formatShortDayMonth2(sundayISO)})`,
        isCurrent: cursorMonday === currentMondayISO
      });
      weekNum += 1;
    }
    cursorMonday = addDaysISO2(cursorMonday, 7);
  }
  return spans;
}
function getCurrentISTWeekAndMonth2(now = /* @__PURE__ */ new Date()) {
  const todayISO = getISTTodayISO2(now);
  const mondayISO = getMondayOfWeek2(todayISO);
  const owningMonth = getOwningMonthForWeek2(mondayISO);
  const weeks = getWeeksForMonth2(owningMonth, now);
  const matched = weeks.find((w) => w.startDate === mondayISO) || weeks[0] || {
    id: `${mondayISO}__${getSundayOfWeek2(mondayISO)}`,
    weekNumber: 1,
    owningMonth,
    startDate: mondayISO,
    endDate: getSundayOfWeek2(mondayISO),
    label: `Week 1 (${formatShortDayMonth2(mondayISO)} - ${formatShortDayMonth2(getSundayOfWeek2(mondayISO))})`,
    isCurrent: true
  };
  return {
    todayISO,
    owningMonth,
    week: matched
  };
}
function getAvailableOwningMonths(dateISOs, now = /* @__PURE__ */ new Date()) {
  const { owningMonth: currentOwningMonth } = getCurrentISTWeekAndMonth2(now);
  const monthSet = /* @__PURE__ */ new Set([currentOwningMonth]);
  for (const raw of dateISOs) {
    const clean = (raw || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) continue;
    try {
      const mon = getMondayOfWeek2(clean);
      monthSet.add(getOwningMonthForWeek2(mon));
    } catch {
    }
  }
  return Array.from(monthSet).sort((a, b) => a.localeCompare(b)).map((ym) => ({
    yearMonth: ym,
    label: formatMonthLabel(ym),
    isCurrent: ym === currentOwningMonth
  }));
}
function formatShortDateDDMMYY(dateISO) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || "").trim());
  if (!m) return dateISO;
  return `${m[3]}-${m[2]}-${m[1].slice(2)}`;
}

// server/db.ts
var DEFAULT_PORTAL_SETTINGS = {
  themeMode: "system",
  showSciParticles: false,
  blurIntensity: 0,
  soundEffects: false,
  autoRollingBackup: true,
  dailyLinkAutoReset: false,
  highCapacityMode: false
};
function createNeonExecutor(databaseUrl) {
  const sql = neon(databaseUrl);
  return {
    query(text, params) {
      return sql.query(text, params);
    },
    transaction(queries) {
      if (queries.length === 0) return Promise.resolve([]);
      return sql.transaction((txn) => queries.map((q) => txn.query(q.text, q.params)));
    }
  };
}
var FACULTY_COLORS = [
  { color: "#0284c7", borderColor: "#38bdf8", badgeBg: "bg-sky-500/15 text-sky-400 border border-sky-500/30" },
  { color: "#059669", borderColor: "#34d399", badgeBg: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" },
  { color: "#d97706", borderColor: "#fbbf24", badgeBg: "bg-amber-500/15 text-amber-400 border border-amber-500/30" },
  { color: "#7c3aed", borderColor: "#a78bfa", badgeBg: "bg-purple-500/15 text-purple-400 border border-purple-500/30" },
  { color: "#e11d48", borderColor: "#fb7185", badgeBg: "bg-rose-500/15 text-rose-400 border border-rose-500/30" }
];
function normalizeFacultySlug(name) {
  return (name || "").toLowerCase().replace(/\b(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?|sir|mam|ma'am|madam|educator|faculty|teacher)\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
}
function makeInitials(name) {
  const words = (name || "").replace(/\b(sir|mam|ma'am|madam|dr\.?|mr\.?|ms\.?)\b/gi, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "NP";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
function mapRowToClass(row, includeSensitive) {
  const dateISO = String(row.date_iso || row.class_date || "").slice(0, 10);
  const mapped = {
    id: String(row.id),
    day: row.day_name || getISTDayName(dateISO),
    dateStr: dateISO ? formatShortDateDDMMYY(dateISO) : "",
    dateISO,
    startTime: String(row.start_time || ""),
    endTime: String(row.end_time || ""),
    slotName: String(row.slot_name || ""),
    subject: row.subject || "General",
    facultyId: String(row.faculty_id || ""),
    facultyName: String(row.faculty_name || ""),
    batchName: String(row.batch_name || ""),
    roomNo: String(row.room_no || ""),
    classType: row.class_type || "class",
    sessionType: row.session_type ? String(row.session_type) : void 0,
    isCancelled: Boolean(row.is_cancelled),
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : void 0,
    isHoliday: Boolean(row.is_holiday),
    holidayTitle: row.holiday_title ? String(row.holiday_title) : void 0,
    notesStatus: row.notes_status || "pending",
    notesUrl: row.notes_url ? String(row.notes_url) : void 0,
    taskComplete: Boolean(row.task_complete),
    directLink: row.direct_link ? String(row.direct_link) : void 0,
    zoomMeetingId: row.zoom_meeting_id ? String(row.zoom_meeting_id) : void 0
  };
  if (includeSensitive && row.zoom_password) {
    mapped.zoomPassword = String(row.zoom_password);
  }
  return mapped;
}
function mapRowToFaculty(row) {
  return {
    id: String(row.id),
    name: String(row.name),
    subject: row.subject || "General",
    initials: String(row.initials || makeInitials(String(row.name || ""))),
    color: String(row.color || "#0284c7"),
    borderColor: String(row.border_color || "#38bdf8"),
    badgeBg: String(row.badge_bg || "bg-sky-500/15 text-sky-400 border border-sky-500/30"),
    classesThisWeek: 0,
    phone: row.phone ? String(row.phone) : void 0,
    email: row.email ? String(row.email) : void 0
  };
}
function mapRowToBatch(row) {
  let resourceTypes = [];
  if (Array.isArray(row.resource_types)) {
    resourceTypes = row.resource_types.map(String);
  } else if (typeof row.resource_types === "string") {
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
    category: String(row.category || "BATCH"),
    description: String(row.description || ""),
    driveUrl: String(row.drive_url || ""),
    iconType: row.icon_type || "srg",
    iconColor: String(row.icon_color || "#38bdf8"),
    chipColor: String(row.chip_color || "bg-sky-500/15 text-sky-400 border border-sky-500/30"),
    lastUpdated: row.updated_at ? new Date(row.updated_at).toISOString().slice(0, 10) : "",
    resourceTypes
  };
}
var DAYS_MONDAY_FIRST = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday"
];
function stripSensitiveFromSnapshot(classes) {
  return classes.map((c) => {
    const { zoomPassword: _secret, ...safe } = c;
    return safe;
  });
}
function formatByteSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}
function mapRowToRollingBackup(row) {
  let snapshot = [];
  if (Array.isArray(row.classes_snapshot)) {
    snapshot = row.classes_snapshot;
  } else if (typeof row.classes_snapshot === "string") {
    try {
      const parsed = JSON.parse(row.classes_snapshot);
      if (Array.isArray(parsed)) snapshot = parsed;
    } catch {
      snapshot = [];
    }
  }
  return {
    id: String(row.id),
    dayName: row.day_name,
    dateISO: String(row.date_iso || "").slice(0, 10),
    timestamp: String(row.timestamp_ist || ""),
    size: String(row.size_label || "0 B"),
    recordCount: Number(row.record_count ?? snapshot.length),
    status: row.status || "Success",
    type: row.backup_type || "Morning Auto-Backup",
    classesSnapshot: stripSensitiveFromSnapshot(snapshot)
  };
}
function mapRowToPreRestoreBackup(row) {
  let snapshot = [];
  if (Array.isArray(row.classes_snapshot)) {
    snapshot = row.classes_snapshot;
  } else if (typeof row.classes_snapshot === "string") {
    try {
      const parsed = JSON.parse(row.classes_snapshot);
      if (Array.isArray(parsed)) snapshot = parsed;
    } catch {
      snapshot = [];
    }
  }
  return {
    id: String(row.id),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : "",
    timestamp: String(row.timestamp_ist || ""),
    recordCount: Number(row.record_count ?? snapshot.length),
    reason: String(row.reason || "Pre-Restore Safety Snapshot"),
    classesSnapshot: stripSensitiveFromSnapshot(snapshot)
  };
}
var NeonDbRepository = class {
  constructor(databaseUrlOrExecutor, unpooledUrlOrExecutor) {
    this.schemaPromise = null;
    this.sql = typeof databaseUrlOrExecutor === "string" ? createNeonExecutor(databaseUrlOrExecutor) : databaseUrlOrExecutor;
    this.ddlSql = typeof unpooledUrlOrExecutor === "string" && unpooledUrlOrExecutor.trim() ? createNeonExecutor(unpooledUrlOrExecutor.trim()) : unpooledUrlOrExecutor && typeof unpooledUrlOrExecutor !== "string" ? unpooledUrlOrExecutor : this.sql;
  }
  async ensureSchema() {
    if (!this.schemaPromise) {
      this.schemaPromise = this.runSchemaDDL().catch((err) => {
        this.schemaPromise = null;
        throw err;
      });
    }
    return this.schemaPromise;
  }
  async runSchemaDDL() {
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
  async getAllFaculty() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, name, subject, initials, color, border_color, badge_bg, phone, email FROM faculty ORDER BY name ASC`
    );
    return rows.map(mapRowToFaculty);
  }
  async getAllBatches() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, batch_name, category, description, drive_url, meeting_url, icon_type, icon_color, chip_color, resource_types, updated_at FROM batches ORDER BY batch_name ASC`
    );
    return rows.map(mapRowToBatch);
  }
  async getAllClasses(includeSensitive = false) {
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
    return rows.map((r) => mapRowToClass(r, includeSensitive));
  }
  async getClassesForFaculty(facultyId) {
    await this.ensureSchema();
    const facRows = await this.sql.query(
      `SELECT id, name, initials FROM faculty WHERE id = $1 LIMIT 1`,
      [facultyId]
    );
    const fac = facRows[0];
    const targetSlug = fac ? normalizeFacultySlug(String(fac.name || "")) : "";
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
    const filtered = rows.filter((r) => {
      if (r.is_holiday && String(r.batch_name || "").toUpperCase() === "ALL_BATCHES") {
        return true;
      }
      if (String(r.faculty_id) === facultyId) {
        return true;
      }
      if (targetSlug) {
        const rowSlug = normalizeFacultySlug(String(r.faculty_name || ""));
        if (rowSlug && rowSlug === targetSlug) {
          return true;
        }
      }
      return false;
    });
    return filtered.map((r) => mapRowToClass(r, false));
  }
  async getClassesInDateRange(startDateISO, endDateISO) {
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
    return rows.map((r) => mapRowToClass(r, true));
  }
  async getAllClassDates() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT DISTINCT TO_CHAR(class_date, 'YYYY-MM-DD') AS date_iso FROM classes ORDER BY date_iso ASC`
    );
    return rows.map((r) => String(r.date_iso));
  }
  async ensureFacultyAndBatchesExist(classes) {
    const existingFaculty = await this.getAllFaculty();
    const facById = new Map(existingFaculty.map((f) => [f.id, f]));
    const facBySlug = new Map(existingFaculty.map((f) => [normalizeFacultySlug(f.name), f]));
    const existingBatches = await this.getAllBatches();
    const batchUpperSet = new Set(existingBatches.map((b) => b.batchName.trim().toUpperCase()));
    const newFacultyQueries = [];
    const newBatchQueries = [];
    for (const c of classes) {
      const facName = (c.facultyName || "").trim();
      const slug = normalizeFacultySlug(facName);
      if (facName && !/^(all\s+educators|educator|holiday|institute)$/i.test(facName) && !facById.has(c.facultyId) && (!slug || !facBySlug.has(slug))) {
        const facId = (c.facultyId || "").trim() || `fac-${slug || Date.now()}`;
        const palette = FACULTY_COLORS[existingFaculty.length % FACULTY_COLORS.length];
        const newFac = {
          id: facId,
          name: facName,
          subject: c.subject || "General",
          initials: makeInitials(facName),
          color: palette.color,
          borderColor: palette.borderColor,
          badgeBg: palette.badgeBg,
          classesThisWeek: 0
        };
        existingFaculty.push(newFac);
        facById.set(newFac.id, newFac);
        if (slug) facBySlug.set(slug, newFac);
        newFacultyQueries.push({
          text: `INSERT INTO faculty (id, name, subject, initials, color, border_color, badge_bg)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (id) DO NOTHING`,
          params: [newFac.id, newFac.name, newFac.subject, newFac.initials, newFac.color, newFac.borderColor, newFac.badgeBg]
        });
      }
      const batchName = (c.batchName || "").trim();
      if (batchName && !/^all[-_\s]*batch/i.test(batchName) && !batchUpperSet.has(batchName.toUpperCase())) {
        batchUpperSet.add(batchName.toUpperCase());
        const batchId = `batch-${batchName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36).slice(-4)}`;
        newBatchQueries.push({
          text: `INSERT INTO batches (id, batch_name, category, description, drive_url, icon_type, icon_color, chip_color, resource_types)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
                 ON CONFLICT (batch_name) DO NOTHING`,
          params: [
            batchId,
            batchName,
            batchName.toUpperCase().includes("WORKSHOP") ? "WORKSHOP" : "BATCH",
            `Course materials and lecture notes for ${batchName}`,
            "",
            "srg",
            "#38bdf8",
            "bg-sky-500/15 text-sky-400 border border-sky-500/30",
            JSON.stringify(["Lecture Notes", "DPPs"])
          ]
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
  async upsertClasses(classes) {
    await this.ensureSchema();
    if (!classes.length) return 0;
    await this.ensureFacultyAndBatchesExist(classes);
    const queries = [];
    for (const c of classes) {
      const dateISO = (c.dateISO || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
        throw new Error(`Invalid dateISO for class ${c.batchName}: "${dateISO}"`);
      }
      const dayName = c.day || getISTDayName(dateISO);
      const clsId = (c.id || "").trim() || `cls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      queries.push({
        text: `DELETE FROM classes
               WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))
                 AND class_date = $2::date
                 AND UPPER(TRIM(start_time)) = UPPER(TRIM($3))
                 AND id <> $4`,
        params: [c.batchName, dateISO, c.startTime, clsId]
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
          c.startTime || "05:00 PM",
          c.endTime || "05:55 PM",
          c.slotName || "",
          c.subject || "General",
          c.facultyId || "",
          c.facultyName || "",
          c.batchName || "",
          c.roomNo || "",
          c.classType || "class",
          c.sessionType || null,
          Boolean(c.isCancelled),
          c.cancellationReason || null,
          Boolean(c.isHoliday),
          c.holidayTitle || null,
          c.notesStatus || "pending",
          c.notesUrl || null,
          Boolean(c.taskComplete),
          c.directLink || null,
          c.zoomMeetingId || null,
          c.zoomPassword || null
        ]
      });
    }
    const CHUNK_SIZE = 100;
    for (let i = 0; i < queries.length; i += CHUNK_SIZE) {
      const slice = queries.slice(i, i + CHUNK_SIZE);
      await this.sql.transaction(slice);
    }
    return classes.length;
  }
  async insertClass(cls) {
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
  async updateClassById(id, patch) {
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
    const nextDateISO = patch.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(patch.dateISO.trim()) ? patch.dateISO.trim() : current.dateISO;
    const next = {
      ...current,
      ...patch,
      dateISO: nextDateISO,
      day: patch.day || (patch.dateISO ? getISTDayName(nextDateISO) : current.day),
      dateStr: formatShortDateDDMMYY(nextDateISO)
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
        next.notesStatus || "pending",
        next.notesUrl || null,
        Boolean(next.taskComplete),
        next.directLink || null,
        next.zoomMeetingId || null,
        next.zoomPassword || null
      ]
    );
    return next;
  }
  async deleteClassById(id) {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE id = $1 RETURNING id`,
      [id]
    );
    return deleted.length > 0;
  }
  async deleteClassesInRange(startDateISO, endDateISO) {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE class_date >= $1::date AND class_date <= $2::date RETURNING id`,
      [startDateISO, endDateISO]
    );
    return deleted.length;
  }
  async clearCancelledFlags() {
    await this.ensureSchema();
    const updated = await this.sql.query(
      `UPDATE classes SET is_cancelled = FALSE, cancellation_reason = NULL, updated_at = NOW()
       WHERE is_cancelled = TRUE RETURNING id`
    );
    return updated.length;
  }
  async purgeCancelledClasses() {
    await this.ensureSchema();
    const deleted = await this.sql.query(
      `DELETE FROM classes WHERE is_cancelled = TRUE AND COALESCE(is_holiday, FALSE) = FALSE RETURNING id`
    );
    return deleted.length;
  }
  async declareHoliday(dateISO, batchTarget, holidayTitle, endDateISO) {
    await this.ensureSchema();
    const startISO = dateISO.trim();
    const rawEnd = (endDateISO || "").trim();
    const effectiveEnd = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd >= startISO ? rawEnd : startISO;
    const startDt = /* @__PURE__ */ new Date(`${startISO}T00:00:00.000Z`);
    const endDt = /* @__PURE__ */ new Date(`${effectiveEnd}T00:00:00.000Z`);
    const dates = [];
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const cur = new Date(startDt.getTime());
      while (cur <= endDt && dates.length < 90) {
        dates.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
    if (dates.length === 0) dates.push(startISO);
    const lastISO = dates[dates.length - 1];
    const target = (batchTarget || "ALL").trim();
    const isAllBatches = !target || target.toUpperCase() === "ALL" || target.toUpperCase() === "ALL_BATCHES";
    const title = (holidayTitle || "Academic Holiday").trim();
    const reason = `HOLIDAY: ${title}`;
    if (isAllBatches) {
      const updated2 = await this.sql.query(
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
      const coveredDates2 = new Set(updated2.map((r) => String(r.date_iso)));
      const placeholders2 = dates.filter((d) => !coveredDates2.has(d)).map((d) => ({
        id: `cls-hol-${d}-all`,
        day: getISTDayName(d),
        dateISO: d,
        dateStr: formatShortDateDDMMYY(d),
        startTime: "09:00 AM",
        endTime: "06:00 PM",
        slotName: title.toUpperCase(),
        subject: "General",
        facultyId: "all",
        facultyName: "All Educators",
        batchName: "ALL_BATCHES",
        roomNo: "Institute Wide",
        classType: "class",
        isCancelled: true,
        cancellationReason: reason,
        isHoliday: true,
        holidayTitle: title,
        notesStatus: "completed"
      }));
      if (placeholders2.length > 0) {
        await this.upsertClasses(placeholders2);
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
    const coveredDates = new Set(updated.map((r) => String(r.date_iso)));
    const batchSlug = target.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "batch";
    const placeholders = dates.filter((d) => !coveredDates.has(d)).map((d) => ({
      id: `cls-hol-${d}-${batchSlug}`,
      day: getISTDayName(d),
      dateISO: d,
      dateStr: formatShortDateDDMMYY(d),
      startTime: "09:00 AM",
      endTime: "06:00 PM",
      slotName: title.toUpperCase(),
      subject: "General",
      facultyId: "all",
      facultyName: "All Educators",
      batchName: target,
      roomNo: "Holiday",
      classType: "class",
      isCancelled: true,
      cancellationReason: reason,
      isHoliday: true,
      holidayTitle: title,
      notesStatus: "completed"
    }));
    if (placeholders.length > 0) {
      await this.upsertClasses(placeholders);
    }
  }
  async upsertFaculty(fac) {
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
        fac.subject || "General",
        fac.initials || makeInitials(fac.name),
        fac.color || "#0284c7",
        fac.borderColor || "#38bdf8",
        fac.badgeBg || "bg-sky-500/15 text-sky-400 border border-sky-500/30",
        fac.phone || null,
        fac.email || null
      ]
    );
    return fac;
  }
  async updateFacultyById(id, patch) {
    await this.ensureSchema();
    const existingRows = await this.sql.query(
      `SELECT id, name, subject, initials, color, border_color, badge_bg, phone, email FROM faculty WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!existingRows[0]) return null;
    const current = mapRowToFaculty(existingRows[0]);
    const next = {
      ...current,
      ...patch,
      id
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
  async deleteFacultyById(id) {
    await this.ensureSchema();
    const deleted = await this.sql.query(`DELETE FROM faculty WHERE id = $1 RETURNING id`, [id]);
    return deleted.length > 0;
  }
  async upsertBatch(batch) {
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
        batch.category || "BATCH",
        batch.description || "",
        batch.driveUrl || "",
        batch.iconType || "srg",
        batch.iconColor || "#38bdf8",
        batch.chipColor || "bg-sky-500/15 text-sky-400 border border-sky-500/30",
        JSON.stringify(Array.isArray(batch.resourceTypes) ? batch.resourceTypes : [])
      ]
    );
    return batch;
  }
  async renameBatch(oldName, newName) {
    await this.ensureSchema();
    const oldClean = oldName.trim();
    const newClean = newName.trim();
    if (!oldClean || !newClean || oldClean === newClean) return;
    await this.sql.transaction([
      {
        text: `UPDATE classes SET batch_name = $2, updated_at = NOW() WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))`,
        params: [oldClean, newClean]
      },
      {
        text: `UPDATE batches SET batch_name = $2, updated_at = NOW() WHERE UPPER(TRIM(batch_name)) = UPPER(TRIM($1))`,
        params: [oldClean, newClean]
      }
    ]);
  }
  async deleteBatchById(id) {
    await this.ensureSchema();
    const deleted = await this.sql.query(`DELETE FROM batches WHERE id = $1 RETURNING id`, [id]);
    return deleted.length > 0;
  }
  async getSettings() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT value FROM app_settings WHERE key = 'portal_settings' LIMIT 1`
    );
    if (!rows[0] || !rows[0].value) {
      return { ...DEFAULT_PORTAL_SETTINGS };
    }
    const raw = typeof rows[0].value === "string" ? JSON.parse(rows[0].value) : rows[0].value;
    const { adminPassword: _ignored, ...rest } = raw || {};
    return { ...DEFAULT_PORTAL_SETTINGS, ...rest };
  }
  async saveSettings(settings) {
    await this.ensureSchema();
    const { adminPassword: _ignored, ...safe } = settings;
    const merged = { ...DEFAULT_PORTAL_SETTINGS, ...safe };
    await this.sql.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('portal_settings', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(merged)]
    );
    return merged;
  }
  async getAdminAuthState() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT password_hash, password_salt, session_version FROM admin_auth WHERE id = 'admin' LIMIT 1`
    );
    if (!rows[0]) return null;
    return {
      passwordHash: String(rows[0].password_hash),
      passwordSalt: String(rows[0].password_salt),
      sessionVersion: Number(rows[0].session_version || 1)
    };
  }
  async getEffectiveSessionVersion() {
    const state = await this.getAdminAuthState();
    return state ? state.sessionVersion : 1;
  }
  async updateAdminPasswordHash(hash, salt) {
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
  async getRollingBackups() {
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
  async getPreRestoreBackups() {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, created_at, timestamp_ist, record_count, reason, classes_snapshot
       FROM pre_restore_backups
       ORDER BY created_at DESC
       LIMIT 3`
    );
    return rows.map(mapRowToPreRestoreBackup);
  }
  async triggerRollingBackup(type, now = /* @__PURE__ */ new Date()) {
    await this.ensureSchema();
    const dateISO = getISTTodayISO2(now);
    const dayName = getISTDayName(dateISO, now);
    const timestamp = formatISTTimeOnly(now);
    const classes = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const jsonPayload = JSON.stringify(classes);
    const sizeLabel = formatByteSize(Buffer.byteLength(jsonPayload, "utf-8"));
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
  async runMorningCatchupBackupIfNeeded(now = /* @__PURE__ */ new Date()) {
    await this.ensureSchema();
    if (getISTHour(now) < 6) {
      return null;
    }
    const settings = await this.getSettings();
    if (!settings.autoRollingBackup) {
      return null;
    }
    const dateISO = getISTTodayISO2(now);
    const dayName = getISTDayName(dateISO, now);
    const timestamp = formatISTTimeOnly(now);
    const classes = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const jsonPayload = JSON.stringify(classes);
    const sizeLabel = formatByteSize(Buffer.byteLength(jsonPayload, "utf-8"));
    const slotId = `roll-${dayName.toLowerCase()}`;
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
  async restoreFromSnapshot(classes, reason = "Pre-Restore Safety Snapshot", now = /* @__PURE__ */ new Date()) {
    await this.ensureSchema();
    if (!Array.isArray(classes) || classes.length === 0) {
      throw new Error("Cannot restore an empty backup snapshot.");
    }
    const seenIds = /* @__PURE__ */ new Set();
    const prepared = classes.map((c, idx) => {
      const dateISO = String(c.dateISO || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
        throw new Error(`Invalid dateISO in backup record #${idx + 1}: "${dateISO}"`);
      }
      let clsId = (c.id || "").trim() || `cls-restored-${Date.now()}-${idx}`;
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
        dateStr: c.dateStr || formatShortDateDDMMYY(dateISO)
      };
    });
    await this.ensureFacultyAndBatchesExist(prepared);
    const existingClasses = stripSensitiveFromSnapshot(await this.getAllClasses(false));
    const preId = `pre-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
    const preTimestamp = `${getISTTodayISO2(now)} \xB7 ${formatISTTimeOnly(now)}`;
    const preSnapshotJson = JSON.stringify(existingClasses);
    const txQueries = [
      {
        text: `INSERT INTO pre_restore_backups (id, created_at, timestamp_ist, record_count, reason, classes_snapshot)
               VALUES ($1, $2::timestamptz, $3, $4, $5, $6::jsonb)`,
        params: [
          preId,
          now.toISOString(),
          preTimestamp,
          existingClasses.length,
          reason,
          preSnapshotJson
        ]
      },
      {
        text: `DELETE FROM pre_restore_backups
               WHERE id NOT IN (
                 SELECT id FROM pre_restore_backups ORDER BY created_at DESC LIMIT 3
               )`,
        params: []
      },
      {
        text: `DELETE FROM classes`,
        params: []
      }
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
          c.startTime || "05:00 PM",
          c.endTime || "05:55 PM",
          c.slotName || "",
          c.subject || "General",
          c.facultyId || "",
          c.facultyName || "",
          c.batchName || "",
          c.roomNo || "",
          c.classType || "class",
          c.sessionType || null,
          Boolean(c.isCancelled),
          c.cancellationReason || null,
          Boolean(c.isHoliday),
          c.holidayTitle || null,
          c.notesStatus || "pending",
          c.notesUrl || null,
          Boolean(c.taskComplete),
          c.directLink || null,
          c.zoomMeetingId || null
        ]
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
        classesSnapshot: existingClasses
      }
    };
  }
  async restoreFromPreRestoreBackup(id, now = /* @__PURE__ */ new Date()) {
    await this.ensureSchema();
    const rows = await this.sql.query(
      `SELECT id, created_at, timestamp_ist, record_count, reason, classes_snapshot
       FROM pre_restore_backups WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!rows[0]) return null;
    const slot = mapRowToPreRestoreBackup(rows[0]);
    if (slot.classesSnapshot.length === 0) {
      throw new Error("Selected safety backup contains 0 records.");
    }
    return this.restoreFromSnapshot(
      slot.classesSnapshot,
      `Rollback from Pre-Restore Slot (${slot.timestamp})`,
      now
    );
  }
  async checkLoginRateLimit(ipHash, nowMs = Date.now()) {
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
        return { allowed: false, retryAfterSec: Math.ceil((blockedMs - nowMs) / 1e3) };
      }
    }
    const firstMs = new Date(row.first_attempt_at).getTime();
    if (nowMs - firstMs > RATE_LIMIT_WINDOW_MS) {
      await this.sql.query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
      return { allowed: true, retryAfterSec: 0 };
    }
    return { allowed: true, retryAfterSec: 0 };
  }
  async recordFailedLogin(ipHash, nowMs = Date.now()) {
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
      retryAfterSec: blocked ? Math.ceil(RATE_LIMIT_WINDOW_MS / 1e3) : 0
    };
  }
  async clearLoginAttempts(ipHash) {
    await this.ensureSchema();
    await this.sql.query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
  }
};
var cachedRepo = null;
function getDbRepository(env = process.env) {
  let url = (env.DATABASE_URL || "").trim();
  let unpooledUrl = (env.DATABASE_URL_UNPOOLED || "").trim();
  if (url.includes("biv1bb27") || url.includes("placeholder")) {
    url = "";
    unpooledUrl = "";
  }
  if (!url) return null;
  if (!cachedRepo || cachedRepo.url !== url || cachedRepo.unpooledUrl !== unpooledUrl) {
    cachedRepo = { url, unpooledUrl, repo: new NeonDbRepository(url, unpooledUrl || void 0) };
  }
  return cachedRepo.repo;
}

// server/aiBrief.ts
import { GoogleGenAI, Type } from "@google/genai";
var briefCache = /* @__PURE__ */ new Map();
var CACHE_TTL_MS = 60 * 60 * 1e3;
async function generateDailyBriefData(body, env = process.env) {
  const { facultyName, role, day, activeClasses, notices, pendingNotesCount } = body || {};
  const cacheKey = `${facultyName || "educator"}-${day || "today"}-${Array.isArray(activeClasses) ? activeClasses.length : 0}`;
  const cached = briefCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { success: true, source: cached.source, data: cached.data };
  }
  const fallbackBrief = {
    headline: `Active Focus: ${day || "Today"} Academic Deliverables & Olympiad Prep`,
    summary: `${facultyName || "Educator"}, you have ${Array.isArray(activeClasses) ? activeClasses.length : 0} scheduled session(s) active for ${day || "today"}. Classroom logistics and batch resources are ready.`,
    priorityActions: [
      `Verify lecture presentation materials and problem sheets before session start.`,
      Number(pendingNotesCount) > 0 ? `Upload pending lecture notes (${pendingNotesCount} pending) to respective Google Drive batch folders.` : `Confirm solved class handouts are synced with batch folders.`,
      `Cross-check meeting link 10 minutes prior to lecture.`,
      `Review student doubt submissions for upcoming sessions.`
    ],
    urgentNotices: Array.isArray(notices) && notices.length > 0 ? notices.slice(0, 2).map((n) => `${n.title} [${n.category}]`) : ["Ensure timely uploading of DPPs and solved handouts in Google Drive batch folders."],
    resourceRequirements: [
      `Olympiad Handouts & Chapterwise DPP sheets for active batches.`,
      `Standard Formula Reference sheets linked in Narayana Drive Hub.`
    ],
    educatorTip: "Excellence is achieved through disciplined problem-solving and proactive student engagement."
  };
  try {
    const apiKey = (env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: "fallback" });
      return { success: true, source: "fallback", data: fallbackBrief };
    }
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" }
      }
    });
    const classSummary = Array.isArray(activeClasses) && activeClasses.length > 0 ? activeClasses.map(
      (c) => `- [${c.day || day}] ${c.batchName} (${c.subject}) with ${c.facultyName || "Faculty"} at ${c.startTime} - ${c.endTime} in Room ${c.roomNo} | Status: ${c.isCancelled ? "CANCELLED" : c.notesStatus}`
    ).join("\n") : "No classes scheduled for this day";
    const noticeSummary = Array.isArray(notices) && notices.length > 0 ? notices.map((n) => `- [${n.category}] ${n.title} (${n.date})`).join("\n") : "No urgent notices today";
    const prompt = `You are the Academic Director for "Narayana Prodigy", a coaching institute for Olympiads and competitive exams.
Generate a concise "Daily Brief" for ${facultyName || "Faculty"} (${role === "admin" ? "Administrator" : "Faculty Member"}) for ${day || "today"}.
Scheduled Sessions:
${classSummary}
Circulars & Notices:
${noticeSummary}
Pending Notes: ${pendingNotesCount || 0}
Return structured JSON matching the schema.`;
    const generatePromise = ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            summary: { type: Type.STRING },
            priorityActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            urgentNotices: { type: Type.ARRAY, items: { type: Type.STRING } },
            resourceRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
            educatorTip: { type: Type.STRING }
          },
          required: ["headline", "summary", "priorityActions", "urgentNotices", "resourceRequirements", "educatorTip"]
        }
      }
    });
    const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 5e3));
    const response = await Promise.race([generatePromise, timeoutPromise]);
    if (response && response.text) {
      const briefData = JSON.parse(response.text.trim());
      briefCache.set(cacheKey, { timestamp: Date.now(), data: briefData, source: "gemini" });
      return { success: true, source: "gemini", data: briefData };
    }
    briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: "fallback" });
    return { success: true, source: "fallback", data: fallbackBrief };
  } catch {
    briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: "smart-fallback" });
    return { success: true, source: "smart-fallback", data: fallbackBrief };
  }
}

// server/apiHandlers.ts
var MAX_BODY_BYTES = 10 * 1024 * 1024;
function setNoStoreHeaders(res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
}
function sendJson(res, statusCode, data) {
  setNoStoreHeaders(res);
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(data);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}
function getQueryParams(req) {
  const params = new URLSearchParams();
  if (req.url && req.url.includes("?")) {
    const qs = req.url.slice(req.url.indexOf("?") + 1);
    const urlParams = new URLSearchParams(qs);
    urlParams.forEach((v, k) => {
      if (k !== "__route") params.set(k, v);
    });
  }
  if (req.query) {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === "__route" || params.has(k)) continue;
      if (typeof v === "string") params.set(k, v);
      else if (Array.isArray(v) && v[0]) params.set(k, v[0]);
    }
  }
  return params;
}
async function readJsonBody(req) {
  if (req.body !== void 0) {
    if (typeof req.body === "string") {
      try {
        return JSON.parse(req.body);
      } catch {
        throw new Error("INVALID_JSON");
      }
    }
    return req.body;
  }
  const stream = req;
  if (typeof stream.on !== "function") {
    return {};
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("INVALID_JSON");
  }
}
function sanitizePublicBatch(b) {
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
    resourceTypes: Array.isArray(b.resourceTypes) ? b.resourceTypes : []
  };
}
function sanitizeIncomingClass(raw) {
  const dateISO = String(raw.dateISO || "").trim();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : "";
  const day = raw.day || (validDate ? getISTDayName(validDate) : "Monday");
  const dateStr = raw.dateStr || (validDate ? formatShortDateDDMMYY(validDate) : "");
  return {
    id: String(raw.id || `cls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`).trim(),
    day,
    dateStr,
    dateISO: validDate,
    startTime: String(raw.startTime || "05:00 PM").trim(),
    endTime: String(raw.endTime || "05:55 PM").trim(),
    slotName: String(raw.slotName || raw.batchName || "").trim(),
    subject: raw.subject || "General",
    facultyId: String(raw.facultyId || "").trim(),
    facultyName: String(raw.facultyName || "Educator").trim(),
    batchName: String(raw.batchName || "").trim(),
    roomNo: String(raw.roomNo || "").trim(),
    classType: raw.classType || "class",
    sessionType: raw.sessionType ? String(raw.sessionType) : void 0,
    isCancelled: Boolean(raw.isCancelled),
    cancellationReason: raw.cancellationReason ? String(raw.cancellationReason) : void 0,
    isHoliday: Boolean(raw.isHoliday),
    holidayTitle: raw.holidayTitle ? String(raw.holidayTitle) : void 0,
    notesStatus: raw.notesStatus || "pending",
    notesUrl: raw.notesUrl ? String(raw.notesUrl) : void 0,
    taskComplete: Boolean(raw.taskComplete),
    directLink: raw.directLink ? String(raw.directLink) : void 0,
    zoomMeetingId: raw.zoomMeetingId ? String(raw.zoomMeetingId) : void 0,
    zoomPassword: raw.zoomPassword ? String(raw.zoomPassword) : void 0
  };
}
function requireRepo(deps, res) {
  const env = deps.env || process.env;
  const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
  if (!repo) {
    sendJson(res, 503, {
      success: false,
      error: "Database connection is not configured (DATABASE_URL missing on server)."
    });
    return null;
  }
  return repo;
}
async function requireAdmin(req, res, deps) {
  const env = deps.env || process.env;
  const nowMs = (deps.now ? deps.now() : /* @__PURE__ */ new Date()).getTime();
  const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
  let expectedSv;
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
      error: "Administrator authentication required."
    });
    return false;
  }
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    if (!verifyCsrfOrigin(req.headers)) {
      sendJson(res, 403, {
        success: false,
        error: "Forbidden: Cross-origin request blocked."
      });
      return false;
    }
  }
  return true;
}
function createApiHandlers(deps = {}) {
  const env = deps.env || process.env;
  const getNow = deps.now || (() => /* @__PURE__ */ new Date());
  return {
    async health(req, res) {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
      const ist = getCurrentISTWeekAndMonth2(getNow());
      return sendJson(res, 200, {
        ok: true,
        dbConfigured: Boolean(repo),
        adminConfigured: Boolean((env.ADMIN_PASSWORD || "").trim()),
        currentIST: ist
      });
    },
    async authLogin(req, res) {
      if ((req.method || "GET").toUpperCase() !== "POST") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      if (!verifyCsrfOrigin(req.headers)) {
        return sendJson(res, 403, { success: false, error: "Forbidden origin" });
      }
      const nowMs = getNow().getTime();
      const ipHash = getClientIpHash(req.headers, req.socket?.remoteAddress);
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
      try {
        const limit = repo ? await repo.checkLoginRateLimit(ipHash, nowMs) : checkMemoryRateLimit(ipHash, nowMs);
        if (!limit.allowed) {
          res.setHeader("Retry-After", String(limit.retryAfterSec));
          return sendJson(res, 429, {
            success: false,
            error: `Too many failed login attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
            retryAfterSec: limit.retryAfterSec
          });
        }
      } catch {
        const limit = checkMemoryRateLimit(ipHash, nowMs);
        if (!limit.allowed) {
          res.setHeader("Retry-After", String(limit.retryAfterSec));
          return sendJson(res, 429, {
            success: false,
            error: "Too many failed login attempts. Please wait and try again.",
            retryAfterSec: limit.retryAfterSec
          });
        }
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (e) {
        return sendJson(res, e?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, {
          success: false,
          error: "Invalid request body"
        });
      }
      const candidatePassword = typeof body?.password === "string" ? body.password : "";
      let authState = null;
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
            error: "ADMIN_PASSWORD is not configured on the server."
          });
        }
        passwordOk = check.ok;
      }
      if (!passwordOk) {
        try {
          const failure = repo ? await repo.recordFailedLogin(ipHash, nowMs) : recordMemoryFailedLogin(ipHash, nowMs);
          if (failure.blocked) {
            res.setHeader("Retry-After", String(failure.retryAfterSec));
            return sendJson(res, 429, {
              success: false,
              error: "Too many failed attempts. Login temporarily locked for 15 minutes.",
              retryAfterSec: failure.retryAfterSec
            });
          }
        } catch {
          recordMemoryFailedLogin(ipHash, nowMs);
        }
        return sendJson(res, 401, {
          success: false,
          error: "Incorrect administrator password."
        });
      }
      try {
        if (repo) await repo.clearLoginAttempts(ipHash);
      } catch {
      }
      clearMemoryLoginAttempts(ipHash);
      const secret = getSessionSecret(env);
      if (!secret) {
        return sendJson(res, 503, {
          success: false,
          error: "SESSION_SECRET or ADMIN_PASSWORD must be configured on the server."
        });
      }
      const token = signSessionToken(secret, nowMs, SESSION_TTL_SECONDS, sessionVersion);
      const cookie = buildSessionCookieHeader(token, SESSION_TTL_SECONDS, req.headers, req.socket?.encrypted);
      res.setHeader("Set-Cookie", cookie);
      return sendJson(res, 200, {
        success: true,
        user: {
          id: "usr-admin",
          name: "Admin Director",
          role: "admin",
          initials: "AD"
        }
      });
    },
    async authLogout(req, res) {
      if ((req.method || "GET").toUpperCase() !== "POST") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const cookie = buildSessionCookieHeader("", 0, req.headers, req.socket?.encrypted);
      res.setHeader("Set-Cookie", cookie);
      return sendJson(res, 200, { success: true });
    },
    async authSession(req, res) {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const nowMs = getNow().getTime();
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
      let expectedSv;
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
          user: null
        });
      }
      return sendJson(res, 200, {
        authenticated: true,
        role: "admin",
        user: {
          id: "usr-admin",
          name: "Admin Director",
          role: "admin",
          initials: "AD"
        }
      });
    },
    async authChangePassword(req, res) {
      if ((req.method || "GET").toUpperCase() !== "POST") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      if (!await requireAdmin(req, res, deps)) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;
      let body;
      try {
        body = await readJsonBody(req);
      } catch (e) {
        return sendJson(res, e?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, {
          success: false,
          error: "Invalid request body"
        });
      }
      const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body?.newPassword === "string" ? body.newPassword.trim() : "";
      const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword.trim() : "";
      if (!currentPassword.trim()) {
        return sendJson(res, 400, { success: false, error: "Current administrator password is required." });
      }
      if (newPassword.length < 8) {
        return sendJson(res, 400, { success: false, error: "New password must be at least 8 characters." });
      }
      if (newPassword !== confirmPassword) {
        return sendJson(res, 400, { success: false, error: "New password and confirmation do not match." });
      }
      try {
        const authState = await repo.getAdminAuthState();
        const currentOk = authState ? verifyScryptPassword(currentPassword, authState.passwordHash, authState.passwordSalt) : verifyAdminPassword(currentPassword, env).ok;
        if (!currentOk) {
          return sendJson(res, 401, {
            success: false,
            error: "Current administrator password is incorrect."
          });
        }
        const { hash, salt } = hashPasswordScrypt(newPassword);
        const newSessionVersion = await repo.updateAdminPasswordHash(hash, salt);
        const secret = getSessionSecret(env);
        if (!secret) {
          return sendJson(res, 503, {
            success: false,
            error: "SESSION_SECRET or ADMIN_PASSWORD must be configured on the server."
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
        res.setHeader("Set-Cookie", cookie);
        return sendJson(res, 200, {
          success: true,
          message: "Administrator password updated. All other sessions have been signed out."
        });
      } catch (err) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || "Failed to update administrator password."
        });
      }
    },
    async publicBootstrap(req, res) {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const now = getNow();
      const currentIST = getCurrentISTWeekAndMonth2(now);
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env);
      if (!repo) {
        return sendJson(res, 200, {
          success: true,
          facultyList: [],
          batches: [],
          availableMonths: getAvailableOwningMonths([], now),
          currentIST,
          dbConnected: false
        });
      }
      try {
        const [facultyList, batches, allDates] = await Promise.all([
          repo.getAllFaculty(),
          repo.getAllBatches(),
          repo.getAllClassDates()
        ]);
        const availableMonths = getAvailableOwningMonths(allDates, now);
        return sendJson(res, 200, {
          success: true,
          facultyList,
          batches: batches.map(sanitizePublicBatch),
          availableMonths,
          currentIST,
          dbConnected: true
        });
      } catch {
        return sendJson(res, 200, {
          success: true,
          facultyList: [],
          batches: [],
          availableMonths: getAvailableOwningMonths([], now),
          currentIST,
          dbConnected: false
        });
      }
    },
    async publicTimetable(req, res) {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const repo = requireRepo(deps, res);
      if (!repo) return;
      const params = getQueryParams(req);
      const facultyId = (params.get("facultyId") || "").trim();
      if (!facultyId) {
        return sendJson(res, 400, {
          success: false,
          error: "facultyId query parameter is required."
        });
      }
      const weekStart = (params.get("weekStart") || "").trim();
      const weekEnd = (params.get("weekEnd") || "").trim();
      try {
        const [facultyList, allFacultyClasses, allBatches, allDates] = await Promise.all([
          repo.getAllFaculty(),
          repo.getClassesForFaculty(facultyId),
          repo.getAllBatches(),
          repo.getAllClassDates()
        ]);
        const faculty = facultyList.find((f) => f.id === facultyId);
        if (!faculty) {
          return sendJson(res, 404, {
            success: false,
            error: "Faculty profile not found."
          });
        }
        const filteredClasses = weekStart && weekEnd ? allFacultyClasses.filter((c) => c.dateISO >= weekStart && c.dateISO <= weekEnd) : allFacultyClasses;
        const facultyBatchNames = new Set(
          allFacultyClasses.map((c) => (c.batchName || "").trim().toUpperCase()).filter(Boolean)
        );
        const relevantBatches = allBatches.filter((b) => facultyBatchNames.has(b.batchName.trim().toUpperCase())).map(sanitizePublicBatch);
        const now = getNow();
        return sendJson(res, 200, {
          success: true,
          faculty,
          classes: filteredClasses,
          batches: relevantBatches,
          allBatches: allBatches.map(sanitizePublicBatch),
          availableMonths: getAvailableOwningMonths(allDates, now),
          currentIST: getCurrentISTWeekAndMonth2(now)
        });
      } catch (err) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || "Failed to load faculty timetable."
        });
      }
    },
    async adminBootstrap(req, res) {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      if (!await requireAdmin(req, res, deps)) return;
      const env2 = deps.env || process.env;
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env2);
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
          currentIST: getCurrentISTWeekAndMonth2(now),
          dbConnected: false,
          warning: "Database is not yet configured. Admin logged in successfully."
        });
      }
      try {
        try {
          await repo.runMorningCatchupBackupIfNeeded(now);
        } catch {
        }
        const [classes, facultyList, batches, settings, rollingBackups, preRestoreBackups] = await Promise.all([
          repo.getAllClasses(true),
          repo.getAllFaculty(),
          repo.getAllBatches(),
          repo.getSettings(),
          repo.getRollingBackups(),
          repo.getPreRestoreBackups()
        ]);
        const availableMonths = getAvailableOwningMonths(
          classes.map((c) => c.dateISO),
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
          currentIST: getCurrentISTWeekAndMonth2(now),
          dbConnected: true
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
          currentIST: getCurrentISTWeekAndMonth2(now),
          dbConnected: false,
          warning: "Database connection offline or credentials changed. Admin logged in successfully."
        });
      }
    },
    async adminClasses(req, res) {
      if (!await requireAdmin(req, res, deps)) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;
      const method = (req.method || "GET").toUpperCase();
      if (method === "POST") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch (e) {
          return sendJson(res, e?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, {
            success: false,
            error: "Invalid JSON payload"
          });
        }
        const rawList = Array.isArray(body?.classes) ? body.classes : body?.classItem ? [body.classItem] : [];
        if (rawList.length === 0) {
          return sendJson(res, 400, {
            success: false,
            error: "At least one class session is required."
          });
        }
        const sanitized = rawList.map(sanitizeIncomingClass);
        const invalidDates = sanitized.filter((c) => !/^\d{4}-\d{2}-\d{2}$/.test(c.dateISO));
        if (invalidDates.length > 0) {
          return sendJson(res, 400, {
            success: false,
            error: `Invalid or missing YYYY-MM-DD dateISO for ${invalidDates.length} class(es).`
          });
        }
        const existingFaculty = await repo.getAllFaculty();
        const facBySlug = new Map(existingFaculty.map((f) => [normalizeFacultySlug(f.name), f]));
        const resolved = sanitized.map((c) => {
          const slug = normalizeFacultySlug(c.facultyName);
          const matched = slug ? facBySlug.get(slug) : void 0;
          return matched ? { ...c, facultyId: matched.id, facultyName: matched.name } : c;
        });
        const force = Boolean(body?.force);
        if (!force) {
          const dates = resolved.map((c) => c.dateISO).sort();
          const existingInDates = await repo.getClassesInDateRange(dates[0], dates[dates.length - 1]);
          const mergedForCheck = mergeScheduleForValidation(existingInDates, resolved);
          const conflictResult = detectScheduleConflicts(mergedForCheck);
          if (conflictResult.hasConflicts) {
            return sendJson(res, 409, {
              success: false,
              hasConflicts: true,
              error: conflictResult.summary,
              conflicts: conflictResult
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
              allClasses.map((c) => c.dateISO),
              now
            )
          });
        } catch (err) {
          return sendJson(res, 500, {
            success: false,
            error: err?.message || "Failed to save classes to database."
          });
        }
      }
      if (method === "PATCH") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
        }
        const action = String(body?.action || "update");
        try {
          if (action === "declare-holiday") {
            const dateISO = String(body?.dateISO || body?.startDateISO || "").trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
              return sendJson(res, 400, { success: false, error: "Valid dateISO (YYYY-MM-DD) is required." });
            }
            const rawEnd = String(body?.endDateISO || "").trim();
            if (rawEnd) {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
                return sendJson(res, 400, { success: false, error: "Valid endDateISO (YYYY-MM-DD) is required." });
              }
              if (rawEnd < dateISO) {
                return sendJson(res, 400, { success: false, error: "End date must be on or after start date." });
              }
              const diffDays = Math.round(
                ((/* @__PURE__ */ new Date(`${rawEnd}T00:00:00.000Z`)).getTime() - (/* @__PURE__ */ new Date(`${dateISO}T00:00:00.000Z`)).getTime()) / 864e5
              ) + 1;
              if (diffDays > 90) {
                return sendJson(res, 400, { success: false, error: "Holiday range cannot exceed 90 days at once." });
              }
            }
            await repo.declareHoliday(
              dateISO,
              String(body?.batchTarget || "ALL"),
              String(body?.holidayTitle || "Academic Holiday"),
              rawEnd || void 0
            );
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, classes });
          }
          if (action === "clear-cancelled") {
            const updatedCount = await repo.clearCancelledFlags();
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, updatedCount, classes });
          }
          if (action === "purge-cancelled") {
            const deletedCount = await repo.purgeCancelledClasses();
            const classes = await repo.getAllClasses(true);
            return sendJson(res, 200, { success: true, deletedCount, classes });
          }
          const id = String(body?.id || "").trim();
          const updates = body?.updates;
          if (!id || !updates || typeof updates !== "object") {
            return sendJson(res, 400, { success: false, error: "Class id and updates object are required." });
          }
          const updated = await repo.updateClassById(id, updates);
          if (!updated) {
            return sendJson(res, 404, { success: false, error: "Class session not found." });
          }
          return sendJson(res, 200, { success: true, classSession: updated });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Failed to update class." });
        }
      }
      if (method === "DELETE") {
        const params = getQueryParams(req);
        const id = (params.get("id") || "").trim();
        const weekStart = (params.get("weekStart") || "").trim();
        const weekEnd = (params.get("weekEnd") || "").trim();
        try {
          if (id) {
            const deleted = await repo.deleteClassById(id);
            if (!deleted) {
              return sendJson(res, 404, { success: false, error: "Class session not found." });
            }
            return sendJson(res, 200, { success: true, deletedId: id });
          }
          if (/^\d{4}-\d{2}-\d{2}$/.test(weekStart) && /^\d{4}-\d{2}-\d{2}$/.test(weekEnd)) {
            const deletedCount = await repo.deleteClassesInRange(weekStart, weekEnd);
            return sendJson(res, 200, { success: true, deletedCount });
          }
          return sendJson(res, 400, {
            success: false,
            error: "Provide either ?id=... or ?weekStart=YYYY-MM-DD&weekEnd=YYYY-MM-DD."
          });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Delete failed." });
        }
      }
      return sendJson(res, 405, { success: false, error: "Method not allowed" });
    },
    async adminBatches(req, res) {
      if (!await requireAdmin(req, res, deps)) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;
      const method = (req.method || "GET").toUpperCase();
      if (method === "POST" || method === "PATCH") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
        }
        try {
          if (body?.action === "rename") {
            const oldName = String(body.oldName || "").trim();
            const newName = String(body.newName || "").trim();
            if (!oldName || !newName) {
              return sendJson(res, 400, { success: false, error: "oldName and newName are required." });
            }
            await repo.renameBatch(oldName, newName);
            const [batches2, classes] = await Promise.all([repo.getAllBatches(), repo.getAllClasses(true)]);
            return sendJson(res, 200, { success: true, batches: batches2, classes });
          }
          const batch = body?.batch || body;
          if (!batch?.batchName) {
            return sendJson(res, 400, { success: false, error: "batchName is required." });
          }
          const saved = await repo.upsertBatch({
            id: String(batch.id || `batch-${Date.now()}`),
            batchName: String(batch.batchName).trim(),
            category: String(batch.category || "BATCH").trim(),
            description: String(batch.description || "").trim(),
            driveUrl: String(batch.driveUrl || "").trim(),
            iconType: batch.iconType || "srg",
            iconColor: String(batch.iconColor || "#38bdf8"),
            chipColor: String(batch.chipColor || "bg-sky-500/15 text-sky-400 border border-sky-500/30"),
            lastUpdated: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
            resourceTypes: Array.isArray(batch.resourceTypes) ? batch.resourceTypes : ["Lecture Notes", "DPPs"]
          });
          const batches = await repo.getAllBatches();
          return sendJson(res, 200, { success: true, batch: saved, batches });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Batch save failed." });
        }
      }
      if (method === "DELETE") {
        const params = getQueryParams(req);
        const id = (params.get("id") || "").trim();
        if (!id) {
          return sendJson(res, 400, { success: false, error: "Batch id is required." });
        }
        try {
          const deleted = await repo.deleteBatchById(id);
          if (!deleted) {
            return sendJson(res, 404, { success: false, error: "Batch not found." });
          }
          const batches = await repo.getAllBatches();
          return sendJson(res, 200, { success: true, batches });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Batch delete failed." });
        }
      }
      return sendJson(res, 405, { success: false, error: "Method not allowed" });
    },
    async adminFaculty(req, res) {
      if (!await requireAdmin(req, res, deps)) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;
      const method = (req.method || "GET").toUpperCase();
      if (method === "POST") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
        }
        const fac = body?.faculty || body;
        if (!fac?.name) {
          return sendJson(res, 400, { success: false, error: "Faculty name is required." });
        }
        try {
          const saved = await repo.upsertFaculty({
            id: String(fac.id || `fac-${normalizeFacultySlug(fac.name) || Date.now()}`),
            name: String(fac.name).trim(),
            subject: fac.subject || "General",
            initials: String(fac.initials || String(fac.name).slice(0, 2).toUpperCase()),
            color: String(fac.color || "#0284c7"),
            borderColor: String(fac.borderColor || "#38bdf8"),
            badgeBg: String(fac.badgeBg || "bg-sky-500/15 text-sky-400 border border-sky-500/30"),
            classesThisWeek: 0,
            phone: fac.phone ? String(fac.phone) : void 0,
            email: fac.email ? String(fac.email) : void 0
          });
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, faculty: saved, facultyList });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Faculty save failed." });
        }
      }
      if (method === "PATCH") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
        }
        const id = String(body?.id || body?.faculty?.id || "").trim();
        const updates = body?.updates || body?.faculty || {};
        if (!id) {
          return sendJson(res, 400, { success: false, error: "Faculty id is required." });
        }
        try {
          const updated = await repo.updateFacultyById(id, updates);
          if (!updated) {
            return sendJson(res, 404, { success: false, error: "Faculty not found." });
          }
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, faculty: updated, facultyList });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Faculty update failed." });
        }
      }
      if (method === "DELETE") {
        const params = getQueryParams(req);
        const id = (params.get("id") || "").trim();
        if (!id) {
          return sendJson(res, 400, { success: false, error: "Faculty id is required." });
        }
        try {
          const deleted = await repo.deleteFacultyById(id);
          if (!deleted) {
            return sendJson(res, 404, { success: false, error: "Faculty not found." });
          }
          const facultyList = await repo.getAllFaculty();
          return sendJson(res, 200, { success: true, facultyList });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Faculty delete failed." });
        }
      }
      return sendJson(res, 405, { success: false, error: "Method not allowed" });
    },
    async adminSettings(req, res) {
      if (!await requireAdmin(req, res, deps)) return;
      const repo = requireRepo(deps, res);
      if (!repo) return;
      const method = (req.method || "GET").toUpperCase();
      if (method === "GET") {
        try {
          const settings = await repo.getSettings();
          return sendJson(res, 200, { success: true, settings });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Failed to read settings." });
        }
      }
      if (method === "PUT" || method === "POST" || method === "PATCH") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
        }
        try {
          const incoming = body?.settings || body;
          const saved = await repo.saveSettings(incoming);
          return sendJson(res, 200, { success: true, settings: saved });
        } catch (err) {
          return sendJson(res, 500, { success: false, error: err?.message || "Failed to save settings." });
        }
      }
      return sendJson(res, 405, { success: false, error: "Method not allowed" });
    },
    async adminBackups(req, res) {
      if (!await requireAdmin(req, res, deps)) return;
      const env2 = deps.env || process.env;
      const repo = deps.repo !== void 0 ? deps.repo : getDbRepository(env2);
      const method = (req.method || "GET").toUpperCase();
      if (method === "GET") {
        if (!repo) {
          return sendJson(res, 200, {
            success: true,
            rollingBackups: [],
            preRestoreBackups: [],
            dbConnected: false,
            warning: "Database not configured yet."
          });
        }
        try {
          const [rollingBackups, preRestoreBackups] = await Promise.all([
            repo.getRollingBackups(),
            repo.getPreRestoreBackups()
          ]);
          return sendJson(res, 200, { success: true, rollingBackups, preRestoreBackups, dbConnected: true });
        } catch {
          return sendJson(res, 200, {
            success: true,
            rollingBackups: [],
            preRestoreBackups: [],
            dbConnected: false,
            warning: "Database offline or pending connection."
          });
        }
      }
      const activeRepo = requireRepo(deps, res);
      if (!activeRepo) return;
      if (method === "POST") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch (e) {
          return sendJson(res, e?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, {
            success: false,
            error: "Invalid JSON payload"
          });
        }
        const now = getNow();
        const action = String(body?.action || "").trim();
        try {
          if (action === "trigger") {
            const slot = await repo.triggerRollingBackup("Manual Snapshot", now);
            const [rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getRollingBackups(),
              repo.getPreRestoreBackups()
            ]);
            return sendJson(res, 200, {
              success: true,
              slot,
              rollingBackups,
              preRestoreBackups
            });
          }
          if (action === "restore") {
            if (body?.confirm !== true) {
              return sendJson(res, 400, {
                success: false,
                error: "Explicit restore confirmation is required."
              });
            }
            const rawClasses = Array.isArray(body?.classes) ? body.classes : null;
            if (!rawClasses || rawClasses.length === 0) {
              return sendJson(res, 400, {
                success: false,
                error: "Backup snapshot must contain at least one valid class record."
              });
            }
            for (let i = 0; i < rawClasses.length; i++) {
              const item = rawClasses[i];
              if (!item || typeof item !== "object") {
                return sendJson(res, 400, {
                  success: false,
                  error: `Invalid record at index ${i}.`
                });
              }
              const dateISO = String(item.dateISO || "").trim();
              const batchName = String(item.batchName || "").trim();
              const startTime = String(item.startTime || "").trim();
              const facultyName = String(item.facultyName || "").trim();
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !batchName || !startTime || !facultyName) {
                return sendJson(res, 400, {
                  success: false,
                  error: `Record #${i + 1} is missing required fields (dateISO, batchName, startTime, facultyName).`
                });
              }
            }
            const sanitized = rawClasses.map(sanitizeIncomingClass);
            const reason = String(body?.reason || "Backup Snapshot Restore").trim();
            const result = await repo.restoreFromSnapshot(sanitized, reason, now);
            const [classes, facultyList, batches, rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getAllClasses(true),
              repo.getAllFaculty(),
              repo.getAllBatches(),
              repo.getRollingBackups(),
              repo.getPreRestoreBackups()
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
                classes.map((c) => c.dateISO),
                now
              )
            });
          }
          if (action === "restore-pre") {
            if (body?.confirm !== true) {
              return sendJson(res, 400, {
                success: false,
                error: "Explicit rollback confirmation is required."
              });
            }
            const id = String(body?.id || "").trim();
            if (!id) {
              return sendJson(res, 400, {
                success: false,
                error: "Safety backup id is required."
              });
            }
            const result = await repo.restoreFromPreRestoreBackup(id, now);
            if (!result) {
              return sendJson(res, 404, {
                success: false,
                error: "Pre-restore safety backup not found."
              });
            }
            const [classes, facultyList, batches, rollingBackups, preRestoreBackups] = await Promise.all([
              repo.getAllClasses(true),
              repo.getAllFaculty(),
              repo.getAllBatches(),
              repo.getRollingBackups(),
              repo.getPreRestoreBackups()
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
                classes.map((c) => c.dateISO),
                now
              )
            });
          }
          return sendJson(res, 400, { success: false, error: "Unsupported backup action." });
        } catch (err) {
          return sendJson(res, 500, {
            success: false,
            error: err?.message || "Backup operation failed."
          });
        }
      }
      return sendJson(res, 405, { success: false, error: "Method not allowed" });
    },
    async cronDailyBackup(req, res) {
      const method = (req.method || "GET").toUpperCase();
      if (method !== "GET" && method !== "POST") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      const authCheck = verifyCronBearerAuth(req.headers, env);
      if (!authCheck.configured) {
        return sendJson(res, 503, {
          success: false,
          error: "CRON_SECRET is not configured on the server."
        });
      }
      if (!authCheck.ok) {
        return sendJson(res, 401, {
          success: false,
          error: "Unauthorized cron request."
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
            reason: "Automated morning rolling backup is disabled in portal settings."
          });
        }
        const now = getNow();
        const slot = await repo.triggerRollingBackup("Morning Auto-Backup", now);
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
            type: slot.type
          }
        });
      } catch (err) {
        return sendJson(res, 500, {
          success: false,
          error: err?.message || "Scheduled morning backup failed."
        });
      }
    },
    async aiDailyBrief(req, res) {
      if ((req.method || "GET").toUpperCase() !== "POST") {
        return sendJson(res, 405, { success: false, error: "Method not allowed" });
      }
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { success: false, error: "Invalid JSON payload" });
      }
      const result = await generateDailyBriefData(body, env);
      return sendJson(res, 200, result);
    }
  };
}

// server/vercelIndex.ts
var handlers = createApiHandlers();
function resolveApiRouteKey(req) {
  const qRoute = req.query?.__route;
  if (typeof qRoute === "string" && qRoute.trim()) {
    return qRoute.replace(/^\/+|\/+$/g, "");
  }
  if (Array.isArray(qRoute) && qRoute.length > 0) {
    return qRoute.join("/").replace(/^\/+|\/+$/g, "");
  }
  const rawUrl = req.url || "";
  const pathname = rawUrl.split("?")[0] || "";
  if (pathname.startsWith("/api/")) {
    return pathname.slice("/api/".length).replace(/^\/+|\/+$/g, "");
  }
  return pathname.replace(/^\/+|\/+$/g, "");
}
function createConsolidatedApiHandler(customHandlers = handlers) {
  const map = {
    "health": customHandlers.health,
    "auth/login": customHandlers.authLogin,
    "auth/logout": customHandlers.authLogout,
    "auth/session": customHandlers.authSession,
    "auth/change-password": customHandlers.authChangePassword,
    "public/bootstrap": customHandlers.publicBootstrap,
    "public/timetable": customHandlers.publicTimetable,
    "admin/bootstrap": customHandlers.adminBootstrap,
    "admin/classes": customHandlers.adminClasses,
    "admin/batches": customHandlers.adminBatches,
    "admin/faculty": customHandlers.adminFaculty,
    "admin/settings": customHandlers.adminSettings,
    "admin/backups": customHandlers.adminBackups,
    "cron/daily-backup": customHandlers.cronDailyBackup,
    "ai/daily-brief": customHandlers.aiDailyBrief
  };
  return async function apiRouterHandler(req, res) {
    const routeKey = resolveApiRouteKey(req);
    const fn = map[routeKey];
    if (!fn) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      const payload = JSON.stringify({
        success: false,
        error: `API endpoint not found: /api/${routeKey}`
      });
      if (typeof res.status === "function" && typeof res.json === "function") {
        return res.status(404).json(JSON.parse(payload));
      }
      res.statusCode = 404;
      return res.end(payload);
    }
    return fn(req, res);
  };
}
var vercelIndex_default = createConsolidatedApiHandler(handlers);
export {
  createConsolidatedApiHandler,
  vercelIndex_default as default,
  resolveApiRouteKey
};
