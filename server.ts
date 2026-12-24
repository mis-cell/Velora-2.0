import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import helmet from 'helmet';
import { z } from 'zod';
import {
  APP_MODULES,
  BAG_TYPES,
  COMPOSITION_TYPES,
  END_PRODUCTS,
  PERMISSION_ACTIONS,
  QUALITY_FIELD_LABELS,
  buildCodeDescription,
  buildCompositionSignature,
  cmsToInches,
  getLockedFieldsForEndProduct,
  gmsPerMeter,
  gramsToOzs,
  gsmToOzsPerYd,
  isQualityAdmin,
  type BagComposition,
  type BatchComposition,
  type CompositionType,
  type CountComposition,
  type LockableQualityField,
  type FabricComposition,
  type ModuleKey,
  type ModulePermissions,
  type PackingComposition,
  type PermissionAction,
  type PlyComposition,
  type QualityRecord,
  type SliverComposition,
} from './shared/types.ts';
import {
  clearSessionCookie,
  generateOpaqueToken,
  getClientIp,
  getSessionCookieName,
  getUserAgent,
  hashPassword,
  hashSessionToken,
  sanitizeCsvCell,
  setSessionCookie,
  validateCsrfRequest,
  verifyPassword,
} from './server/security.ts';
import { store, type StoredSession, type StoredUser } from './server/store.ts';

dotenv.config();

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authSession?: StoredSession;
  authTokenHash?: string;
}

const PORT = Number(process.env.PORT || 3012);
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    // Keep iframe embedding compatible with AI Studio preview while applying strong security defaults
    frameguard: false,
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
  })
);
app.use(compression());
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

// Restricted CORS (never wildcard with credentials)
const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Background sweep to automatically release expired sessions (every 30s, never extends activity!)
setInterval(() => {
  store.withTransaction(() => {
    store.pruneExpiredSessionsInternal(false);
  }).catch(() => {});
}, 30_000).unref();

// Simple in-memory login IP rate limiter (sliding 5-minute window)
const ipLoginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    ipLoginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

function getValidationError(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
}

function csrfProtect(req: Request, res: Response, next: NextFunction): void {
  if (!validateCsrfRequest(req)) {
    res.status(403).json({ error: 'Invalid request origin or missing security header.' });
    return;
  }
  next();
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const rawToken = req.cookies?.[getSessionCookieName()];
  if (!rawToken || typeof rawToken !== 'string') {
    res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const isPoll = req.query.poll === '1' || req.headers['x-velora-poll'] === '1';

  const result = await store.withTransaction((db) => {
    store.pruneExpiredSessionsInternal(false);
    const session = db.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) {
      return { ok: false as const, code: 'SESSION_EXPIRED', error: 'Your session has expired or was terminated.' };
    }
    const user = db.users.find((u) => u.id === session.userId && !u.isArchived);
    if (!user || user.status !== 'active') {
      db.sessions = db.sessions.filter((s) => s.id !== session.id);
      return { ok: false as const, code: 'ACCOUNT_DISABLED', error: 'This account is inactive or suspended.' };
    }
    if (!isPoll) {
      const nowMs = Date.now();
      const timeoutMs = store.getTimeoutMs();
      session.lastActivityAt = new Date(nowMs).toISOString();
      session.expiresAt = new Date(nowMs + timeoutMs).toISOString();
      return { ok: true as const, user, session, extended: true };
    }
    return { ok: true as const, user, session, extended: false };
  }, !isPoll);

  if (!result.ok) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: result.error, code: result.code });
    return;
  }

  if (result.extended) {
    setSessionCookie(req, res, rawToken, store.getTimeoutMs() / 1000);
  }

  req.authUser = result.user;
  req.authSession = result.session;
  req.authTokenHash = tokenHash;
  next();
}

function requirePermission(moduleKey: ModuleKey, action: PermissionAction) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!store.hasPermission(req.authUser, moduleKey, action)) {
      res.status(403).json({
        error: `Access denied. Required permission: ${moduleKey}.${action}`,
        code: 'FORBIDDEN',
      });
      return;
    }
    next();
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'velora-2.0',
    storageMode: store.getStorageMode(),
    databaseTarget: store.getSnapshot().settings.databaseTargetName,
    timestamp: new Date().toISOString(),
  });
});

// ======================== AUTHENTICATION ========================

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const needsSetup = !store.hasActiveUsers();
  res.json({
    needsSetup,
    organizationName: store.getSnapshot().settings.organizationName,
    sessionTimeoutMinutes: store.getSnapshot().settings.sessionTimeoutMinutes,
  });
});

const setupAdminSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, underscores, or hyphens'),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/setup-admin', csrfProtect, async (req, res) => {
  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }

  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  const rawToken = generateOpaqueToken();
  const tokenHash = hashSessionToken(rawToken);

  const result = await store.withTransaction((db) => {
    if (db.users.some((u) => !u.isArchived)) {
      return { ok: false as const, status: 409, error: 'Initial administrator account has already been configured.' };
    }
    const now = new Date();
    const timeoutMs = store.getTimeoutMs();
    const username = parsed.data.username.toLowerCase();
    const user: StoredUser = {
      id: crypto.randomUUID(),
      username,
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      department: 'Executive Administration',
      passwordHash: hashPassword(parsed.data.password),
      status: 'active',
      roleIds: ['role-super-admin'],
      permissionOverrides: {},
      lastLoginAt: now.toISOString(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      isArchived: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    db.users.push(user);

    const session: StoredSession = {
      id: crypto.randomUUID(),
      tokenHash,
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      ipAddress: ip,
      userAgent: ua,
      createdAt: now.toISOString(),
      lastActivityAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + timeoutMs).toISOString(),
    };
    db.sessions.push(session);
    store.appendLoginHistoryInternal(user.id, user.username, 'SUCCESS', ip, ua, 'Initial administrator setup and sign-in');
    store.appendAuditInternal(user.id, user.username, 'users_roles', 'BOOTSTRAP_ADMIN', user.username, 'Claimed initial Super Administrator account', ip);

    return { ok: true as const, user, session };
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  setSessionCookie(req, res, rawToken, store.getTimeoutMs() / 1000);
  res.status(201).json({
    user: store.toSafeUser(result.user),
    session: store.toSessionInfo(result.session, result.session.id),
    timeoutMinutes: store.getSnapshot().settings.sessionTimeoutMinutes,
    warningMinutes: store.getSnapshot().settings.sessionWarningMinutes,
  });
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', csrfProtect, async (req, res) => {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  if (!checkIpRateLimit(ip)) {
    res.status(429).json({ error: 'Too many login attempts from this address. Please wait 5 minutes.' });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter both username and password.' });
    return;
  }

  const username = parsed.data.username.toLowerCase();
  const rawToken = generateOpaqueToken();
  const tokenHash = hashSessionToken(rawToken);
  const existingCookie = req.cookies?.[getSessionCookieName()];
  const existingCookieHash = typeof existingCookie === 'string' && existingCookie ? hashSessionToken(existingCookie) : null;

  const outcome = await store.withTransaction((db) => {
    store.pruneExpiredSessionsInternal(false);
    const now = new Date();
    const nowMs = now.getTime();
    const user = db.users.find((u) => u.username.toLowerCase() === username && !u.isArchived);

    if (!user) {
      store.appendLoginHistoryInternal(null, username, 'FAILED', ip, ua, 'Account not found');
      store.appendAuditInternal(null, username, 'auth', 'LOGIN_FAILED', username, 'Invalid username attempted', ip);
      return { ok: false as const, status: 401, error: 'Invalid username or password.' };
    }

    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > nowMs) {
      store.appendLoginHistoryInternal(user.id, user.username, 'LOCKED', ip, ua, 'Account temporarily locked after failed attempts');
      return { ok: false as const, status: 423, error: 'Account temporarily locked due to repeated failed attempts. Try again later.' };
    }

    if (user.status !== 'active') {
      store.appendLoginHistoryInternal(user.id, user.username, 'FAILED', ip, ua, `Account status is ${user.status}`);
      return { ok: false as const, status: 403, error: 'This account is inactive or suspended. Contact your administrator.' };
    }

    const passwordValid = verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordValid) {
      user.failedLoginAttempts += 1;
      const maxAttempts = db.settings.maxFailedLoginAttempts || 5;
      if (user.failedLoginAttempts >= maxAttempts) {
        const lockMins = db.settings.lockoutDurationMinutes || 5;
        user.lockedUntil = new Date(nowMs + lockMins * 60 * 1000).toISOString();
        store.appendLoginHistoryInternal(user.id, user.username, 'LOCKED', ip, ua, `Locked after ${maxAttempts} failed attempts`);
        store.appendAuditInternal(user.id, user.username, 'auth', 'ACCOUNT_LOCKOUT', user.username, `Locked for ${lockMins} minutes`, ip);
      } else {
        store.appendLoginHistoryInternal(user.id, user.username, 'FAILED', ip, ua, 'Invalid password');
        store.appendAuditInternal(user.id, user.username, 'auth', 'LOGIN_FAILED', user.username, 'Incorrect password', ip);
      }
      return { ok: false as const, status: 401, error: 'Invalid username or password.' };
    }

    // Strict Single Active Session Policy (atomic inside mutex transaction!)
    const activeSession = db.sessions.find((s) => s.userId === user.id);
    if (activeSession) {
      // Allow only if the exact same browser session cookie already owns this active session
      if (existingCookieHash && activeSession.tokenHash === existingCookieHash) {
        const timeoutMs = store.getTimeoutMs();
        activeSession.lastActivityAt = now.toISOString();
        activeSession.expiresAt = new Date(nowMs + timeoutMs).toISOString();
        user.failedLoginAttempts = 0;
        user.lockedUntil = null;
        return { ok: true as const, user, session: activeSession, reusedCookie: true };
      }
      store.appendLoginHistoryInternal(user.id, user.username, 'DUPLICATE_BLOCKED', ip, ua, 'Blocked simultaneous login while another session is active');
      store.appendAuditInternal(user.id, user.username, 'sessions', 'DUPLICATE_LOGIN_ATTEMPT', user.username, 'Attempted login while already signed in elsewhere', ip);
      return {
        ok: false as const,
        status: 409,
        code: 'ALREADY_LOGGED_IN',
        error: 'This account is already logged in on another browser or device. Log out of the existing session or wait for the 15-minute inactivity timeout.',
      };
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.lastLoginAt = now.toISOString();

    const timeoutMs = store.getTimeoutMs();
    const session: StoredSession = {
      id: crypto.randomUUID(),
      tokenHash,
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      ipAddress: ip,
      userAgent: ua,
      createdAt: now.toISOString(),
      lastActivityAt: now.toISOString(),
      expiresAt: new Date(nowMs + timeoutMs).toISOString(),
    };
    db.sessions.push(session);
    store.appendLoginHistoryInternal(user.id, user.username, 'SUCCESS', ip, ua, 'Authenticated successfully');
    store.appendAuditInternal(user.id, user.username, 'auth', 'LOGIN_SUCCESS', user.username, 'User signed in with single active session', ip);

    return { ok: true as const, user, session, reusedCookie: false };
  });

  if (!outcome.ok) {
    res.status(outcome.status).json({ error: outcome.error, code: outcome.code });
    return;
  }

  if (!outcome.reusedCookie) {
    setSessionCookie(req, res, rawToken, store.getTimeoutMs() / 1000);
  }

  res.json({
    user: store.toSafeUser(outcome.user),
    session: store.toSessionInfo(outcome.session, outcome.session.id),
    timeoutMinutes: store.getSnapshot().settings.sessionTimeoutMinutes,
    warningMinutes: store.getSnapshot().settings.sessionWarningMinutes,
  });
});

