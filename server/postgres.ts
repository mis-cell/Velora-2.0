import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  APP_MODULES,
  PERMISSION_ACTIONS,
  buildCodeDescription,
  type AppSettings,
  type AuditLogEntry,
  type BagComposition,
  type BagType,
  type BatchComposition,
  type BatchLineItem,
  type BuyerDescriptionEntry,
  type CountComposition,
  type EndProduct,
  type FabricComposition,
  type LoginHistoryEntry,
  type ModuleKey,
  type ModulePermissions,
  type OverrideState,
  type PackingComposition,
  type PermissionAction,
  type PlyComposition,
  type QualityRecord,
  type QualityStatus,
  type RoleRecord,
  type SliverComposition,
  type UserAccountStatus,
  type UserPermissionOverrides,
} from '../shared/types.ts';
import type { StoredSession, StoredUser, VeloraDatabase } from './store.ts';

const { Pool } = pg;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CANONICAL_SYSTEM_ROLE_IDS = [
  'role-super-admin',
  'role-admin',
  'role-quality-manager',
  'role-standard',
  'role-readonly',
] as const;

/** Deterministic RFC-4122 UUID conversion for legacy/slug IDs (e.g. 'role-super-admin'). */
export function toUuid(id: string): string {
  const trimmed = String(id || '').trim();
  if (UUID_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const hash = crypto.createHash('sha256').update(`velora2:${trimmed}`).digest('hex');
  const part1 = hash.slice(0, 8);
  const part2 = hash.slice(8, 12);
  const part3 = `4${hash.slice(13, 16)}`;
  const variantNibble = ((parseInt(hash[16], 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${hash.slice(17, 20)}`;
  const part5 = hash.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

const SYSTEM_ROLE_UUID_TO_SLUG = new Map<string, string>(
  CANONICAL_SYSTEM_ROLE_IDS.map((slug) => [toUuid(slug), slug])
);

function fromRoleUuid(uuid: string): string {
  const lower = uuid.toLowerCase();
  return SYSTEM_ROLE_UUID_TO_SLUG.get(lower) || lower;
}

function emptyPermissions(): ModulePermissions {
  const perms = {} as ModulePermissions;
  for (const mod of APP_MODULES) {
    perms[mod.key] = {};
    for (const act of PERMISSION_ACTIONS) {
      perms[mod.key][act.key] = false;
    }
  }
  return perms;
}

function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function iso(value: unknown, fallback?: string): string {
  if (!value) return fallback ?? new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? (fallback ?? new Date().toISOString()) : d.toISOString();
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function dateOnly(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const str = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(str) ? str.slice(0, 10) : '';
}

function clip(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function rowHash(value: unknown): string {
  return crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex');
}

export interface PostgresConfigSummary {
  configured: boolean;
  host: string;
  port: number;
  database: string;
  user: string;
}

export function getPostgresConfigSummary(): PostgresConfigSummary {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    try {
      const u = new URL(databaseUrl);
      return {
        configured: true,
        host: u.hostname || '127.0.0.1',
        port: Number(u.port || 5432),
        database: (u.pathname || '/velora2').replace(/^\//, '') || 'velora2.0',
        user: decodeURIComponent(u.username || ''),
      };
    } catch {
      return {
        configured: true,
        host: 'DATABASE_URL',
        port: 5432,
        database: process.env.PGDATABASE || 'velora2.0',
        user: process.env.PGUSER || '',
      };
    }
  }

  const host = (process.env.PGHOST || '127.0.0.1').trim();
  const port = Number(process.env.PGPORT || 5432);
  const database = (process.env.PGDATABASE || '').trim();
  const user = (process.env.PGUSER || '').trim();
  const password = process.env.PGPASSWORD ?? '';
  const configured = Boolean(database && user && (password.length > 0 || process.env.PGFORCE === 'true'));

  return {
    configured,
    host,
    port: Number.isFinite(port) && port > 0 ? port : 5432,
    database: database || 'velora2.0',
    user,
  };
}

export function createPostgresPool(): pg.Pool | null {
  const summary = getPostgresConfigSummary();
  if (!summary.configured) return null;

  const sslMode = (process.env.PGSSLMODE || 'prefer').trim().toLowerCase();
  const isLocalHost = summary.host === '127.0.0.1' || summary.host === 'localhost' || summary.host === '::1';
  const ssl =
    sslMode === 'disable' || (sslMode === 'prefer' && isLocalHost)
      ? false
      : sslMode === 'verify-full' || sslMode === 'verify-ca'
        ? { rejectUnauthorized: true }
        : sslMode === 'require'
          ? { rejectUnauthorized: false }
          : false;

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    return new Pool({
      connectionString: databaseUrl,
      ssl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return new Pool({
    host: summary.host,
    port: summary.port,
    database: summary.database,
    user: summary.user,
    password: process.env.PGPASSWORD,
    ssl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

/** Ensures all 27 tables exist (from velora2_schema.sql if missing) and adds newer columns safely. */
export async function ensurePostgresSchema(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // If tables haven't been created yet on a fresh DB, apply database/velora2_schema.sql
    const check = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'users'
       ) AS exists`
    );
    if (!check.rows[0]?.exists) {
      const schemaPath = path.resolve(process.cwd(), 'database', 'velora2_schema.sql');
      if (fs.existsSync(schemaPath)) {
        const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
        await client.query(schemaSql);
      }
    }

    // Add newer quality columns only if missing (avoids 'must be owner' error when already added)
    const extCols = ['cgs_quality_warp', 'fps_quality_warp', 'cgs_quality_weft', 'fps_quality_weft', 'cut_length', 'total_ends'];
    const existingColsRes = await client.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'qualities' AND column_name = ANY($1::text[])`,
      [extCols]
    );
    const presentCols = new Set(existingColsRes.rows.map((r) => r.column_name));
    const missingCols = extCols.filter((c) => !presentCols.has(c));
    if (missingCols.length > 0) {
      await client.query('SAVEPOINT sp_alter_qualities');
      try {
        await client.query(`
          ALTER TABLE qualities
            ADD COLUMN IF NOT EXISTS cgs_quality_warp TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS fps_quality_warp TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS cgs_quality_weft TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS fps_quality_weft TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS cut_length NUMERIC(10,3),
            ADD COLUMN IF NOT EXISTS total_ends NUMERIC(10,3)
        `);
        await client.query('RELEASE SAVEPOINT sp_alter_qualities');
      } catch (alterErr) {
        await client.query('ROLLBACK TO SAVEPOINT sp_alter_qualities');
        throw new Error(
          `Table "qualities" is missing columns (${missingCols.join(', ')}) and current DB role cannot ALTER it. ` +
            `Run database/velora2_schema.sql or ALTER TABLE as the table owner. ` +
            `Detail: ${alterErr instanceof Error ? alterErr.message : String(alterErr)}`
        );
      }
    }

    // Seed modules lookup table
    for (const mod of APP_MODULES) {
      await client.query(
        `INSERT INTO modules (key, label, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET label = EXCLUDED.label, description = EXCLUDED.description`,
        [mod.key, mod.label, mod.description]
      );
    }

    // Seed permissions lookup table
    for (const act of PERMISSION_ACTIONS) {
      await client.query(
        `INSERT INTO permissions (key, label)
         VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET label = EXCLUDED.label`,
        [act.key, act.label]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface PostgresSyncState {
  settingsHash: string;
  roles: Map<string, string>;
  users: Map<string, string>;
  sessions: Map<string, string>;
  auditIds: Set<string>;
  loginHistoryIds: Set<string>;
  compositions: Record<keyof VeloraDatabase['compositions'], Map<string, string>>;
  qualities: Map<string, string>;
}

export function createEmptySyncState(): PostgresSyncState {
  return {
    settingsHash: '',
    roles: new Map(),
    users: new Map(),
    sessions: new Map(),
    auditIds: new Set(),
    loginHistoryIds: new Set(),
    compositions: {
      packing: new Map(),
      count_warp: new Map(),
      count_weft: new Map(),
      fabric: new Map(),
      finisher_drawing_warp: new Map(),
      finisher_drawing_weft: new Map(),
      ply: new Map(),
      finisher_card_warp: new Map(),
      finisher_card_weft: new Map(),
      batch_warp: new Map(),
      batch_weft: new Map(),
      bag: new Map(),
    },
    qualities: new Map(),
  };
}

export function buildSyncState(db: VeloraDatabase): PostgresSyncState {
  const s = createEmptySyncState();
  s.settingsHash = rowHash(db.settings);
  for (const r of db.roles) s.roles.set(r.id, rowHash(r));
  for (const u of db.users) s.users.set(u.id, rowHash(u));
  for (const sess of db.sessions) s.sessions.set(sess.id, rowHash(sess));
  for (const a of db.auditLogs) s.auditIds.add(a.id);
  for (const l of db.loginHistory) s.loginHistoryIds.add(l.id);
  for (const key of Object.keys(s.compositions) as Array<keyof VeloraDatabase['compositions']>) {
    const map = s.compositions[key];
    for (const item of db.compositions[key]) {
      map.set(item.id, rowHash(item));
    }
  }
  for (const q of db.qualities) s.qualities.set(q.id, rowHash(q));
  return s;
}

export async function loadDatabaseFromPostgres(
  pool: pg.Pool
): Promise<{ db: VeloraDatabase; hasData: boolean; syncState: PostgresSyncState }> {
  const [
    rolesRes,
    rolePermsRes,
    usersRes,
    userRolesRes,
    userOverridesRes,
    sessionsRes,
    loginHistoryRes,
    auditLogsRes,
    settingsRes,
    packingRes,
    countWarpRes,
    countWeftRes,
    fabricRes,
    fdWarpRes,
    fdWeftRes,
    plyRes,
    fcWarpRes,
    fcWeftRes,
    batchWarpRes,
    batchWarpItemsRes,
    batchWeftRes,
    batchWeftItemsRes,
    bagRes,
    qualitiesRes,
    buyerDescRes,
  ] = await Promise.all([
    pool.query(`SELECT id, name, description, is_system, created_at, updated_at FROM roles ORDER BY created_at ASC, name ASC`),
    pool.query(`SELECT role_id, module_key, permission_key, allowed FROM role_permissions`),
    pool.query(`SELECT id, username, full_name, email, department, password_hash, status, failed_login_attempts, locked_until, last_login_at, is_archived, created_at, updated_at FROM users ORDER BY created_at ASC, username ASC`),
    pool.query(`SELECT user_id, role_id FROM user_roles`),
    pool.query(`SELECT user_id, module_key, permission_key, state FROM user_permission_overrides`),
    pool.query(
      `SELECT s.id, s.user_id, s.token_hash, s.ip_address, s.user_agent, s.created_at, s.last_activity_at, s.expires_at,
              u.username, u.full_name
       FROM active_sessions s
       JOIN users u ON u.id = s.user_id`
    ),
    pool.query(
      `SELECT id, user_id, username, outcome, ip_address, user_agent, reason, occurred_at
       FROM login_history
       ORDER BY occurred_at DESC
       LIMIT 2000`
    ),
    pool.query(
      `SELECT id, user_id, username, module_key, action, record_ref, details, ip_address, occurred_at
       FROM audit_logs
       ORDER BY occurred_at DESC
       LIMIT 5000`
    ),
    pool.query(
      `SELECT id, organization_name, plant_location, session_timeout_minutes, session_warning_minutes,
              max_failed_login_attempts, lockout_duration_minutes, default_standard_moisture, updated_at, updated_by
       FROM app_settings
       WHERE id = 1`
    ),
    pool.query(`SELECT * FROM composition_packing ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_count_warp ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_count_weft ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_fabric ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_finisher_drawing_warp ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_finisher_drawing_weft ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_ply ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_finisher_card_warp ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_finisher_card_weft ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_batch_warp ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_batch_warp_items ORDER BY id ASC`),
    pool.query(`SELECT * FROM composition_batch_weft ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM composition_batch_weft_items ORDER BY id ASC`),
    pool.query(`SELECT * FROM composition_bag ORDER BY code_no ASC`),
    pool.query(`SELECT * FROM qualities ORDER BY quality_code DESC`),
    pool.query(`SELECT * FROM quality_buyer_descriptions ORDER BY created_at ASC, id ASC`),
  ]);

  const roleMap = new Map<string, RoleRecord>();
  for (const row of rolesRes.rows) {
    const id = fromRoleUuid(String(row.id));
    roleMap.set(id, {
      id,
      name: String(row.name),
      description: String(row.description || ''),
      isSystem: Boolean(row.is_system),
      permissions: emptyPermissions(),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    });
  }

  for (const rp of rolePermsRes.rows) {
    const roleId = fromRoleUuid(String(rp.role_id));
    const role = roleMap.get(roleId);
    if (!role) continue;
    const modKey = String(rp.module_key) as ModuleKey;
    const permKey = String(rp.permission_key) as PermissionAction;
    if (!role.permissions[modKey]) role.permissions[modKey] = {};
    role.permissions[modKey][permKey] = Boolean(rp.allowed);
  }

  const userRolesMap = new Map<string, string[]>();
  for (const ur of userRolesRes.rows) {
    const uid = String(ur.user_id).toLowerCase();
    const rid = fromRoleUuid(String(ur.role_id));
    const list = userRolesMap.get(uid) || [];
    list.push(rid);
    userRolesMap.set(uid, list);
  }

  const userOverridesMap = new Map<string, UserPermissionOverrides>();
  for (const uo of userOverridesRes.rows) {
    const uid = String(uo.user_id).toLowerCase();
    const modKey = String(uo.module_key) as ModuleKey;
    const permKey = String(uo.permission_key) as PermissionAction;
    const state = String(uo.state) as OverrideState;
    const map = userOverridesMap.get(uid) || {};
    if (!map[modKey]) map[modKey] = {};
    map[modKey]![permKey] = state;
    userOverridesMap.set(uid, map);
  }

  const users: StoredUser[] = usersRes.rows.map((row) => {
    const id = String(row.id).toLowerCase();
    return {
      id,
      username: String(row.username),
      fullName: String(row.full_name),
      email: String(row.email),
      department: String(row.department || 'Operations'),
      passwordHash: String(row.password_hash),
      status: String(row.status) as UserAccountStatus,
      roleIds: userRolesMap.get(id) || [],
      permissionOverrides: userOverridesMap.get(id) || {},
      lastLoginAt: isoOrNull(row.last_login_at),
      failedLoginAttempts: num(row.failed_login_attempts, 0),
      lockedUntil: isoOrNull(row.locked_until),
      isArchived: Boolean(row.is_archived),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  });

  const sessions: StoredSession[] = sessionsRes.rows.map((row) => ({
    id: String(row.id).toLowerCase(),
    tokenHash: String(row.token_hash).trim(),
    userId: String(row.user_id).toLowerCase(),
    username: String(row.username),
    fullName: String(row.full_name),
    ipAddress: String(row.ip_address || ''),
    userAgent: String(row.user_agent || ''),
    createdAt: iso(row.created_at),
    lastActivityAt: iso(row.last_activity_at),
    expiresAt: iso(row.expires_at),
  }));

  const loginHistory: LoginHistoryEntry[] = loginHistoryRes.rows.map((row) => ({
    id: String(row.id).toLowerCase(),
    userId: row.user_id ? String(row.user_id).toLowerCase() : null,
    username: String(row.username),
    outcome: String(row.outcome) as LoginHistoryEntry['outcome'],
    ipAddress: String(row.ip_address || ''),
    userAgent: String(row.user_agent || ''),
    reason: String(row.reason || ''),
    timestamp: iso(row.occurred_at),
  }));

  const auditLogs: AuditLogEntry[] = auditLogsRes.rows.map((row) => ({
    id: String(row.id).toLowerCase(),
    userId: row.user_id ? String(row.user_id).toLowerCase() : null,
    username: String(row.username),
    module: String(row.module_key),
    action: String(row.action),
    recordRef: String(row.record_ref || ''),
    details: String(row.details || ''),
    ipAddress: String(row.ip_address || ''),
    timestamp: iso(row.occurred_at),
  }));

  const cfgSummary = getPostgresConfigSummary();
  const sRow = settingsRes.rows[0];
  const settings: AppSettings = sRow
    ? {
        organizationName: String(sRow.organization_name),
        plantLocation: String(sRow.plant_location),
        sessionTimeoutMinutes: num(sRow.session_timeout_minutes, 15),
        sessionWarningMinutes: num(sRow.session_warning_minutes, 2),
        maxFailedLoginAttempts: num(sRow.max_failed_login_attempts, 5),
        lockoutDurationMinutes: num(sRow.lockout_duration_minutes, 5),
        defaultStandardMoisture: num(sRow.default_standard_moisture, 17.5),
        databaseTargetName: cfgSummary.database,
        updatedAt: iso(sRow.updated_at),
        updatedBy: String(sRow.updated_by || 'System'),
      }
    : {
        organizationName: 'Bally Jute Company Limited',
        plantLocation: 'Howrah, West Bengal',
        sessionTimeoutMinutes: 15,
        sessionWarningMinutes: 2,
        maxFailedLoginAttempts: 5,
        lockoutDurationMinutes: 5,
        defaultStandardMoisture: 17.5,
        databaseTargetName: cfgSummary.database,
        updatedAt: new Date().toISOString(),
        updatedBy: 'System',
      };

  const packing: PackingComposition[] = packingRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    quantity: num(r.quantity),
    uom: String(r.uom),
    type: String(r.quality_type),
    packageForm: String(r.package_form),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const count_warp: CountComposition[] = countWarpRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    count: num(r.warp_count),
    numberOfPly: numOrNull(r.number_of_ply),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const count_weft: CountComposition[] = countWeftRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    count: num(r.weft_count),
    numberOfPly: numOrNull(r.number_of_ply),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const fabric: FabricComposition[] = fabricRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    quality: String(r.quality),
    noOfThreads: numOrNull(r.no_of_threads),
    cgsWidth: numOrNull(r.cgs_width),
    cgsEnds: numOrNull(r.cgs_ends),
    cgsPicks: numOrNull(r.cgs_picks),
    cgsGsm: numOrNull(r.cgs_gsm),
    cgsGmsMtr: numOrNull(r.cgs_gms_mtr),
    fpsWidth: numOrNull(r.fps_width),
    fpsEnds: numOrNull(r.fps_ends),
    fpsPicks: numOrNull(r.fps_picks),
    fpsOzsYd: numOrNull(r.fps_ozs_yd),
    weightOz: numOrNull(r.weight_oz),
    lengthInch: numOrNull(r.length_inch),
    warpPct: numOrNull(r.warp_pct),
    weftPct: numOrNull(r.weft_pct),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const mapSliver = (r: Record<string, unknown>, countCol: string): SliverComposition => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    count: num(r[countCol]),
    sliverWeightLbs: num(r.sliver_weight_lbs),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  });

  const finisher_drawing_warp = fdWarpRes.rows.map((r) => mapSliver(r, 'warp_count'));
  const finisher_drawing_weft = fdWeftRes.rows.map((r) => mapSliver(r, 'weft_count'));
  const finisher_card_warp = fcWarpRes.rows.map((r) => mapSliver(r, 'warp_count'));
  const finisher_card_weft = fcWeftRes.rows.map((r) => mapSliver(r, 'weft_count'));

  const ply: PlyComposition[] = plyRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    count: num(r.count),
    ply: num(r.ply, 1),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const groupBatchItems = (rows: Array<Record<string, unknown>>): Map<string, BatchLineItem[]> => {
    const map = new Map<string, BatchLineItem[]>();
    for (const item of rows) {
      const bid = String(item.batch_id).toLowerCase();
      const list = map.get(bid) || [];
      list.push({
        batch: String(item.batch_grade),
        percentage: num(item.percentage),
        juteReqd: num(item.jute_reqd),
      });
      map.set(bid, list);
    }
    return map;
  };

  const bwItems = groupBatchItems(batchWarpItemsRes.rows);
  const bwfItems = groupBatchItems(batchWeftItemsRes.rows);

  const batch_warp: BatchComposition[] = batchWarpRes.rows.map((r) => {
    const id = String(r.id).toLowerCase();
    return {
      id,
      codeNo: num(r.code_no),
      count: num(r.warp_count),
      batchName: String(r.batch_name),
      items: bwItems.get(id) || [],
      totalPercentage: num(r.total_percentage),
      totalJuteReqd: num(r.total_jute_reqd),
      isActive: Boolean(r.is_active),
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      createdBy: String(r.created_by || 'System'),
      updatedBy: String(r.updated_by || 'System'),
    };
  });

  const batch_weft: BatchComposition[] = batchWeftRes.rows.map((r) => {
    const id = String(r.id).toLowerCase();
    return {
      id,
      codeNo: num(r.code_no),
      count: num(r.weft_count),
      batchName: String(r.batch_name),
      items: bwfItems.get(id) || [],
      totalPercentage: num(r.total_percentage),
      totalJuteReqd: num(r.total_jute_reqd),
      isActive: Boolean(r.is_active),
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      createdBy: String(r.created_by || 'System'),
      updatedBy: String(r.updated_by || 'System'),
    };
  });

  const bag: BagComposition[] = bagRes.rows.map((r) => ({
    id: String(r.id).toLowerCase(),
    codeNo: num(r.code_no),
    bagType: String(r.bag_type) as BagType,
    cgsLengthCms: num(r.cgs_length_cms),
    cgsWidth1Cms: num(r.cgs_width1_cms),
    cgsWidth2Cms: numOrNull(r.cgs_width2_cms),
    gmsPerBag: num(r.gms_per_bag),
    fpsLengthInch: num(r.fps_length_inch),
    fpsWidth1Inch: num(r.fps_width1_inch),
    fpsWidth2Inch: numOrNull(r.fps_width2_inch),
    ozsPerBag: num(r.ozs_per_bag),
    isActive: Boolean(r.is_active),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    createdBy: String(r.created_by || 'System'),
    updatedBy: String(r.updated_by || 'System'),
  }));

  const buyerDescMap = new Map<string, BuyerDescriptionEntry[]>();
  for (const row of buyerDescRes.rows) {
    const qid = String(row.quality_id).toLowerCase();
    const list = buyerDescMap.get(qid) || [];
    list.push({
      id: String(row.id).toLowerCase(),
      description: String(row.description),
      createdAt: iso(row.created_at),
      createdBy: String(row.created_by || 'System'),
      updatedAt: iso(row.updated_at),
      updatedBy: String(row.updated_by || 'System'),
    });
    buyerDescMap.set(qid, list);
  }

  const qualities: QualityRecord[] = qualitiesRes.rows.map((r) => {
    const id = String(r.id).toLowerCase();
    const base: QualityRecord = {
      id,
      qualityCode: num(r.quality_code),
      oldQualityCode: String(r.old_quality_code || ''),
      endProduct: String(r.end_product) as EndProduct,
      oddQuality: Boolean(r.odd_quality),
      qualityGroup: String(r.quality_group || ''),
      groupDescription: String(r.group_description || ''),
      baleWeightKgs: numOrNull(r.bale_weight_kgs),
      packsheetWeightKgs: numOrNull(r.packsheet_weight_kgs),
      qualityNameCgs: String(r.quality_name_cgs || ''),
      qualityNameFps: String(r.quality_name_fps || ''),
      hsnCode: String(r.hsn_code || ''),
      batchCode: String(r.batch_code || ''),
      standardMoisture: numOrNull(r.standard_moisture),
      noOfChatak: numOrNull(r.no_of_chatak),
      chatakConversionRate: numOrNull(r.chatak_conversion_rate),
      twistPerInch: numOrNull(r.twist_per_inch),
      targetEfficiency: numOrNull(r.target_efficiency),
      deliverySpeedRpm: numOrNull(r.delivery_speed_rpm),
      calculationShot: numOrNull(r.calculation_shot),
      rate: numOrNull(r.rate),
      effectiveFrom: dateOnly(r.effective_from),
      targetProductionDoffKg: numOrNull(r.target_production_doff_kg),
      targetProdPerMachineKg: numOrNull(r.target_prod_per_machine_kg),
      standardProduction: numOrNull(r.standard_production),
      standardSpindles: numOrNull(r.standard_spindles),
      inputOutputRatio: numOrNull(r.input_output_ratio),
      factor: numOrNull(r.factor),
      swTwReqdPerYard: numOrNull(r.sw_tw_reqd_per_yard),
      finisherLength: numOrNull(r.finisher_length),
      cgsQualityWarp: String(r.cgs_quality_warp || ''),
      fpsQualityWarp: String(r.fps_quality_warp || ''),
      cgsQualityWeft: String(r.cgs_quality_weft || ''),
      fpsQualityWeft: String(r.fps_quality_weft || ''),
      cutLength: numOrNull(r.cut_length),
      totalEnds: numOrNull(r.total_ends),
      pCode: num(r.p_code, 0),
      fCode: num(r.f_code, 0),
      wasCode: num(r.was_code, 0),
      wfsCode: num(r.wfs_code, 0),
      tCode: num(r.t_code, 0),
      wadCode: num(r.wad_code, 0),
      wfdCode: num(r.wfd_code, 0),
      wafCode: num(r.waf_code, 0),
      wffCode: num(r.wff_code, 0),
      wabCode: num(r.wab_code, 0),
      wfbCode: num(r.wfb_code, 0),
      bCode: num(r.b_code, 0),
      codeDescription: String(r.code_description || ''),
      status: String(r.status) as QualityStatus,
      approvalReason: String(r.approval_reason || ''),
      approvedBy: String(r.approved_by || ''),
      approvedAt: isoOrNull(r.approved_at),
      buyerDescriptions: buyerDescMap.get(id) || [],
      isActive: Boolean(r.is_active),
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      createdBy: String(r.created_by || 'System'),
      updatedBy: String(r.updated_by || 'System'),
    };
    if (!base.codeDescription) {
      base.codeDescription = buildCodeDescription(base);
    }
    return base;
  });

  const db: VeloraDatabase = {
    schemaVersion: 2,
    users,
    roles: Array.from(roleMap.values()),
    sessions,
    loginHistory,
    auditLogs,
    settings,
    compositions: {
      packing,
      count_warp,
      count_weft,
      fabric,
      finisher_drawing_warp,
      finisher_drawing_weft,
      ply,
      finisher_card_warp,
      finisher_card_weft,
      batch_warp,
      batch_weft,
      bag,
    },
    qualities,
  };

  const hasAnyCompositions = Object.values(db.compositions).some((arr) => arr.length > 0);
  const hasData =
    db.roles.length > 0 ||
    db.users.length > 0 ||
    db.qualities.length > 0 ||
    hasAnyCompositions ||
    Boolean(sRow);

  return { db, hasData, syncState: buildSyncState(db) };
}

/**
 * Diff-aware atomic transactional sync of VeloraDatabase into all 27 PostgreSQL tables.
 * Uses only parameterized queries and returns a fresh PostgresSyncState ONLY after COMMIT succeeds.
 */
export async function syncDatabaseToPostgres(
  pool: pg.Pool,
  prev: PostgresSyncState,
  db: VeloraDatabase
): Promise<PostgresSyncState> {
  const client = await pool.connect();
  const next = buildSyncState(db);

  try {
    await client.query('BEGIN');

    // 1. Settings
    if (next.settingsHash !== prev.settingsHash) {
      await client.query(
        `INSERT INTO app_settings (
           id, organization_name, plant_location, session_timeout_minutes, session_warning_minutes,
           max_failed_login_attempts, lockout_duration_minutes, default_standard_moisture, updated_at, updated_by
         ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           organization_name = EXCLUDED.organization_name,
           plant_location = EXCLUDED.plant_location,
           session_timeout_minutes = EXCLUDED.session_timeout_minutes,
           session_warning_minutes = EXCLUDED.session_warning_minutes,
           max_failed_login_attempts = EXCLUDED.max_failed_login_attempts,
           lockout_duration_minutes = EXCLUDED.lockout_duration_minutes,
           default_standard_moisture = EXCLUDED.default_standard_moisture,
           updated_at = EXCLUDED.updated_at,
           updated_by = EXCLUDED.updated_by`,
        [
          clip(db.settings.organizationName, 150),
          clip(db.settings.plantLocation, 150),
          Math.min(Math.max(Math.round(num(db.settings.sessionTimeoutMinutes, 15)), 5), 60),
          Math.min(Math.max(Math.round(num(db.settings.sessionWarningMinutes, 2)), 1), 10),
          Math.max(1, Math.round(num(db.settings.maxFailedLoginAttempts, 5))),
          Math.max(1, Math.round(num(db.settings.lockoutDurationMinutes, 5))),
          num(db.settings.defaultStandardMoisture, 17.5),
          iso(db.settings.updatedAt),
          clip(db.settings.updatedBy || 'System', 60),
        ]
      );
    }

    // 2. Roles & role_permissions (upsert BEFORE user_roles)
    const validRoleIds = new Set(db.roles.map((r) => r.id));
    for (const r of db.roles) {
      if (prev.roles.get(r.id) === next.roles.get(r.id)) continue;
      const roleUuid = toUuid(r.id);
      await client.query(
        `INSERT INTO roles (id, name, description, is_system, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           is_system = EXCLUDED.is_system,
           updated_at = EXCLUDED.updated_at`,
        [roleUuid, clip(r.name, 80), String(r.description || ''), Boolean(r.isSystem), iso(r.createdAt), iso(r.updatedAt)]
      );

      await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleUuid]);
      for (const mod of APP_MODULES) {
        const modPerms = r.permissions?.[mod.key];
        if (!modPerms) continue;
        for (const act of PERMISSION_ACTIONS) {
          const allowed = Boolean(modPerms[act.key]);
          if (!allowed) continue;
          await client.query(
            `INSERT INTO role_permissions (role_id, module_key, permission_key, allowed)
             VALUES ($1, $2, $3, TRUE)
             ON CONFLICT (role_id, module_key, permission_key) DO UPDATE SET allowed = EXCLUDED.allowed`,
            [roleUuid, mod.key, act.key]
          );
        }
      }
    }

    // 3. Users, user_roles, user_permission_overrides
    const validUserUuids = new Set<string>();
    for (const u of db.users) {
      const userUuid = toUuid(u.id);
      validUserUuids.add(userUuid);
      if (prev.users.get(u.id) === next.users.get(u.id)) continue;

      await client.query(
        `INSERT INTO users (
           id, username, full_name, email, department, password_hash, status,
           failed_login_attempts, locked_until, last_login_at, is_archived, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           username = EXCLUDED.username,
           full_name = EXCLUDED.full_name,
           email = EXCLUDED.email,
           department = EXCLUDED.department,
           password_hash = EXCLUDED.password_hash,
           status = EXCLUDED.status,
           failed_login_attempts = EXCLUDED.failed_login_attempts,
           locked_until = EXCLUDED.locked_until,
           last_login_at = EXCLUDED.last_login_at,
           is_archived = EXCLUDED.is_archived,
           updated_at = EXCLUDED.updated_at`,
        [
          userUuid,
          clip(u.username.toLowerCase(), 40),
          clip(u.fullName, 120),
          clip(u.email.toLowerCase(), 160),
          clip(u.department || 'Operations', 100),
          u.passwordHash,
          u.status,
          Math.max(0, Math.round(num(u.failedLoginAttempts, 0))),
          isoOrNull(u.lockedUntil),
          isoOrNull(u.lastLoginAt),
          Boolean(u.isArchived),
          iso(u.createdAt),
          iso(u.updatedAt),
        ]
      );

      await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [userUuid]);
      const seenRoleUuids = new Set<string>();
      for (const rid of u.roleIds) {
        if (!validRoleIds.has(rid)) continue;
        const rUuid = toUuid(rid);
        if (seenRoleUuids.has(rUuid)) continue;
        seenRoleUuids.add(rUuid);
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userUuid, rUuid]
        );
      }

      await client.query(`DELETE FROM user_permission_overrides WHERE user_id = $1`, [userUuid]);
      const overrides = u.permissionOverrides || {};
      for (const mod of APP_MODULES) {
        const mo = overrides[mod.key];
        if (!mo) continue;
        for (const act of PERMISSION_ACTIONS) {
          const state = mo[act.key];
          if (state === 'allow' || state === 'deny') {
            await client.query(
              `INSERT INTO user_permission_overrides (user_id, module_key, permission_key, state)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (user_id, module_key, permission_key) DO UPDATE SET state = EXCLUDED.state`,
              [userUuid, mod.key, act.key, state]
            );
          }
        }
      }
    }

    // Remove deleted users (before removing deleted roles due to RESTRICT)
    for (const oldId of prev.users.keys()) {
      if (!next.users.has(oldId)) {
        await client.query(`DELETE FROM users WHERE id = $1`, [toUuid(oldId)]);
      }
    }

    // Remove deleted roles (delete user_roles refs first just in case)
    for (const oldRoleId of prev.roles.keys()) {
      if (!next.roles.has(oldRoleId)) {
        const rUuid = toUuid(oldRoleId);
        await client.query(`DELETE FROM user_roles WHERE role_id = $1`, [rUuid]);
        await client.query(`DELETE FROM roles WHERE id = $1`, [rUuid]);
      }
    }

    // 4. Active Sessions (DELETE removed BEFORE insert/update to honor UNIQUE(user_id))
    for (const oldSessId of prev.sessions.keys()) {
      if (!next.sessions.has(oldSessId)) {
        await client.query(`DELETE FROM active_sessions WHERE id = $1`, [toUuid(oldSessId)]);
      }
    }
    for (const s of db.sessions) {
      if (prev.sessions.get(s.id) === next.sessions.get(s.id)) continue;
      const uUuid = toUuid(s.userId);
      if (!validUserUuids.has(uUuid)) continue;
      // Clear any stale row for the same user_id (different session id) before upsert
      await client.query(`DELETE FROM active_sessions WHERE user_id = $1 AND id <> $2`, [uUuid, toUuid(s.id)]);
      await client.query(
        `INSERT INTO active_sessions (
           id, user_id, token_hash, ip_address, user_agent, created_at, last_activity_at, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           token_hash = EXCLUDED.token_hash,
           ip_address = EXCLUDED.ip_address,
           user_agent = EXCLUDED.user_agent,
           last_activity_at = EXCLUDED.last_activity_at,
           expires_at = EXCLUDED.expires_at`,
        [
          toUuid(s.id),
          uUuid,
          clip(s.tokenHash, 64),
          clip(s.ipAddress, 64),
          clip(s.userAgent, 240),
          iso(s.createdAt),
          iso(s.lastActivityAt),
          iso(s.expiresAt),
        ]
      );
    }

    // 5. Append-only Login History
    for (const h of db.loginHistory) {
      if (prev.loginHistoryIds.has(h.id)) continue;
      const uUuid = h.userId ? toUuid(h.userId) : null;
      await client.query(
        `INSERT INTO login_history (id, user_id, username, outcome, ip_address, user_agent, reason, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          toUuid(h.id),
          uUuid && validUserUuids.has(uUuid) ? uUuid : null,
          clip(h.username, 60),
          h.outcome,
          clip(h.ipAddress, 64),
          clip(h.userAgent, 240),
          String(h.reason || ''),
          iso(h.timestamp),
        ]
      );
    }

    // 6. Append-only Audit Logs
    for (const a of db.auditLogs) {
      if (prev.auditIds.has(a.id)) continue;
      const uUuid = a.userId ? toUuid(a.userId) : null;
      await client.query(
        `INSERT INTO audit_logs (id, user_id, username, module_key, action, record_ref, details, ip_address, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          toUuid(a.id),
          uUuid && validUserUuids.has(uUuid) ? uUuid : null,
          clip(a.username, 60),
          clip(a.module, 50),
          clip(a.action, 60),
          clip(a.recordRef, 120),
          String(a.details || ''),
          clip(a.ipAddress, 64),
          iso(a.timestamp),
        ]
      );
    }

    // 7. All 12 Composition Masters (+ 2 batch line-item child tables)
    for (const oldId of prev.compositions.packing.keys()) {
      if (!next.compositions.packing.has(oldId)) {
        await client.query(`DELETE FROM composition_packing WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const p of db.compositions.packing) {
      if (prev.compositions.packing.get(p.id) === next.compositions.packing.get(p.id)) continue;
      await client.query(
        `INSERT INTO composition_packing (id, code_no, quantity, uom, quality_type, package_form, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, quantity = EXCLUDED.quantity, uom = EXCLUDED.uom,
           quality_type = EXCLUDED.quality_type, package_form = EXCLUDED.package_form,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(p.id), p.codeNo, p.quantity, clip(p.uom, 30), clip(p.type, 40), clip(p.packageForm, 50), Boolean(p.isActive), iso(p.createdAt), iso(p.updatedAt), clip(p.createdBy, 60), clip(p.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.count_warp.keys()) {
      if (!next.compositions.count_warp.has(oldId)) {
        await client.query(`DELETE FROM composition_count_warp WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const c of db.compositions.count_warp) {
      if (prev.compositions.count_warp.get(c.id) === next.compositions.count_warp.get(c.id)) continue;
      await client.query(
        `INSERT INTO composition_count_warp (id, code_no, warp_count, number_of_ply, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, warp_count = EXCLUDED.warp_count, number_of_ply = EXCLUDED.number_of_ply,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(c.id), c.codeNo, c.count, c.numberOfPly, Boolean(c.isActive), iso(c.createdAt), iso(c.updatedAt), clip(c.createdBy, 60), clip(c.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.count_weft.keys()) {
      if (!next.compositions.count_weft.has(oldId)) {
        await client.query(`DELETE FROM composition_count_weft WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const c of db.compositions.count_weft) {
      if (prev.compositions.count_weft.get(c.id) === next.compositions.count_weft.get(c.id)) continue;
      await client.query(
        `INSERT INTO composition_count_weft (id, code_no, weft_count, number_of_ply, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, weft_count = EXCLUDED.weft_count, number_of_ply = EXCLUDED.number_of_ply,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(c.id), c.codeNo, c.count, c.numberOfPly, Boolean(c.isActive), iso(c.createdAt), iso(c.updatedAt), clip(c.createdBy, 60), clip(c.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.fabric.keys()) {
      if (!next.compositions.fabric.has(oldId)) {
        await client.query(`DELETE FROM composition_fabric WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const f of db.compositions.fabric) {
      if (prev.compositions.fabric.get(f.id) === next.compositions.fabric.get(f.id)) continue;
      await client.query(
        `INSERT INTO composition_fabric (
           id, code_no, quality, no_of_threads, cgs_width, cgs_ends, cgs_picks, cgs_gsm, cgs_gms_mtr,
           fps_width, fps_ends, fps_picks, fps_ozs_yd, weight_oz, length_inch, warp_pct, weft_pct,
           is_active, created_at, updated_at, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, quality = EXCLUDED.quality, no_of_threads = EXCLUDED.no_of_threads,
           cgs_width = EXCLUDED.cgs_width, cgs_ends = EXCLUDED.cgs_ends, cgs_picks = EXCLUDED.cgs_picks,
           cgs_gsm = EXCLUDED.cgs_gsm, cgs_gms_mtr = EXCLUDED.cgs_gms_mtr,
           fps_width = EXCLUDED.fps_width, fps_ends = EXCLUDED.fps_ends, fps_picks = EXCLUDED.fps_picks,
           fps_ozs_yd = EXCLUDED.fps_ozs_yd, weight_oz = EXCLUDED.weight_oz, length_inch = EXCLUDED.length_inch,
           warp_pct = EXCLUDED.warp_pct, weft_pct = EXCLUDED.weft_pct,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [
          toUuid(f.id), f.codeNo, clip(f.quality, 80), f.noOfThreads,
          f.cgsWidth, f.cgsEnds, f.cgsPicks, f.cgsGsm, f.cgsGmsMtr,
          f.fpsWidth, f.fpsEnds, f.fpsPicks, f.fpsOzsYd, f.weightOz, f.lengthInch, f.warpPct, f.weftPct,
          Boolean(f.isActive), iso(f.createdAt), iso(f.updatedAt), clip(f.createdBy, 60), clip(f.updatedBy, 60),
        ]
      );
    }

    for (const oldId of prev.compositions.finisher_drawing_warp.keys()) {
      if (!next.compositions.finisher_drawing_warp.has(oldId)) {
        await client.query(`DELETE FROM composition_finisher_drawing_warp WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const s of db.compositions.finisher_drawing_warp) {
      if (prev.compositions.finisher_drawing_warp.get(s.id) === next.compositions.finisher_drawing_warp.get(s.id)) continue;
      await client.query(
        `INSERT INTO composition_finisher_drawing_warp (id, code_no, warp_count, sliver_weight_lbs, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, warp_count = EXCLUDED.warp_count, sliver_weight_lbs = EXCLUDED.sliver_weight_lbs,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(s.id), s.codeNo, s.count, s.sliverWeightLbs, Boolean(s.isActive), iso(s.createdAt), iso(s.updatedAt), clip(s.createdBy, 60), clip(s.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.finisher_drawing_weft.keys()) {
      if (!next.compositions.finisher_drawing_weft.has(oldId)) {
        await client.query(`DELETE FROM composition_finisher_drawing_weft WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const s of db.compositions.finisher_drawing_weft) {
      if (prev.compositions.finisher_drawing_weft.get(s.id) === next.compositions.finisher_drawing_weft.get(s.id)) continue;
      await client.query(
        `INSERT INTO composition_finisher_drawing_weft (id, code_no, weft_count, sliver_weight_lbs, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, weft_count = EXCLUDED.weft_count, sliver_weight_lbs = EXCLUDED.sliver_weight_lbs,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(s.id), s.codeNo, s.count, s.sliverWeightLbs, Boolean(s.isActive), iso(s.createdAt), iso(s.updatedAt), clip(s.createdBy, 60), clip(s.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.ply.keys()) {
      if (!next.compositions.ply.has(oldId)) {
        await client.query(`DELETE FROM composition_ply WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const t of db.compositions.ply) {
      if (prev.compositions.ply.get(t.id) === next.compositions.ply.get(t.id)) continue;
      await client.query(
        `INSERT INTO composition_ply (id, code_no, count, ply, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, count = EXCLUDED.count, ply = EXCLUDED.ply,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(t.id), t.codeNo, t.count, t.ply, Boolean(t.isActive), iso(t.createdAt), iso(t.updatedAt), clip(t.createdBy, 60), clip(t.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.finisher_card_warp.keys()) {
      if (!next.compositions.finisher_card_warp.has(oldId)) {
        await client.query(`DELETE FROM composition_finisher_card_warp WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const s of db.compositions.finisher_card_warp) {
      if (prev.compositions.finisher_card_warp.get(s.id) === next.compositions.finisher_card_warp.get(s.id)) continue;
      await client.query(
        `INSERT INTO composition_finisher_card_warp (id, code_no, warp_count, sliver_weight_lbs, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, warp_count = EXCLUDED.warp_count, sliver_weight_lbs = EXCLUDED.sliver_weight_lbs,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(s.id), s.codeNo, s.count, s.sliverWeightLbs, Boolean(s.isActive), iso(s.createdAt), iso(s.updatedAt), clip(s.createdBy, 60), clip(s.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.finisher_card_weft.keys()) {
      if (!next.compositions.finisher_card_weft.has(oldId)) {
        await client.query(`DELETE FROM composition_finisher_card_weft WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const s of db.compositions.finisher_card_weft) {
      if (prev.compositions.finisher_card_weft.get(s.id) === next.compositions.finisher_card_weft.get(s.id)) continue;
      await client.query(
        `INSERT INTO composition_finisher_card_weft (id, code_no, weft_count, sliver_weight_lbs, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, weft_count = EXCLUDED.weft_count, sliver_weight_lbs = EXCLUDED.sliver_weight_lbs,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [toUuid(s.id), s.codeNo, s.count, s.sliverWeightLbs, Boolean(s.isActive), iso(s.createdAt), iso(s.updatedAt), clip(s.createdBy, 60), clip(s.updatedBy, 60)]
      );
    }

    for (const oldId of prev.compositions.batch_warp.keys()) {
      if (!next.compositions.batch_warp.has(oldId)) {
        await client.query(`DELETE FROM composition_batch_warp WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const b of db.compositions.batch_warp) {
      if (prev.compositions.batch_warp.get(b.id) === next.compositions.batch_warp.get(b.id)) continue;
      const bUuid = toUuid(b.id);
      await client.query(
        `INSERT INTO composition_batch_warp (id, code_no, warp_count, batch_name, total_percentage, total_jute_reqd, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, warp_count = EXCLUDED.warp_count, batch_name = EXCLUDED.batch_name,
           total_percentage = EXCLUDED.total_percentage, total_jute_reqd = EXCLUDED.total_jute_reqd,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [bUuid, b.codeNo, b.count, clip(b.batchName, 80), b.totalPercentage, b.totalJuteReqd, Boolean(b.isActive), iso(b.createdAt), iso(b.updatedAt), clip(b.createdBy, 60), clip(b.updatedBy, 60)]
      );
      await client.query(`DELETE FROM composition_batch_warp_items WHERE batch_id = $1`, [bUuid]);
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        await client.query(
          `INSERT INTO composition_batch_warp_items (id, batch_id, batch_grade, percentage, jute_reqd)
           VALUES ($1,$2,$3,$4,$5)`,
          [toUuid(`${b.id}:item:${i}`), bUuid, clip(it.batch, 100), it.percentage, it.juteReqd]
        );
      }
    }

    for (const oldId of prev.compositions.batch_weft.keys()) {
      if (!next.compositions.batch_weft.has(oldId)) {
        await client.query(`DELETE FROM composition_batch_weft WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const b of db.compositions.batch_weft) {
      if (prev.compositions.batch_weft.get(b.id) === next.compositions.batch_weft.get(b.id)) continue;
      const bUuid = toUuid(b.id);
      await client.query(
        `INSERT INTO composition_batch_weft (id, code_no, weft_count, batch_name, total_percentage, total_jute_reqd, is_active, created_at, updated_at, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, weft_count = EXCLUDED.weft_count, batch_name = EXCLUDED.batch_name,
           total_percentage = EXCLUDED.total_percentage, total_jute_reqd = EXCLUDED.total_jute_reqd,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [bUuid, b.codeNo, b.count, clip(b.batchName, 80), b.totalPercentage, b.totalJuteReqd, Boolean(b.isActive), iso(b.createdAt), iso(b.updatedAt), clip(b.createdBy, 60), clip(b.updatedBy, 60)]
      );
      await client.query(`DELETE FROM composition_batch_weft_items WHERE batch_id = $1`, [bUuid]);
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        await client.query(
          `INSERT INTO composition_batch_weft_items (id, batch_id, batch_grade, percentage, jute_reqd)
           VALUES ($1,$2,$3,$4,$5)`,
          [toUuid(`${b.id}:item:${i}`), bUuid, clip(it.batch, 100), it.percentage, it.juteReqd]
        );
      }
    }

    for (const oldId of prev.compositions.bag.keys()) {
      if (!next.compositions.bag.has(oldId)) {
        await client.query(`DELETE FROM composition_bag WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const bg of db.compositions.bag) {
      if (prev.compositions.bag.get(bg.id) === next.compositions.bag.get(bg.id)) continue;
      await client.query(
        `INSERT INTO composition_bag (
           id, code_no, bag_type, cgs_length_cms, cgs_width1_cms, cgs_width2_cms, gms_per_bag,
           fps_length_inch, fps_width1_inch, fps_width2_inch, ozs_per_bag,
           is_active, created_at, updated_at, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (id) DO UPDATE SET
           code_no = EXCLUDED.code_no, bag_type = EXCLUDED.bag_type,
           cgs_length_cms = EXCLUDED.cgs_length_cms, cgs_width1_cms = EXCLUDED.cgs_width1_cms,
           cgs_width2_cms = EXCLUDED.cgs_width2_cms, gms_per_bag = EXCLUDED.gms_per_bag,
           fps_length_inch = EXCLUDED.fps_length_inch, fps_width1_inch = EXCLUDED.fps_width1_inch,
           fps_width2_inch = EXCLUDED.fps_width2_inch, ozs_per_bag = EXCLUDED.ozs_per_bag,
           is_active = EXCLUDED.is_active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [
          toUuid(bg.id), bg.codeNo, bg.bagType,
          bg.cgsLengthCms, bg.cgsWidth1Cms, bg.cgsWidth2Cms, bg.gmsPerBag,
          bg.fpsLengthInch, bg.fpsWidth1Inch, bg.fpsWidth2Inch, bg.ozsPerBag,
          Boolean(bg.isActive), iso(bg.createdAt), iso(bg.updatedAt), clip(bg.createdBy, 60), clip(bg.updatedBy, 60),
        ]
      );
    }

    // 8. Qualities & quality_buyer_descriptions
    for (const oldId of prev.qualities.keys()) {
      if (!next.qualities.has(oldId)) {
        await client.query(`DELETE FROM qualities WHERE id = $1`, [toUuid(oldId)]);
      }
    }
    for (const q of db.qualities) {
      if (prev.qualities.get(q.id) === next.qualities.get(q.id)) continue;
      const qUuid = toUuid(q.id);
      await client.query(
        `INSERT INTO qualities (
           id, quality_code, old_quality_code, end_product, odd_quality, quality_group, group_description,
           bale_weight_kgs, packsheet_weight_kgs, quality_name_cgs, quality_name_fps, hsn_code, batch_code,
           standard_moisture, no_of_chatak, chatak_conversion_rate, twist_per_inch, target_efficiency,
           delivery_speed_rpm, calculation_shot, rate, effective_from, target_production_doff_kg,
           target_prod_per_machine_kg, standard_production, standard_spindles, input_output_ratio,
           factor, sw_tw_reqd_per_yard, finisher_length,
           cgs_quality_warp, fps_quality_warp, cgs_quality_weft, fps_quality_weft, cut_length, total_ends,
           p_code, f_code, was_code, wfs_code, t_code, wad_code, wfd_code, waf_code, wff_code, wab_code, wfb_code, b_code,
           code_description, status, approval_reason, approved_by, approved_at,
           is_active, created_at, updated_at, created_by, updated_by
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
           $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,
           $41,$42,$43,$44,$45,$46,$47,$48,$49,$50,$51,$52,$53,$54,$55,$56,$57,$58
         )
         ON CONFLICT (id) DO UPDATE SET
           quality_code = EXCLUDED.quality_code, old_quality_code = EXCLUDED.old_quality_code,
           end_product = EXCLUDED.end_product, odd_quality = EXCLUDED.odd_quality,
           quality_group = EXCLUDED.quality_group, group_description = EXCLUDED.group_description,
           bale_weight_kgs = EXCLUDED.bale_weight_kgs, packsheet_weight_kgs = EXCLUDED.packsheet_weight_kgs,
           quality_name_cgs = EXCLUDED.quality_name_cgs, quality_name_fps = EXCLUDED.quality_name_fps,
           hsn_code = EXCLUDED.hsn_code, batch_code = EXCLUDED.batch_code,
           standard_moisture = EXCLUDED.standard_moisture, no_of_chatak = EXCLUDED.no_of_chatak,
           chatak_conversion_rate = EXCLUDED.chatak_conversion_rate, twist_per_inch = EXCLUDED.twist_per_inch,
           target_efficiency = EXCLUDED.target_efficiency, delivery_speed_rpm = EXCLUDED.delivery_speed_rpm,
           calculation_shot = EXCLUDED.calculation_shot, rate = EXCLUDED.rate,
           effective_from = EXCLUDED.effective_from, target_production_doff_kg = EXCLUDED.target_production_doff_kg,
           target_prod_per_machine_kg = EXCLUDED.target_prod_per_machine_kg,
           standard_production = EXCLUDED.standard_production, standard_spindles = EXCLUDED.standard_spindles,
           input_output_ratio = EXCLUDED.input_output_ratio, factor = EXCLUDED.factor,
           sw_tw_reqd_per_yard = EXCLUDED.sw_tw_reqd_per_yard, finisher_length = EXCLUDED.finisher_length,
           cgs_quality_warp = EXCLUDED.cgs_quality_warp, fps_quality_warp = EXCLUDED.fps_quality_warp,
           cgs_quality_weft = EXCLUDED.cgs_quality_weft, fps_quality_weft = EXCLUDED.fps_quality_weft,
           cut_length = EXCLUDED.cut_length, total_ends = EXCLUDED.total_ends,
           p_code = EXCLUDED.p_code, f_code = EXCLUDED.f_code, was_code = EXCLUDED.was_code,
           wfs_code = EXCLUDED.wfs_code, t_code = EXCLUDED.t_code, wad_code = EXCLUDED.wad_code,
           wfd_code = EXCLUDED.wfd_code, waf_code = EXCLUDED.waf_code, wff_code = EXCLUDED.wff_code,
           wab_code = EXCLUDED.wab_code, wfb_code = EXCLUDED.wfb_code, b_code = EXCLUDED.b_code,
           code_description = EXCLUDED.code_description, status = EXCLUDED.status,
           approval_reason = EXCLUDED.approval_reason, approved_by = EXCLUDED.approved_by,
           approved_at = EXCLUDED.approved_at, is_active = EXCLUDED.is_active,
           updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [
          qUuid, q.qualityCode, clip(q.oldQualityCode, 40), clip(q.endProduct, 40), Boolean(q.oddQuality),
          clip(q.qualityGroup, 80), String(q.groupDescription || ''),
          q.baleWeightKgs, q.packsheetWeightKgs, String(q.qualityNameCgs || ''), String(q.qualityNameFps || ''),
          clip(q.hsnCode, 20), clip(q.batchCode, 80),
          q.standardMoisture, q.noOfChatak, q.chatakConversionRate, q.twistPerInch, q.targetEfficiency,
          q.deliverySpeedRpm, q.calculationShot, q.rate, dateOnly(q.effectiveFrom) || null,
          q.targetProductionDoffKg, q.targetProdPerMachineKg, q.standardProduction, q.standardSpindles,
          q.inputOutputRatio, q.factor, q.swTwReqdPerYard, q.finisherLength,
          String(q.cgsQualityWarp || ''), String(q.fpsQualityWarp || ''),
          String(q.cgsQualityWeft || ''), String(q.fpsQualityWeft || ''),
          q.cutLength ?? null, q.totalEnds ?? null,
          num(q.pCode, 0), num(q.fCode, 0), num(q.wasCode, 0), num(q.wfsCode, 0),
          num(q.tCode, 0), num(q.wadCode, 0), num(q.wfdCode, 0), num(q.wafCode, 0),
          num(q.wffCode, 0), num(q.wabCode, 0), num(q.wfbCode, 0), num(q.bCode, 0),
          clip(q.codeDescription || buildCodeDescription(q), 200),
          q.status, String(q.approvalReason || ''), clip(q.approvedBy || '', 60) || null, isoOrNull(q.approvedAt),
          Boolean(q.isActive), iso(q.createdAt), iso(q.updatedAt), clip(q.createdBy, 60), clip(q.updatedBy, 60),
        ]
      );

      await client.query(`DELETE FROM quality_buyer_descriptions WHERE quality_id = $1`, [qUuid]);
      for (const bd of q.buyerDescriptions || []) {
        await client.query(
          `INSERT INTO quality_buyer_descriptions (id, quality_id, description, created_at, updated_at, created_by, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            toUuid(bd.id), qUuid, String(bd.description || ''),
            iso(bd.createdAt), iso(bd.updatedAt), clip(bd.createdBy, 60), clip(bd.updatedBy, 60),
          ]
        );
      }
    }

    await client.query('COMMIT');
    return next;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getPostgresTableCounts(pool: pg.Pool): Promise<Array<{ table: string; count: number }>> {
  const tables = [
    'users',
    'roles',
    'modules',
    'permissions',
    'role_permissions',
    'user_roles',
    'user_permission_overrides',
    'active_sessions',
    'login_history',
    'audit_logs',
    'app_settings',
    'composition_packing',
    'composition_count_warp',
    'composition_count_weft',
    'composition_fabric',
    'composition_finisher_drawing_warp',
    'composition_finisher_drawing_weft',
    'composition_ply',
    'composition_finisher_card_warp',
    'composition_finisher_card_weft',
    'composition_batch_warp',
    'composition_batch_warp_items',
    'composition_batch_weft',
    'composition_batch_weft_items',
    'composition_bag',
    'qualities',
    'quality_buyer_descriptions',
  ] as const;

  const results: Array<{ table: string; count: number }> = [];
  for (const table of tables) {
    const res = await pool.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${table}`);
    results.push({ table, count: Number(res.rows[0]?.cnt || 0) });
  }
  return results;
}