app.post('/api/auth/logout', csrfProtect, async (req: AuthedRequest, res) => {
  const rawToken = req.cookies?.[getSessionCookieName()];
  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  if (typeof rawToken === 'string' && rawToken) {
    const tokenHash = hashSessionToken(rawToken);
    await store.withTransaction((db) => {
      const idx = db.sessions.findIndex((s) => s.tokenHash === tokenHash);
      if (idx !== -1) {
        const s = db.sessions[idx];
        db.sessions.splice(idx, 1);
        store.appendLoginHistoryInternal(s.userId, s.username, 'LOGOUT', ip, ua, 'User logged out');
        store.appendAuditInternal(s.userId, s.username, 'auth', 'LOGOUT', s.username, 'Session closed by user', ip);
      }
    });
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const settings = store.getSnapshot().settings;
  res.json({
    user: store.toSafeUser(req.authUser!),
    session: store.toSessionInfo(req.authSession!, req.authSession!.id),
    timeoutMinutes: settings.sessionTimeoutMinutes,
    warningMinutes: settings.sessionWarningMinutes,
    serverNow: new Date().toISOString(),
  });
});

app.post('/api/auth/heartbeat', csrfProtect, requireAuth, (req: AuthedRequest, res) => {
  // requireAuth already extended lastActivityAt because poll !== 1
  res.json({
    ok: true,
    session: store.toSessionInfo(req.authSession!, req.authSession!.id),
    serverNow: new Date().toISOString(),
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

app.post('/api/auth/change-password', csrfProtect, requireAuth, async (req: AuthedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const ip = getClientIp(req);
  const result = await store.withTransaction((db) => {
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) return { ok: false as const, status: 404, error: 'User not found.' };
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return { ok: false as const, status: 400, error: 'Current password is incorrect.' };
    }
    user.passwordHash = hashPassword(parsed.data.newPassword);
    user.updatedAt = new Date().toISOString();
    store.appendAuditInternal(user.id, user.username, 'auth', 'PASSWORD_CHANGED', user.username, 'User updated their account password', ip);
    return { ok: true as const };
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

// ======================== DASHBOARD ========================

app.get('/api/dashboard', requireAuth, requirePermission('dashboard', 'access'), (req: AuthedRequest, res) => {
  const db = store.getSnapshot();
  store.pruneExpiredSessionsInternal(false);
  const compositionSummary = store.getCompositionSummary();
  const pendingQualities = db.qualities.filter((q) => q.status === 'Pending');
  const approvedCount = db.qualities.filter((q) => q.status === 'Approved').length;
  const rejectedCount = db.qualities.filter((q) => q.status === 'Rejected').length;

  const endProductBreakdown: Record<string, number> = {};
  for (const q of db.qualities) {
    endProductBreakdown[q.endProduct] = (endProductBreakdown[q.endProduct] || 0) + 1;
  }

  const canViewAudit = store.hasPermission(req.authUser!, 'audit_logs', 'read');
  const canViewSessions = store.hasPermission(req.authUser!, 'sessions', 'read');

  res.json({
    metrics: {
      totalQualities: db.qualities.length,
      approvedQualities: approvedCount,
      pendingQualities: pendingQualities.length,
      rejectedQualities: rejectedCount,
      totalCompositions: compositionSummary.reduce((acc, i) => acc + i.total, 0),
      activeCompositions: compositionSummary.reduce((acc, i) => acc + i.active, 0),
      activeUsers: db.users.filter((u) => !u.isArchived && u.status === 'active').length,
      activeSessions: canViewSessions ? db.sessions.length : undefined,
    },
    compositionSummary,
    pendingQueue: pendingQualities.slice(0, 8),
    endProductBreakdown: Object.entries(endProductBreakdown)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    recentActivity: canViewAudit ? db.auditLogs.slice(0, 10) : [],
    organizationName: db.settings.organizationName,
    plantLocation: db.settings.plantLocation,
  });
});

// ======================== COMPOSITION MASTERS (ALL 12) ========================

const packingSchema = z.object({
  quantity: z.coerce.number().min(0),
  uom: z.string().trim().min(1).max(30),
  type: z.string().trim().min(1).max(40),
  packageForm: z.string().trim().min(1).max(40),
});

const countSchema = z.object({
  count: z.coerce.number().positive(),
  numberOfPly: z.union([z.coerce.number().int().positive(), z.null(), z.literal('')]).optional(),
});

const nullableNum = z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().nullable());

const fabricSchema = z.object({
  quality: z.string().trim().min(1).max(60),
  noOfThreads: nullableNum.optional(),
  cgsWidth: nullableNum.optional(),
  cgsEnds: nullableNum.optional(),
  cgsPicks: nullableNum.optional(),
  cgsGsm: nullableNum.optional(),
  cgsGmsMtr: nullableNum.optional(),
  fpsWidth: nullableNum.optional(),
  fpsEnds: nullableNum.optional(),
  fpsPicks: nullableNum.optional(),
  fpsOzsYd: nullableNum.optional(),
  weightOz: nullableNum.optional(),
  lengthInch: nullableNum.optional(),
  warpPct: nullableNum.optional(),
  weftPct: nullableNum.optional(),
});

const sliverSchema = z.object({
  count: z.coerce.number().positive(),
  sliverWeightLbs: z.coerce.number().positive(),
});

const plySchema = z.object({
  count: z.coerce.number().positive(),
  ply: z.coerce.number().int().positive(),
});

const batchSchema = z.object({
  count: z.coerce.number().positive(),
  batchName: z.string().trim().min(1).max(80),
  items: z
    .array(
      z.object({
        batch: z.string().trim().min(1).max(80),
        percentage: z.coerce.number().positive().max(100),
        juteReqd: z.coerce.number().min(0),
      })
    )
    .min(1, 'Add at least one batch row to the list.'),
});

const bagSchema = z.object({
  bagType: z.enum(BAG_TYPES),
  cgsLengthCms: z.coerce.number().positive(),
  cgsWidth1Cms: z.coerce.number().positive(),
  cgsWidth2Cms: nullableNum.optional(),
  gmsPerBag: z.coerce.number().positive(),
  fpsLengthInch: nullableNum.optional(),
  fpsWidth1Inch: nullableNum.optional(),
  fpsWidth2Inch: nullableNum.optional(),
  ozsPerBag: nullableNum.optional(),
});

function isCompositionType(val: string): val is CompositionType {
  return (COMPOSITION_TYPES as readonly string[]).includes(val);
}

app.get('/api/compositions/summary', requireAuth, requirePermission('composition', 'read'), (_req, res) => {
  res.json({ summary: store.getCompositionSummary() });
});

app.get('/api/compositions/:type', requireAuth, requirePermission('composition', 'read'), (req, res) => {
  const type = req.params.type;
  if (!isCompositionType(type)) {
    res.status(400).json({ error: 'Unknown composition type.' });
    return;
  }
  const search = String(req.query.search || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'all');
  const list = store.getSnapshot().compositions[type] as unknown as Array<Record<string, unknown>>;

  const filtered = list.filter((row) => {
    if (statusFilter === 'active' && !row.isActive) return false;
    if (statusFilter === 'inactive' && row.isActive) return false;
    if (!search) return true;
    return JSON.stringify(row).toLowerCase().includes(search);
  });

  const sorted = [...filtered].sort((a, b) => Number(a.codeNo) - Number(b.codeNo));
  res.json({
    type,
    nextCode: store.getNextCompositionCode(type),
    total: list.length,
    active: list.filter((i) => i.isActive).length,
    records: sorted,
  });
});

function buildCompositionPayload(type: CompositionType, body: unknown) {
  if (type === 'packing') return packingSchema.safeParse(body);
  if (type === 'count_warp' || type === 'count_weft') return countSchema.safeParse(body);
  if (type === 'fabric') return fabricSchema.safeParse(body);
  if (
    type === 'finisher_drawing_warp' ||
    type === 'finisher_drawing_weft' ||
    type === 'finisher_card_warp' ||
    type === 'finisher_card_weft'
  ) {
    return sliverSchema.safeParse(body);
  }
  if (type === 'ply') return plySchema.safeParse(body);
  if (type === 'batch_warp' || type === 'batch_weft') return batchSchema.safeParse(body);
  return bagSchema.safeParse(body);
}

app.post('/api/compositions/:type', csrfProtect, requireAuth, requirePermission('composition', 'create'), async (req: AuthedRequest, res) => {
  const type = req.params.type;
  if (!isCompositionType(type)) {
    res.status(400).json({ error: 'Unknown composition type.' });
    return;
  }
  const parsed = buildCompositionPayload(type, req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }

  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const created = await store.withTransaction((db) => {
    const codeNo = store.getNextCompositionCode(type);
    const base = {
      id: crypto.randomUUID(),
      codeNo,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      updatedBy: actor,
    };

    let record:
      | PackingComposition
      | CountComposition
      | FabricComposition
      | SliverComposition
      | PlyComposition
      | BatchComposition
      | BagComposition;

    if (type === 'packing') {
      const d = parsed.data as z.infer<typeof packingSchema>;
      record = { ...base, ...d };
      db.compositions.packing.push(record);
    } else if (type === 'count_warp' || type === 'count_weft') {
      const d = parsed.data as z.infer<typeof countSchema>;
      record = { ...base, count: d.count, numberOfPly: d.numberOfPly === '' || d.numberOfPly == null ? null : Number(d.numberOfPly) };
      db.compositions[type].push(record);
    } else if (type === 'fabric') {
      const d = parsed.data as z.infer<typeof fabricSchema>;
      const gsm = d.cgsGsm ?? null;
      const widthCm = d.cgsWidth ?? null;
      record = {
        ...base,
        quality: d.quality,
        noOfThreads: d.noOfThreads ?? null,
        cgsWidth: widthCm,
        cgsEnds: d.cgsEnds ?? null,
        cgsPicks: d.cgsPicks ?? null,
        cgsGsm: gsm,
        cgsGmsMtr: d.cgsGmsMtr ?? (gsm && widthCm ? gmsPerMeter(gsm, widthCm) : null),
        fpsWidth: d.fpsWidth ?? (widthCm ? cmsToInches(widthCm) : null),
        fpsEnds: d.fpsEnds ?? null,
        fpsPicks: d.fpsPicks ?? null,
        fpsOzsYd: d.fpsOzsYd ?? (gsm && widthCm ? gsmToOzsPerYd(gsm, widthCm) : null),
        weightOz: d.weightOz ?? null,
        lengthInch: d.lengthInch ?? null,
        warpPct: d.warpPct ?? null,
        weftPct: d.weftPct ?? null,
      };
      db.compositions.fabric.push(record);
    } else if (type === 'ply') {
      const d = parsed.data as z.infer<typeof plySchema>;
      record = { ...base, count: d.count, ply: d.ply };
      db.compositions.ply.push(record);
    } else if (type === 'batch_warp' || type === 'batch_weft') {
      const d = parsed.data as z.infer<typeof batchSchema>;
      const totalPercentage = Number(d.items.reduce((s, i) => s + i.percentage, 0).toFixed(2));
      const totalJuteReqd = Number(d.items.reduce((s, i) => s + i.juteReqd, 0).toFixed(2));
      record = { ...base, count: d.count, batchName: d.batchName, items: d.items, totalPercentage, totalJuteReqd };
      db.compositions[type].push(record);
    } else if (type === 'bag') {
      const d = parsed.data as z.infer<typeof bagSchema>;
      const w2 = d.cgsWidth2Cms ?? null;
      record = {
        ...base,
        bagType: d.bagType,
        cgsLengthCms: d.cgsLengthCms,
        cgsWidth1Cms: d.cgsWidth1Cms,
        cgsWidth2Cms: w2,
        gmsPerBag: d.gmsPerBag,
        fpsLengthInch: d.fpsLengthInch ?? cmsToInches(d.cgsLengthCms),
        fpsWidth1Inch: d.fpsWidth1Inch ?? cmsToInches(d.cgsWidth1Cms),
        fpsWidth2Inch: w2 ? (d.fpsWidth2Inch ?? cmsToInches(w2)) : null,
        ozsPerBag: d.ozsPerBag ?? gramsToOzs(d.gmsPerBag),
      };
      db.compositions.bag.push(record);
    } else {
      const d = parsed.data as z.infer<typeof sliverSchema>;
      record = { ...base, count: d.count, sliverWeightLbs: d.sliverWeightLbs };
      db.compositions[type].push(record);
    }

    store.appendAuditInternal(req.authUser!.id, actor, 'composition', 'CREATE', `${type}:${record.codeNo}`, `Created ${type} code ${record.codeNo}`, ip);
    return record;
  });

  res.status(201).json({ record: created });
});

app.put('/api/compositions/:type/:id', csrfProtect, requireAuth, requirePermission('composition', 'edit'), async (req: AuthedRequest, res) => {
  const { type, id } = req.params;
  if (!isCompositionType(type)) {
    res.status(400).json({ error: 'Unknown composition type.' });
    return;
  }
  const parsed = buildCompositionPayload(type, req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }

  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const updated = await store.withTransaction((db) => {
    const list = db.compositions[type] as unknown as Array<Record<string, unknown> & { id: string; codeNo: number; updatedAt: string; updatedBy: string }>;
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) return null;
    const prev = list[idx];

    if (type === 'batch_warp' || type === 'batch_weft') {
      const d = parsed.data as z.infer<typeof batchSchema>;
      const totalPercentage = Number(d.items.reduce((s, i) => s + i.percentage, 0).toFixed(2));
      const totalJuteReqd = Number(d.items.reduce((s, i) => s + i.juteReqd, 0).toFixed(2));
      list[idx] = { ...prev, ...d, totalPercentage, totalJuteReqd, updatedAt: now, updatedBy: actor };
    } else if (type === 'bag') {
      const d = parsed.data as z.infer<typeof bagSchema>;
      const w2 = d.cgsWidth2Cms ?? null;
      list[idx] = {
        ...prev,
        ...d,
        cgsWidth2Cms: w2,
        fpsLengthInch: d.fpsLengthInch ?? cmsToInches(d.cgsLengthCms),
        fpsWidth1Inch: d.fpsWidth1Inch ?? cmsToInches(d.cgsWidth1Cms),
        fpsWidth2Inch: w2 ? (d.fpsWidth2Inch ?? cmsToInches(w2)) : null,
        ozsPerBag: d.ozsPerBag ?? gramsToOzs(d.gmsPerBag),
        updatedAt: now,
        updatedBy: actor,
      };
    } else {
      list[idx] = { ...prev, ...(parsed.data as Record<string, unknown>), updatedAt: now, updatedBy: actor };
    }

    store.appendAuditInternal(req.authUser!.id, actor, 'composition', 'UPDATE', `${type}:${prev.codeNo}`, `Updated ${type} code ${prev.codeNo}`, ip);
    return list[idx];
  });

  if (!updated) {
    res.status(404).json({ error: 'Composition record not found.' });
    return;
  }
  res.json({ record: updated });
});

app.patch('/api/compositions/:type/:id/toggle', csrfProtect, requireAuth, requirePermission('composition', 'edit'), async (req: AuthedRequest, res) => {
  const { type, id } = req.params;
  if (!isCompositionType(type)) {
    res.status(400).json({ error: 'Unknown composition type.' });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const updated = await store.withTransaction((db) => {
    const list = db.compositions[type] as Array<{ id: string; codeNo: number; isActive: boolean; updatedAt: string; updatedBy: string }>;
    const rec = list.find((i) => i.id === id);
    if (!rec) return null;
    rec.isActive = !rec.isActive;
    rec.updatedAt = new Date().toISOString();
    rec.updatedBy = actor;
    store.appendAuditInternal(
      req.authUser!.id,
      actor,
      'composition',
      rec.isActive ? 'ACTIVATE' : 'DEACTIVATE',
      `${type}:${rec.codeNo}`,
      `${rec.isActive ? 'Activated' : 'Deactivated'} ${type} code ${rec.codeNo}`,
      ip
    );
    return rec;
  });
  if (!updated) {
    res.status(404).json({ error: 'Composition record not found.' });
    return;
  }
  res.json({ record: updated });
});

app.delete('/api/compositions/:type/:id', csrfProtect, requireAuth, requirePermission('composition', 'delete'), async (req: AuthedRequest, res) => {
  const { type, id } = req.params;
  if (!isCompositionType(type)) {
    res.status(400).json({ error: 'Unknown composition type.' });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const codeFieldMap: Record<CompositionType, keyof QualityRecord> = {
    packing: 'pCode',
    count_warp: 'wasCode',
    count_weft: 'wfsCode',
    fabric: 'fCode',
    finisher_drawing_warp: 'wadCode',
    finisher_drawing_weft: 'wfdCode',
    ply: 'tCode',
    finisher_card_warp: 'wafCode',
    finisher_card_weft: 'wffCode',
    batch_warp: 'wabCode',
    batch_weft: 'wfbCode',
    bag: 'bCode',
  };

  const result = await store.withTransaction((db) => {
    const list = db.compositions[type] as Array<{ id: string; codeNo: number }>;
    const idx = list.findIndex((i) => i.id === id);
    if (idx === -1) return { ok: false as const, status: 404, error: 'Record not found.' };
    const codeNo = list[idx].codeNo;
    const refField = codeFieldMap[type];
    const inUse = db.qualities.some((q) => q[refField] === codeNo);
    if (inUse) {
      return { ok: false as const, status: 409, error: `Code ${codeNo} is referenced by an existing Quality record. Deactivate it instead.` };
    }
    list.splice(idx, 1);
    store.appendAuditInternal(req.authUser!.id, actor, 'composition', 'DELETE', `${type}:${codeNo}`, `Deleted ${type} code ${codeNo}`, ip);
    return { ok: true as const };
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

// ======================== QUALITY CREATION / UPDATION ========================

const qualitySchema = z.object({
  oldQualityCode: z.string().trim().max(40).optional().default(''),
  endProduct: z.enum(END_PRODUCTS),
  oddQuality: z.boolean().optional().default(false),
  qualityGroup: z.string().trim().min(1).max(80),
  groupDescription: z.string().trim().min(1).max(300),
  baleWeightKgs: nullableNum.optional(),
  packsheetWeightKgs: nullableNum.optional(),
  qualityNameCgs: z.string().trim().min(1).max(400),
  qualityNameFps: z.string().trim().max(400).optional().default(''),
  hsnCode: z.string().trim().min(4).max(20),
  batchCode: z.string().trim().max(80).optional().default(''),
  standardMoisture: nullableNum.optional(),
  noOfChatak: nullableNum.optional(),
  chatakConversionRate: nullableNum.optional(),
  twistPerInch: nullableNum.optional(),
  targetEfficiency: nullableNum.optional(),
  deliverySpeedRpm: nullableNum.optional(),
  calculationShot: nullableNum.optional(),
  rate: nullableNum.optional(),
  effectiveFrom: z.string().trim().max(30).optional().default(''),
  targetProductionDoffKg: nullableNum.optional(),
  targetProdPerMachineKg: nullableNum.optional(),
  standardProduction: nullableNum.optional(),
  standardSpindles: nullableNum.optional(),
  inputOutputRatio: nullableNum.optional(),
  factor: nullableNum.optional(),
  swTwReqdPerYard: nullableNum.optional(),
  finisherLength: nullableNum.optional(),
  cgsQualityWarp: z.string().trim().max(200).optional().default(''),
  fpsQualityWarp: z.string().trim().max(200).optional().default(''),
  cgsQualityWeft: z.string().trim().max(200).optional().default(''),
  fpsQualityWeft: z.string().trim().max(200).optional().default(''),
  cutLength: nullableNum.optional(),
  totalEnds: nullableNum.optional(),
  pCode: z.coerce.number().int().min(0).optional().default(0),
  fCode: z.coerce.number().int().min(0).optional().default(0),
  wasCode: z.coerce.number().int().min(0).optional().default(0),
  wfsCode: z.coerce.number().int().min(0).optional().default(0),
  tCode: z.coerce.number().int().min(0).optional().default(0),
  wadCode: z.coerce.number().int().min(0).optional().default(0),
  wfdCode: z.coerce.number().int().min(0).optional().default(0),
  wafCode: z.coerce.number().int().min(0).optional().default(0),
  wffCode: z.coerce.number().int().min(0).optional().default(0),
  wabCode: z.coerce.number().int().min(0).optional().default(0),
  wfbCode: z.coerce.number().int().min(0).optional().default(0),
  bCode: z.coerce.number().int().min(0).optional().default(0),
});

app.get('/api/qualities/next-code', requireAuth, requirePermission('quality_creation', 'read'), (_req, res) => {
  res.json({ nextCode: store.getNextQualityCode() });
});

app.get('/api/qualities/match', requireAuth, requirePermission('quality_creation', 'read'), (req, res) => {
  const signature = buildCompositionSignature({
    pCode: Number(req.query.pCode || 0),
    fCode: Number(req.query.fCode || 0),
    wasCode: Number(req.query.wasCode || 0),
    wfsCode: Number(req.query.wfsCode || 0),
    tCode: Number(req.query.tCode || 0),
    wadCode: Number(req.query.wadCode || 0),
    wfdCode: Number(req.query.wfdCode || 0),
    wafCode: Number(req.query.wafCode || 0),
    wffCode: Number(req.query.wffCode || 0),
    wabCode: Number(req.query.wabCode || 0),
    wfbCode: Number(req.query.wfbCode || 0),
    bCode: Number(req.query.bCode || 0),
  });
  const excludeId = String(req.query.excludeId || '');
  const matches = store
    .getSnapshot()
    .qualities.filter((q) => q.id !== excludeId && buildCompositionSignature(q) === signature && signature !== 'P0-F0-WAS0-WFS0-T0-WAD0-WFD0-WAF0-WFF0-WAB0-WFB0-B0');
  res.json({ matches });
});

app.get('/api/qualities', requireAuth, (req: AuthedRequest, res) => {
  const allowed =
    store.hasPermission(req.authUser!, 'quality_creation', 'read') ||
    store.hasPermission(req.authUser!, 'quality_approval', 'read') ||
    store.hasPermission(req.authUser!, 'buyer_description', 'read') ||
    store.hasPermission(req.authUser!, 'reports', 'read');
  if (!allowed) {
    res.status(403).json({ error: 'Access denied to quality records.' });
    return;
  }

  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');
  const endProduct = String(req.query.endProduct || 'all');
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize || 50)));

  const filtered = store.getSnapshot().qualities.filter((q) => {
    if (status !== 'all' && q.status !== status) return false;
    if (endProduct !== 'all' && q.endProduct !== endProduct) return false;
    if (!search) return true;
    return (
      String(q.qualityCode).includes(search) ||
      q.oldQualityCode.toLowerCase().includes(search) ||
      q.qualityGroup.toLowerCase().includes(search) ||
      q.groupDescription.toLowerCase().includes(search) ||
      q.qualityNameCgs.toLowerCase().includes(search) ||
      q.qualityNameFps.toLowerCase().includes(search) ||
      q.hsnCode.toLowerCase().includes(search) ||
      q.codeDescription.toLowerCase().includes(search)
    );
  });

  const sorted = [...filtered].sort((a, b) => b.qualityCode - a.qualityCode);
  const start = (page - 1) * pageSize;
  res.json({
    total: sorted.length,
    page,
    pageSize,
    records: sorted.slice(start, start + pageSize),
  });
});

app.get('/api/qualities/:id', requireAuth, (req: AuthedRequest, res) => {
  const allowed =
    store.hasPermission(req.authUser!, 'quality_creation', 'read') ||
    store.hasPermission(req.authUser!, 'quality_approval', 'read') ||
    store.hasPermission(req.authUser!, 'buyer_description', 'read');
  if (!allowed) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const q = store.getSnapshot().qualities.find((x) => x.id === req.params.id);
  if (!q) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json(store.buildQualityDetail(q));
});

const ZERO_COMPOSITION_SIG = 'P0-F0-WAS0-WFS0-T0-WAD0-WFD0-WAF0-WFF0-WAB0-WFB0-B0';

function findDuplicateQuality(
  qualities: QualityRecord[],
  data: {
    qualityNameCgs: string;
    pCode: number;
    fCode: number;
    wasCode: number;
    wfsCode: number;
    tCode: number;
    wadCode: number;
    wfdCode: number;
    wafCode: number;
    wffCode: number;
    wabCode: number;
    wfbCode: number;
    bCode: number;
  },
  excludeId?: string
): { existing: QualityRecord; reason: string } | null {
  const normName = data.qualityNameCgs.trim().toLowerCase();
  const sig = buildCompositionSignature(data);

  for (const q of qualities) {
    if (excludeId && q.id === excludeId) continue;
    if (normName && q.qualityNameCgs.trim().toLowerCase() === normName) {
      return {
        existing: q,
        reason: `A quality with the name "${q.qualityNameCgs}" already exists (Code ${q.qualityCode}).`,
      };
    }
  }

  if (sig !== ZERO_COMPOSITION_SIG) {
    for (const q of qualities) {
      if (excludeId && q.id === excludeId) continue;
      if (buildCompositionSignature(q) === sig) {
        return {
          existing: q,
          reason: `A quality with the exact same composition combination (${sig}) already exists (Code ${q.qualityCode}).`,
        };
      }
    }
  }

  return null;
}

app.post('/api/qualities', csrfProtect, requireAuth, requirePermission('quality_creation', 'create'), async (req: AuthedRequest, res) => {
  const parsed = qualitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const result = await store.withTransaction((db) => {
    const d = parsed.data;
    const dup = findDuplicateQuality(db.qualities, d);
    if (dup) {
      return { duplicate: dup } as const;
    }

    const qualityCode = store.getNextQualityCode();
    const rec: QualityRecord = {
      id: crypto.randomUUID(),
      qualityCode,
      oldQualityCode: d.oldQualityCode,
      endProduct: d.endProduct,
      oddQuality: d.oddQuality,
      qualityGroup: d.qualityGroup,
      groupDescription: d.groupDescription,
      baleWeightKgs: d.baleWeightKgs ?? null,
      packsheetWeightKgs: d.packsheetWeightKgs ?? null,
      qualityNameCgs: d.qualityNameCgs,
      qualityNameFps: d.qualityNameFps || d.qualityNameCgs,
      hsnCode: d.hsnCode,
      batchCode: d.batchCode,
      standardMoisture: d.standardMoisture ?? null,
      noOfChatak: d.noOfChatak ?? null,
      chatakConversionRate: d.chatakConversionRate ?? null,
      twistPerInch: d.twistPerInch ?? null,
      targetEfficiency: d.targetEfficiency ?? null,
      deliverySpeedRpm: d.deliverySpeedRpm ?? null,
      calculationShot: d.calculationShot ?? null,
      rate: d.rate ?? null,
      effectiveFrom: d.effectiveFrom || now.slice(0, 10),
      targetProductionDoffKg: d.targetProductionDoffKg ?? null,
      targetProdPerMachineKg: d.targetProdPerMachineKg ?? null,
      standardProduction: d.standardProduction ?? null,
      standardSpindles: d.standardSpindles ?? null,
      inputOutputRatio: d.inputOutputRatio ?? null,
      factor: d.factor ?? null,
      swTwReqdPerYard: d.swTwReqdPerYard ?? null,
      finisherLength: d.finisherLength ?? null,
      cgsQualityWarp: d.cgsQualityWarp || '',
      fpsQualityWarp: d.fpsQualityWarp || '',
      cgsQualityWeft: d.cgsQualityWeft || '',
      fpsQualityWeft: d.fpsQualityWeft || '',
      cutLength: d.cutLength ?? null,
      totalEnds: d.totalEnds ?? null,
      pCode: d.pCode,
      fCode: d.fCode,
      wasCode: d.wasCode,
      wfsCode: d.wfsCode,
      tCode: d.tCode,
      wadCode: d.wadCode,
      wfdCode: d.wfdCode,
      wafCode: d.wafCode,
      wffCode: d.wffCode,
      wabCode: d.wabCode,
      wfbCode: d.wfbCode,
      bCode: d.bCode,
      codeDescription: buildCodeDescription({ ...d, qualityCode }),
      status: 'Pending',
      approvalReason: '',
      approvedBy: '',
      approvedAt: null,
      buyerDescriptions: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      updatedBy: actor,
    };
    db.qualities.unshift(rec);
    store.appendAuditInternal(req.authUser!.id, actor, 'quality_creation', 'CREATE', String(qualityCode), `Created quality ${qualityCode} (${rec.endProduct}) — sent for approval`, ip);
    return { record: rec } as const;
  });

  if ('duplicate' in result && result.duplicate) {
    const q = result.duplicate.existing;
    res.status(409).json({
      error: 'This quality already exists.',
      code: 'DUPLICATE_QUALITY',
      duplicate: true,
      reason: result.duplicate.reason,
      existingQuality: {
        id: q.id,
        qualityCode: q.qualityCode,
        qualityGroup: q.qualityGroup,
        qualityNameCgs: q.qualityNameCgs,
        endProduct: q.endProduct,
        hsnCode: q.hsnCode,
        status: q.status,
      },
    });
    return;
  }

  res.status(201).json({ record: result.record });
});

app.put('/api/qualities/:id', csrfProtect, requireAuth, requirePermission('quality_creation', 'edit'), async (req: AuthedRequest, res) => {
  const parsed = qualitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const isAdmin = isQualityAdmin(store.toSafeUser(req.authUser!));
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const result = await store.withTransaction((db) => {
    const rec = db.qualities.find((q) => q.id === req.params.id);
    if (!rec) return { notFound: true } as const;
    const d = parsed.data;

    // Enforce approved-quality field-level lock for non-admin users
    if (rec.status === 'Approved' && !isAdmin) {
      if (d.endProduct !== rec.endProduct) {
        return {
          lockedError: `Approved quality End Product ("${rec.endProduct}") is locked and can only be edited by an Administrator.`,
        } as const;
      }

      const normStr = (v: unknown) => String(v ?? '').trim();
      const normNum = (v: unknown): number | null => {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };

      const lockedFields = getLockedFieldsForEndProduct(rec.endProduct);
      const changed: string[] = [];

      const checkField = (field: LockableQualityField) => {
        if (field === 'qualityCode') return; // always immutable on PUT
        if (
          field === 'baleWeightKgs' ||
          field === 'packsheetWeightKgs' ||
          field === 'standardMoisture' ||
          field === 'noOfChatak' ||
          field === 'chatakConversionRate' ||
          field === 'cutLength' ||
          field === 'totalEnds'
        ) {
          if (normNum(d[field]) !== normNum(rec[field])) {
            changed.push(QUALITY_FIELD_LABELS[field]);
          }
          return;
        }
        if (field === 'fCode' || field === 'wasCode' || field === 'wfsCode') {
          if (Number(d[field] ?? 0) !== Number(rec[field] ?? 0)) {
            changed.push(QUALITY_FIELD_LABELS[field]);
          }
          return;
        }
        if (field === 'qualityNameFps') {
          const submittedFps = normStr(d.qualityNameFps) || normStr(d.qualityNameCgs);
          if (submittedFps !== normStr(rec.qualityNameFps)) {
            changed.push(QUALITY_FIELD_LABELS[field]);
          }
          return;
        }
        if (normStr(d[field]) !== normStr(rec[field])) {
          changed.push(QUALITY_FIELD_LABELS[field]);
        }
      };

      for (const f of lockedFields) {
        checkField(f);
      }

      if (changed.length > 0) {
        return {
          lockedError: `This quality is approved. Only an Administrator can edit locked fields for ${rec.endProduct}: ${changed.join(', ')}.`,
        } as const;
      }
    }

    const dup = findDuplicateQuality(db.qualities, d, rec.id);
    if (dup) {
      return { duplicate: dup } as const;
    }

    Object.assign(rec, {
      oldQualityCode: d.oldQualityCode,
      endProduct: d.endProduct,
      oddQuality: d.oddQuality,
      qualityGroup: d.qualityGroup,
      groupDescription: d.groupDescription,
      baleWeightKgs: d.baleWeightKgs ?? null,
      packsheetWeightKgs: d.packsheetWeightKgs ?? null,
      qualityNameCgs: d.qualityNameCgs,
      qualityNameFps: d.qualityNameFps || d.qualityNameCgs,
      hsnCode: d.hsnCode,
      batchCode: d.batchCode,
      standardMoisture: d.standardMoisture ?? null,
      noOfChatak: d.noOfChatak ?? null,
      chatakConversionRate: d.chatakConversionRate ?? null,
      twistPerInch: d.twistPerInch ?? null,
      targetEfficiency: d.targetEfficiency ?? null,
      deliverySpeedRpm: d.deliverySpeedRpm ?? null,
      calculationShot: d.calculationShot ?? null,
      rate: d.rate ?? null,
      effectiveFrom: d.effectiveFrom || rec.effectiveFrom,
      targetProductionDoffKg: d.targetProductionDoffKg ?? null,
      targetProdPerMachineKg: d.targetProdPerMachineKg ?? null,
      standardProduction: d.standardProduction ?? null,
      standardSpindles: d.standardSpindles ?? null,
      inputOutputRatio: d.inputOutputRatio ?? null,
      factor: d.factor ?? null,
      swTwReqdPerYard: d.swTwReqdPerYard ?? null,
      finisherLength: d.finisherLength ?? null,
      cgsQualityWarp: d.cgsQualityWarp || '',
      fpsQualityWarp: d.fpsQualityWarp || '',
      cgsQualityWeft: d.cgsQualityWeft || '',
      fpsQualityWeft: d.fpsQualityWeft || '',
      cutLength: d.cutLength ?? null,
      totalEnds: d.totalEnds ?? null,
      pCode: d.pCode,
      fCode: d.fCode,
      wasCode: d.wasCode,
      wfsCode: d.wfsCode,
      tCode: d.tCode,
      wadCode: d.wadCode,
      wfdCode: d.wfdCode,
      wafCode: d.wafCode,
      wffCode: d.wffCode,
      wabCode: d.wabCode,
      wfbCode: d.wfbCode,
      bCode: d.bCode,
      codeDescription: buildCodeDescription({ ...d, qualityCode: rec.qualityCode }),
      updatedAt: now,
      updatedBy: actor,
    });
    store.appendAuditInternal(req.authUser!.id, actor, 'quality_creation', 'UPDATE', String(rec.qualityCode), `Updated quality ${rec.qualityCode}${rec.status === 'Approved' && isAdmin ? ' (Admin override on approved record)' : ''}`, ip);
    return { record: rec } as const;
  });

  if ('notFound' in result && result.notFound) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  if ('lockedError' in result && result.lockedError) {
    res.status(403).json({
      error: result.lockedError,
      code: 'APPROVED_FIELD_LOCKED',
    });
    return;
  }
  if ('duplicate' in result && result.duplicate) {
    const q = result.duplicate.existing;
    res.status(409).json({
      error: 'This quality already exists.',
      code: 'DUPLICATE_QUALITY',
      duplicate: true,
      reason: result.duplicate.reason,
      existingQuality: {
        id: q.id,
        qualityCode: q.qualityCode,
        qualityGroup: q.qualityGroup,
        qualityNameCgs: q.qualityNameCgs,
        endProduct: q.endProduct,
        hsnCode: q.hsnCode,
        status: q.status,
      },
    });
    return;
  }
  res.json({ record: result.record });
});

app.delete('/api/qualities/:id', csrfProtect, requireAuth, requirePermission('quality_creation', 'delete'), async (req: AuthedRequest, res) => {
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const ok = await store.withTransaction((db) => {
    const idx = db.qualities.findIndex((q) => q.id === req.params.id);
    if (idx === -1) return false;
    const removed = db.qualities.splice(idx, 1)[0];
    store.appendAuditInternal(req.authUser!.id, actor, 'quality_creation', 'DELETE', String(removed.qualityCode), `Deleted quality ${removed.qualityCode}`, ip);
    return true;
  });
  if (!ok) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json({ ok: true });
});

// ======================== QUALITY APPROVAL ========================

app.get('/api/approvals', requireAuth, requirePermission('quality_approval', 'read'), (req, res) => {
  const status = String(req.query.status || 'Pending');
  const records = store
    .getSnapshot()
    .qualities.filter((q) => q.status === status)
    .sort((a, b) => b.qualityCode - a.qualityCode);
  res.json({
    counts: {
      Pending: store.getSnapshot().qualities.filter((q) => q.status === 'Pending').length,
      Approved: store.getSnapshot().qualities.filter((q) => q.status === 'Approved').length,
      Rejected: store.getSnapshot().qualities.filter((q) => q.status === 'Rejected').length,
    },
    records,
  });
});

app.get('/api/approvals/:id', requireAuth, requirePermission('quality_approval', 'read'), (req, res) => {
  const q = store.getSnapshot().qualities.find((x) => x.id === req.params.id);
  if (!q) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json(store.buildQualityDetail(q));
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  reason: z.string().trim().max(500).optional().default(''),
});

app.post('/api/approvals/:id/decision', csrfProtect, requireAuth, async (req: AuthedRequest, res) => {
  const parsed = approvalDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const requiredAction: PermissionAction = parsed.data.decision === 'Approved' ? 'approve' : 'reject';
  if (!store.hasPermission(req.authUser!, 'quality_approval', requiredAction)) {
    res.status(403).json({ error: `Access denied. Required permission: quality_approval.${requiredAction}` });
    return;
  }
  if (parsed.data.decision === 'Rejected' && !parsed.data.reason.trim()) {
    res.status(400).json({ error: 'A rejection reason is required when rejecting a quality.' });
    return;
  }

  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const updated = await store.withTransaction((db) => {
    const q = db.qualities.find((x) => x.id === req.params.id);
    if (!q) return null;
    q.status = parsed.data.decision;
    q.approvalReason = parsed.data.reason;
    q.approvedBy = actor;
    q.approvedAt = now;
    q.updatedAt = now;
    q.updatedBy = actor;
    store.appendAuditInternal(
      req.authUser!.id,
      actor,
      'quality_approval',
      parsed.data.decision === 'Approved' ? 'APPROVE' : 'REJECT',
      String(q.qualityCode),
      `${parsed.data.decision} quality ${q.qualityCode}${parsed.data.reason ? ` — Reason: ${parsed.data.reason}` : ''}`,
      ip
    );
    return q;
  });

  if (!updated) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json({ quality: updated });
});

// ======================== BUYER DESCRIPTION ========================

app.get('/api/buyer-descriptions', requireAuth, requirePermission('buyer_description', 'read'), (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const db = store.getSnapshot();
  const rows = db.qualities
    .filter((q) => {
      if (!search) return true;
      return (
        String(q.qualityCode).includes(search) ||
        q.qualityNameCgs.toLowerCase().includes(search) ||
        q.qualityNameFps.toLowerCase().includes(search) ||
        q.groupDescription.toLowerCase().includes(search) ||
        q.buyerDescriptions.some((b) => b.description.toLowerCase().includes(search))
      );
    })
    .sort((a, b) => b.qualityCode - a.qualityCode)
    .map((q) => {
      const packing = q.pCode > 0 ? db.compositions.packing.find((p) => p.codeNo === q.pCode) : null;
      return {
        ...q,
        packingDisplay: packing ? `${packing.quantity} ${packing.uom}` : '-',
      };
    });
  res.json({ records: rows });
});

const buyerHeaderSchema = z.object({
  groupDescription: z.string().trim().min(1).max(300),
  baleWeightKgs: nullableNum.optional(),
  packsheetWeightKgs: nullableNum.optional(),
  newDescription: z.string().trim().max(400).optional(),
});

app.put('/api/buyer-descriptions/:qualityId', csrfProtect, requireAuth, requirePermission('buyer_description', 'edit'), async (req: AuthedRequest, res) => {
  const parsed = buyerHeaderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const updated = await store.withTransaction((db) => {
    const q = db.qualities.find((x) => x.id === req.params.qualityId);
    if (!q) return null;
    q.groupDescription = parsed.data.groupDescription;
    q.baleWeightKgs = parsed.data.baleWeightKgs ?? null;
    q.packsheetWeightKgs = parsed.data.packsheetWeightKgs ?? null;
    if (parsed.data.newDescription && parsed.data.newDescription.trim()) {
      q.buyerDescriptions.push({
        id: crypto.randomUUID(),
        description: parsed.data.newDescription.trim(),
        createdAt: now,
        createdBy: actor,
        updatedAt: now,
        updatedBy: actor,
      });
    }
    q.updatedAt = now;
    q.updatedBy = actor;
    store.appendAuditInternal(req.authUser!.id, actor, 'buyer_description', 'UPDATE', String(q.qualityCode), `Updated buyer description & packing weights for quality ${q.qualityCode}`, ip);
    return q;
  });

  if (!updated) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json({ record: updated });
});

app.delete('/api/buyer-descriptions/:qualityId/entries/:entryId', csrfProtect, requireAuth, requirePermission('buyer_description', 'delete'), async (req: AuthedRequest, res) => {
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const updated = await store.withTransaction((db) => {
    const q = db.qualities.find((x) => x.id === req.params.qualityId);
    if (!q) return null;
    q.buyerDescriptions = q.buyerDescriptions.filter((e) => e.id !== req.params.entryId);
    q.updatedAt = new Date().toISOString();
    q.updatedBy = actor;
    store.appendAuditInternal(req.authUser!.id, actor, 'buyer_description', 'DELETE_ENTRY', String(q.qualityCode), `Removed buyer description entry from quality ${q.qualityCode}`, ip);
    return q;
  });
  if (!updated) {
    res.status(404).json({ error: 'Quality record not found.' });
    return;
  }
  res.json({ record: updated });
});

// ======================== ADMIN: USERS & ROLES ========================

app.get('/api/admin/users', requireAuth, requirePermission('users_roles', 'read'), (_req, res) => {
  store.pruneExpiredSessionsInternal(false);
  const db = store.getSnapshot();
  res.json({
    users: db.users.filter((u) => !u.isArchived).map((u) => store.toSafeUser(u)),
    roles: db.roles,
    modules: APP_MODULES,
    actions: PERMISSION_ACTIONS,
  });
});

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(120),
  department: z.string().trim().max(80).optional().default('Operations'),
  password: z.string().min(8).max(128),
  roleIds: z.array(z.string()).min(1),
  status: z.enum(['active', 'inactive', 'suspended']).optional().default('active'),
});

app.post('/api/admin/users', csrfProtect, requireAuth, requirePermission('users_roles', 'create'), async (req: AuthedRequest, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();

  const result = await store.withTransaction((db) => {
    const uname = parsed.data.username.toLowerCase();
    if (db.users.some((u) => u.username.toLowerCase() === uname && !u.isArchived)) {
      return { ok: false as const, status: 409, error: 'Username already exists.' };
    }
    const validRoleIds = parsed.data.roleIds.filter((rid) => db.roles.some((r) => r.id === rid));
    if (validRoleIds.length === 0) {
      return { ok: false as const, status: 400, error: 'Assign at least one valid role.' };
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      username: uname,
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      department: parsed.data.department,
      passwordHash: hashPassword(parsed.data.password),
      status: parsed.data.status,
      roleIds: validRoleIds,
      permissionOverrides: {},
      lastLoginAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(user);
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'USER_CREATE', user.username, `Created user ${user.username} (${user.fullName})`, ip);
    return { ok: true as const, user };
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ user: store.toSafeUser(result.user) });
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(120),
  department: z.string().trim().max(80).optional().default('Operations'),
  roleIds: z.array(z.string()).min(1),
  status: z.enum(['active', 'inactive', 'suspended']),
});

app.put('/api/admin/users/:id', csrfProtect, requireAuth, requirePermission('users_roles', 'edit'), async (req: AuthedRequest, res) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);

  const result = await store.withTransaction((db) => {
    const user = db.users.find((u) => u.id === req.params.id && !u.isArchived);
    if (!user) return { ok: false as const, status: 404, error: 'User not found.' };
    user.fullName = parsed.data.fullName;
    user.email = parsed.data.email.toLowerCase();
    user.department = parsed.data.department;
    user.roleIds = parsed.data.roleIds.filter((rid) => db.roles.some((r) => r.id === rid));
    user.status = parsed.data.status;
    user.updatedAt = new Date().toISOString();
    if (user.status !== 'active') {
      db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    }
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'USER_UPDATE', user.username, `Updated profile/roles/status (${user.status})`, ip);
    return { ok: true as const, user };
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ user: store.toSafeUser(result.user) });
});

app.post('/api/admin/users/:id/reset-password', csrfProtect, requireAuth, requirePermission('users_roles', 'manage'), async (req: AuthedRequest, res) => {
  const parsed = z.object({ newPassword: z.string().min(8).max(128) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const ok = await store.withTransaction((db) => {
    const user = db.users.find((u) => u.id === req.params.id && !u.isArchived);
    if (!user) return false;
    user.passwordHash = hashPassword(parsed.data.newPassword);
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.updatedAt = new Date().toISOString();
    db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'PASSWORD_RESET', user.username, 'Administrator reset user password and invalidated active sessions', ip);
    return true;
  });
  if (!ok) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ ok: true });
});

const ALLOWED_MODULE_KEYS = new Set<string>(APP_MODULES.map((m) => m.key));
const ALLOWED_ACTION_KEYS = new Set<string>(PERMISSION_ACTIONS.map((a) => a.key));

function sanitizeRolePermissions(raw: unknown): ModulePermissions {
  const out = {} as ModulePermissions;
  if (!raw || typeof raw !== 'object') return out;
  for (const [mKey, actions] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_MODULE_KEYS.has(mKey) || !actions || typeof actions !== 'object') continue;
    const modEntry: Partial<Record<PermissionAction, boolean>> = {};
    for (const [aKey, val] of Object.entries(actions as Record<string, unknown>)) {
      if (ALLOWED_ACTION_KEYS.has(aKey) && typeof val === 'boolean') {
        modEntry[aKey as PermissionAction] = val;
      }
    }
    out[mKey as ModuleKey] = modEntry;
  }
  return out;
}

function sanitizeOverrides(raw: unknown): StoredUser['permissionOverrides'] {
  const out: StoredUser['permissionOverrides'] = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [mKey, actions] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_MODULE_KEYS.has(mKey) || !actions || typeof actions !== 'object') continue;
    const modEntry: Record<string, 'allow' | 'deny' | 'inherit'> = {};
    for (const [aKey, val] of Object.entries(actions as Record<string, unknown>)) {
      if (ALLOWED_ACTION_KEYS.has(aKey) && (val === 'allow' || val === 'deny' || val === 'inherit')) {
        if (val !== 'inherit') {
          modEntry[aKey] = val;
        }
      }
    }
    out[mKey as ModuleKey] = modEntry;
  }
  return out;
}

app.put('/api/admin/users/:id/overrides', csrfProtect, requireAuth, requirePermission('users_roles', 'manage'), async (req: AuthedRequest, res) => {
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const overrides = sanitizeOverrides(req.body?.permissionOverrides);
  const updated = await store.withTransaction((db) => {
    const user = db.users.find((u) => u.id === req.params.id && !u.isArchived);
    if (!user) return null;
    user.permissionOverrides = overrides;
    user.updatedAt = new Date().toISOString();
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'PERMISSION_OVERRIDE', user.username, 'Updated per-user permission overrides', ip);
    return user;
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: store.toSafeUser(updated) });
});

app.delete('/api/admin/users/:id', csrfProtect, requireAuth, requirePermission('users_roles', 'delete'), async (req: AuthedRequest, res) => {
  if (req.params.id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot archive your own active administrator account.' });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const ok = await store.withTransaction((db) => {
    const user = db.users.find((u) => u.id === req.params.id && !u.isArchived);
    if (!user) return false;
    user.isArchived = true;
    user.status = 'inactive';
    user.updatedAt = new Date().toISOString();
    db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'USER_ARCHIVE', user.username, 'Archived user account while preserving historical audit trail', ip);
    return true;
  });
  if (!ok) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/admin/roles', requireAuth, requirePermission('users_roles', 'read'), (_req, res) => {
  res.json({
    roles: store.getSnapshot().roles,
    modules: APP_MODULES,
    actions: PERMISSION_ACTIONS,
  });
});

const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional().default(''),
  permissions: z.record(z.string(), z.record(z.string(), z.boolean())),
});

app.post('/api/admin/roles', csrfProtect, requireAuth, requirePermission('users_roles', 'create'), async (req: AuthedRequest, res) => {
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const now = new Date().toISOString();
  const safePerms = sanitizeRolePermissions(parsed.data.permissions);
  const role = await store.withTransaction((db) => {
    const r = {
      id: `role-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      description: parsed.data.description,
      isSystem: false,
      permissions: safePerms,
      createdAt: now,
      updatedAt: now,
    };
    db.roles.push(r);
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'ROLE_CREATE', r.name, `Created custom role ${r.name}`, ip);
    return r;
  });
  res.status(201).json({ role });
});

app.put('/api/admin/roles/:id', csrfProtect, requireAuth, requirePermission('users_roles', 'edit'), async (req: AuthedRequest, res) => {
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const safePerms = sanitizeRolePermissions(parsed.data.permissions);
  const role = await store.withTransaction((db) => {
    const r = db.roles.find((x) => x.id === req.params.id);
    if (!r) return null;
    r.name = parsed.data.name;
    r.description = parsed.data.description;
    r.permissions = safePerms;
    r.updatedAt = new Date().toISOString();
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'ROLE_UPDATE', r.name, `Updated role permissions for ${r.name}`, ip);
    return r;
  });
  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  res.json({ role });
});

app.delete('/api/admin/roles/:id', csrfProtect, requireAuth, requirePermission('users_roles', 'delete'), async (req: AuthedRequest, res) => {
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const result = await store.withTransaction((db) => {
    const idx = db.roles.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return { ok: false as const, status: 404, error: 'Role not found.' };
    if (db.roles[idx].isSystem) return { ok: false as const, status: 400, error: 'System roles cannot be deleted.' };
    const assigned = db.users.some((u) => !u.isArchived && u.roleIds.includes(db.roles[idx].id));
    if (assigned) return { ok: false as const, status: 409, error: 'Role is currently assigned to one or more users.' };
    const removed = db.roles.splice(idx, 1)[0];
    store.appendAuditInternal(req.authUser!.id, actor, 'users_roles', 'ROLE_DELETE', removed.name, `Deleted custom role ${removed.name}`, ip);
    return { ok: true as const };
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

// ======================== ACTIVE SESSIONS ========================

app.get('/api/admin/sessions', requireAuth, requirePermission('sessions', 'read'), (req: AuthedRequest, res) => {
  store.pruneExpiredSessionsInternal(false);
  const db = store.getSnapshot();
  res.json({
    sessions: db.sessions.map((s) => store.toSessionInfo(s, req.authSession!.id)),
    timeoutMinutes: db.settings.sessionTimeoutMinutes,
  });
});

app.post('/api/admin/sessions/:id/terminate', csrfProtect, requireAuth, requirePermission('sessions', 'manage'), async (req: AuthedRequest, res) => {
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const result = await store.withTransaction((db) => {
    const idx = db.sessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return null;
    const removed = db.sessions.splice(idx, 1)[0];
    store.appendLoginHistoryInternal(removed.userId, removed.username, 'FORCED_LOGOUT', ip, removed.userAgent, `Terminated by ${actor}`);
    store.appendAuditInternal(req.authUser!.id, actor, 'sessions', 'SESSION_TERMINATED', removed.username, `Administrator forcibly terminated active session`, ip);
    return removed;
  });
  if (!result) {
    res.status(404).json({ error: 'Active session not found.' });
    return;
  }
  res.json({ ok: true });
});

// ======================== AUDIT LOGS & LOGIN HISTORY ========================

app.get('/api/admin/audit-logs', requireAuth, requirePermission('audit_logs', 'read'), (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const moduleFilter = String(req.query.module || 'all');
  const logs = store.getSnapshot().auditLogs.filter((l) => {
    if (moduleFilter !== 'all' && l.module !== moduleFilter) return false;
    if (!search) return true;
    return (
      l.username.toLowerCase().includes(search) ||
      l.action.toLowerCase().includes(search) ||
      l.recordRef.toLowerCase().includes(search) ||
      l.details.toLowerCase().includes(search)
    );
  });
  res.json({ records: logs.slice(0, 500), total: logs.length });
});

app.get('/api/admin/login-history', requireAuth, requirePermission('audit_logs', 'read'), (req, res) => {
  const outcome = String(req.query.outcome || 'all');
  const history = store.getSnapshot().loginHistory.filter((h) => outcome === 'all' || h.outcome === outcome);
  res.json({ records: history.slice(0, 500), total: history.length });
});

// ======================== REPORTS & EXPORT / IMPORT ========================

app.get('/api/reports/summary', requireAuth, requirePermission('reports', 'read'), (_req, res) => {
  const db = store.getSnapshot();
  res.json({
    generatedAt: new Date().toISOString(),
    organizationName: db.settings.organizationName,
    compositionSummary: store.getCompositionSummary(),
    qualitiesByStatus: {
      Approved: db.qualities.filter((q) => q.status === 'Approved').length,
      Pending: db.qualities.filter((q) => q.status === 'Pending').length,
      Rejected: db.qualities.filter((q) => q.status === 'Rejected').length,
    },
    qualities: [...db.qualities].sort((a, b) => b.qualityCode - a.qualityCode),
  });
});

app.get('/api/export/:resource', requireAuth, async (req: AuthedRequest, res) => {
  const resource = req.params.resource;
  const format = String(req.query.format || 'csv').toLowerCase();
  const permissionModule: ModuleKey = resource === 'audit-logs' ? 'audit_logs' : resource.startsWith('composition:') ? 'composition' : 'reports';

  if (!store.hasPermission(req.authUser!, permissionModule, 'export')) {
    res.status(403).json({ error: `Access denied. Required permission: ${permissionModule}.export` });
    return;
  }

  const db = store.getSnapshot();
  let rows: Record<string, unknown>[] = [];
  if (resource === 'qualities') {
    rows = db.qualities.map((q) => ({
      QualityCode: q.qualityCode,
      OldCode: q.oldQualityCode,
      EndProduct: q.endProduct,
      Group: q.qualityGroup,
      GroupDescription: q.groupDescription,
      QualityNameCGS: q.qualityNameCgs,
      QualityNameFPS: q.qualityNameFps,
      HSNCode: q.hsnCode,
      CodeDescription: q.codeDescription,
      BaleWeightKgs: q.baleWeightKgs ?? '',
      PacksheetWeightKgs: q.packsheetWeightKgs ?? '',
      Status: q.status,
    }));
  } else if (resource === 'audit-logs') {
    rows = db.auditLogs.map((l) => ({
      Timestamp: l.timestamp,
      Username: l.username,
      Module: l.module,
      Action: l.action,
      RecordRef: l.recordRef,
      Details: l.details,
      IP: l.ipAddress,
    }));
  } else if (resource.startsWith('composition:')) {
    const cType = resource.slice('composition:'.length);
    if (!isCompositionType(cType)) {
      res.status(400).json({ error: 'Unknown composition export type.' });
      return;
    }
    rows = (db.compositions[cType] as unknown as Record<string, unknown>[]).map((r) => ({ ...r }));
  } else {
    res.status(400).json({ error: 'Unsupported export resource.' });
    return;
  }

  await store.withTransaction(() => {
    store.appendAuditInternal(req.authUser!.id, req.authUser!.username, permissionModule, 'EXPORT', resource, `Exported ${rows.length} rows as ${format.toUpperCase()}`, getClientIp(req));
  });

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="velora2-${resource.replace(':', '-')}.json"`);
    res.send(JSON.stringify(rows, null, 2));
    return;
  }

  const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Empty'];
  const csvLines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => sanitizeCsvCell(typeof row[h] === 'object' ? JSON.stringify(row[h]) : row[h])).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="velora2-${resource.replace(':', '-')}.csv"`);
  res.send(csvLines.join('\r\n'));
});

// ======================== SETTINGS ========================

app.get('/api/settings', requireAuth, requirePermission('settings', 'read'), (_req, res) => {
  res.json({ settings: store.getSnapshot().settings });
});

const settingsSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  plantLocation: z.string().trim().min(2).max(120),
  sessionTimeoutMinutes: z.coerce.number().int().min(5).max(60),
  sessionWarningMinutes: z.coerce.number().int().min(1).max(10),
  maxFailedLoginAttempts: z.coerce.number().int().min(3).max(15),
  lockoutDurationMinutes: z.coerce.number().int().min(1).max(60),
  defaultStandardMoisture: z.coerce.number().min(0).max(40),
});

app.put('/api/settings', csrfProtect, requireAuth, requirePermission('settings', 'edit'), async (req: AuthedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationError(parsed.error) });
    return;
  }
  const actor = req.authUser!.username;
  const ip = getClientIp(req);
  const settings = await store.withTransaction((db) => {
    Object.assign(db.settings, parsed.data, {
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    });
    store.appendAuditInternal(req.authUser!.id, actor, 'settings', 'SETTINGS_UPDATE', 'global', 'Updated application settings', ip);
    return db.settings;
  });
  res.json({ settings });
});

// Return JSON 404 for unknown API paths
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Centralized error handler (never leaks stack traces or internals)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An internal server error occurred.' });
});

async function startServer() {
  await store.init();
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Velora 2.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Velora 2.0 server:', err);
  process.exit(1);
});
