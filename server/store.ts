import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_MODULES,
  COMPOSITION_META,
  PERMISSION_ACTIONS,
  buildCodeDescription,
  type ActiveSessionInfo,
  type AppSettings,
  type AuditLogEntry,
  type BagComposition,
  type BatchComposition,
  type CompositionSummaryItem,
  type CompositionType,
  type CountComposition,
  type FabricComposition,
  type LoginHistoryEntry,
  type ModuleKey,
  type ModulePermissions,
  type PackingComposition,
  type PermissionAction,
  type PlyComposition,
  type QualityDetailResponse,
  type QualityRecord,
  type RoleRecord,
  type SafeUser,
  type SliverComposition,
  type UserAccountStatus,
  type UserPermissionOverrides,
} from '../shared/types.ts';
import {
  buildAllPermissions,
  createSeedBag,
  createSeedBatchWarp,
  createSeedBatchWeft,
  createSeedCountWarp,
  createSeedCountWeft,
  createSeedFabric,
  createSeedFinisherCardWarp,
  createSeedFinisherCardWeft,
  createSeedFinisherDrawingWarp,
  createSeedFinisherDrawingWeft,
  createSeedPacking,
  createSeedPly,
  createSeedQualities,
  createSeedRoles,
  createSeedSettings,
} from './seedData.ts';
import { hashPassword } from './security.ts';
import type pg from 'pg';
import {
  createEmptySyncState,
  createPostgresPool,
  ensurePostgresSchema,
  getPostgresConfigSummary,
  loadDatabaseFromPostgres,
  syncDatabaseToPostgres,
  type PostgresSyncState,
} from './postgres.ts';
import { veloraMasterSyncer } from './veloraMasterSync.ts';

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  department: string;
  passwordHash: string;
  status: UserAccountStatus;
  roleIds: string[];
  permissionOverrides: UserPermissionOverrides;
  lastLoginAt: string | null;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  userId: string;
  username: string;
  fullName: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
}

export interface VeloraDatabase {
  schemaVersion: number;
  users: StoredUser[];
  roles: RoleRecord[];
  sessions: StoredSession[];
  loginHistory: LoginHistoryEntry[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  compositions: {
    packing: PackingComposition[];
    count_warp: CountComposition[];
    count_weft: CountComposition[];
    fabric: FabricComposition[];
    finisher_drawing_warp: SliverComposition[];
    finisher_drawing_weft: SliverComposition[];
    ply: PlyComposition[];
    finisher_card_warp: SliverComposition[];
    finisher_card_weft: SliverComposition[];
    batch_warp: BatchComposition[];
    batch_weft: BatchComposition[];
    bag: BagComposition[];
  };
  qualities: QualityRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), process.env.VELORA_DATA_DIR || './data');
const DATA_FILE = path.join(DATA_DIR, 'velora2-store.json');

function createInitialDatabase(): VeloraDatabase {
  const db: VeloraDatabase = {
    schemaVersion: 2,
    users: [],
    roles: createSeedRoles(),
    sessions: [],
    loginHistory: [],
    auditLogs: [],
    settings: createSeedSettings(),
    compositions: {
      packing: createSeedPacking(),
      count_warp: createSeedCountWarp(),
      count_weft: createSeedCountWeft(),
      fabric: createSeedFabric(),
      finisher_drawing_warp: createSeedFinisherDrawingWarp(),
      finisher_drawing_weft: createSeedFinisherDrawingWeft(),
      ply: createSeedPly(),
      finisher_card_warp: createSeedFinisherCardWarp(),
      finisher_card_weft: createSeedFinisherCardWeft(),
      batch_warp: createSeedBatchWarp(),
      batch_weft: createSeedBatchWeft(),
      bag: createSeedBag(),
    },
    qualities: createSeedQualities(),
  };

  // Optional env-managed initial Super Administrator (never hardcoded)
  const envUser = (process.env.VELORA_ADMIN_USERNAME || '').trim().toLowerCase();
  const envPass = process.env.VELORA_ADMIN_PASSWORD || '';
  if (envUser && envPass) {
    const now = new Date().toISOString();
    db.users.push({
      id: crypto.randomUUID(),
      username: envUser,
      fullName: 'System Administrator',
      email: `${envUser}@velora.local`,
      department: 'IT & Administration',
      passwordHash: hashPassword(envPass),
      status: 'active',
      roleIds: ['role-super-admin'],
      permissionOverrides: {},
      lastLoginAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  return db;
}

export function readJsonStoreFile(): VeloraDatabase | null {
  try {
    if (!fs.existsSync(DATA_FILE)) return null;
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as VeloraDatabase;
    if (parsed && Array.isArray(parsed.users) && parsed.compositions && Array.isArray(parsed.qualities)) {
      return parsed;
    }
  } catch (err) {
    console.error('Failed to read local JSON store:', err);
  }
  return null;
}

class VeloraStore {
  private db: VeloraDatabase;
  private mutex: Promise<void> = Promise.resolve();
  private pool: pg.Pool | null = null;
  private syncState: PostgresSyncState = createEmptySyncState();
  private storageMode: 'postgresql' | 'json' = 'json';
  private initialized = false;

  constructor() {
    this.db = this.loadLocal();
    this.pruneExpiredSessionsInternal(false);
  }

  public getStorageMode(): 'postgresql' | 'json' {
    return this.storageMode;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const summary = getPostgresConfigSummary();
    if (!summary.configured) {
      this.applyEnvAdminOverride();
      this.pruneExpiredSessionsInternal(true);
      console.log(`[VeloraStore] PostgreSQL not configured; using local JSON store at ${DATA_FILE}`);
      return;
    }

    const pool = createPostgresPool();
    if (!pool) return;

    try {
      await ensurePostgresSchema(pool);
      const loaded = await loadDatabaseFromPostgres(pool);

      this.pool = pool;
      this.storageMode = 'postgresql';

      if (loaded.hasData) {
        this.db = loaded.db;
        this.syncState = loaded.syncState;
        this.db.settings.databaseTargetName = summary.database;
        console.log(
          `[VeloraStore] Connected to PostgreSQL database "${summary.database}" at ${summary.host}:${summary.port} ` +
            `(${this.db.users.length} users, ${this.db.qualities.length} qualities)`
        );
      } else {
        // Empty PostgreSQL database: auto-import existing local JSON data if present, otherwise seed fresh
        const existingJson = readJsonStoreFile();
        if (existingJson) {
          this.db = existingJson;
          this.db.settings.databaseTargetName = summary.database;
          console.log(
            `[VeloraStore] PostgreSQL "${summary.database}" is empty — migrating existing data from ${DATA_FILE} ` +
              `(${this.db.users.length} users, ${this.db.qualities.length} qualities)...`
          );
        } else {
          this.db = createInitialDatabase();
          this.db.settings.databaseTargetName = summary.database;
          console.log(`[VeloraStore] PostgreSQL "${summary.database}" is empty — seeding initial master data...`);
        }
        this.syncState = await syncDatabaseToPostgres(pool, createEmptySyncState(), this.db);
        console.log(`[VeloraStore] PostgreSQL "${summary.database}" migration/sync complete.`);
      }

      const envChanged = this.applyEnvAdminOverrideInternal();
      const pruned = this.pruneExpiredSessionsInternal(false);
      if (envChanged || pruned > 0) {
        this.syncState = await syncDatabaseToPostgres(pool, this.syncState, this.db);
      }

      // Initial non-destructive sync of all qualities to target DB (velora.qulity_master)
      this.syncQualitiesToVeloraMaster(this.db.qualities, true).catch(() => {});
    } catch (err) {
      await pool.end().catch(() => {});
      this.pool = null;
      this.storageMode = 'json';
      console.error(
        `[VeloraStore] Failed to connect to PostgreSQL "${summary.database}" at ${summary.host}:${summary.port}:`,
        err instanceof Error ? err.message : err
      );
      console.error(`[VeloraStore] Falling back to local JSON store at ${DATA_FILE} so the server stays online.`);
      this.applyEnvAdminOverride();
      this.pruneExpiredSessionsInternal(true);
    }
  }

  private loadLocal(): VeloraDatabase {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const existing = readJsonStoreFile();
      if (existing) return existing;
    } catch (err) {
      console.error('Failed to load Velora 2.0 store, initializing clean schema:', err);
    }
    const fresh = createInitialDatabase();
    this.persistLocal(fresh);
    return fresh;
  }

  private applyEnvAdminOverrideInternal(): boolean {
    const envUser = (process.env.VELORA_ADMIN_USERNAME || '').trim().toLowerCase();
    const envPass = process.env.VELORA_ADMIN_PASSWORD || '';
    if (!envUser || !envPass) return false;
    const now = new Date().toISOString();
    const existing = this.db.users.find((u) => u.username.toLowerCase() === envUser && !u.isArchived);
    if (existing) {
      existing.passwordHash = hashPassword(envPass);
      existing.status = 'active';
      if (!existing.roleIds.includes('role-super-admin')) {
        existing.roleIds.push('role-super-admin');
      }
      existing.updatedAt = now;
    } else {
      this.db.users.push({
        id: crypto.randomUUID(),
        username: envUser,
        fullName: 'System Administrator',
        email: `${envUser}@velora.local`,
        department: 'IT & Administration',
        passwordHash: hashPassword(envPass),
        status: 'active',
        roleIds: ['role-super-admin'],
        permissionOverrides: {},
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    return true;
  }

  private applyEnvAdminOverride(): void {
    if (this.applyEnvAdminOverrideInternal()) {
      this.persistLocal(this.db);
    }
  }

  private persistLocal(data: VeloraDatabase): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmpFile, DATA_FILE);
  }

  private persist(data: VeloraDatabase): void {
    if (this.storageMode === 'postgresql') return;
    this.persistLocal(data);
  }

  private async syncQualitiesToVeloraMaster(qualities: QualityRecord[], isStartup = false): Promise<void> {
    if (qualities.length === 0 && !isStartup) return;
    try {
      if (isStartup) {
        const schema = await veloraMasterSyncer.connectAndEnsureSchema();
        if (!schema.ready || !schema.config) return;
        if (schema.addedColumns.length > 0) {
          console.log(
            `[VeloraSync] Added missing columns to "${schema.config.database}.${schema.config.schema}.${schema.config.table}": ${schema.addedColumns.join(', ')}`
          );
        }
      }
      const res = await veloraMasterSyncer.syncQualities(qualities);
      if (res) {
        console.log(
          `[VeloraSync] Synced to "${res.database}.${res.table}" (${res.inserted} inserted, ${res.updated} updated)`
        );
      }
    } catch (err) {
      console.error(
        '[VeloraSync] Failed to sync qualities to target velora.qulity_master:',
        err instanceof Error ? err.message : err
      );
    }
  }

  /** Serializes read/write operations so login & session creation remain strictly atomic */
  public async withTransaction<T>(fn: (db: VeloraDatabase) => T | Promise<T>, save = true): Promise<T> {
    let release!: () => void;
    const prev = this.mutex;
    this.mutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    const pool = this.pool;
    const prevQualities = save && pool ? this.syncState.qualities : null;
    const backup = save && pool ? structuredClone(this.db) : null;
    try {
      const result = await fn(this.db);
      if (save) {
        if (pool) {
          const nextState = await syncDatabaseToPostgres(pool, this.syncState, this.db);
          this.syncState = nextState;
          if (prevQualities) {
            const changed = this.db.qualities.filter(
              (q) => prevQualities.get(q.id) !== nextState.qualities.get(q.id)
            );
            if (changed.length > 0) {
              this.syncQualitiesToVeloraMaster(changed).catch(() => {});
            }
          }
        } else {
          this.persistLocal(this.db);
        }
      }
      return result;
    } catch (err) {
      if (backup) {
        this.db = backup;
      }
      throw err;
    } finally {
      release();
    }
  }

  public getSnapshot(): VeloraDatabase {
    return this.db;
  }

  public hasActiveUsers(): boolean {
    return this.db.users.some((u) => !u.isArchived);
  }

  public getTimeoutMs(): number {
    const mins = Number(this.db.settings.sessionTimeoutMinutes || process.env.SESSION_TIMEOUT_MINUTES || 15);
    const clamped = Math.min(Math.max(Number.isFinite(mins) ? mins : 15, 5), 60);
    return clamped * 60 * 1000;
  }

  public pruneExpiredSessionsInternal(save = false): number {
    const now = Date.now();
    const timeoutMs = this.getTimeoutMs();
    const kept: StoredSession[] = [];
    let expiredCount = 0;

    for (const s of this.db.sessions) {
      const lastAct = new Date(s.lastActivityAt).getTime();
      const exp = new Date(s.expiresAt).getTime();
      if (Number.isNaN(lastAct) || Number.isNaN(exp) || now - lastAct >= timeoutMs || now >= exp) {
        expiredCount++;
        this.appendLoginHistoryInternal(s.userId, s.username, 'TIMEOUT', s.ipAddress, s.userAgent, 'Session expired due to inactivity');
        this.appendAuditInternal(s.userId, s.username, 'sessions', 'SESSION_EXPIRED', s.id, 'Automatic logout after inactivity timeout', s.ipAddress);
      } else {
        kept.push(s);
      }
    }

    if (expiredCount > 0) {
      this.db.sessions = kept;
      if (save) {
        this.persist(this.db);
      }
    }
    return expiredCount;
  }

  public appendAuditInternal(
    userId: string | null,
    username: string,
    module: string,
    action: string,
    recordRef: string,
    details: string,
    ipAddress: string
  ): void {
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      userId,
      username,
      module,
      action,
      recordRef,
      details: details.slice(0, 1000),
      ipAddress,
      timestamp: new Date().toISOString(),
    };
    this.db.auditLogs.unshift(entry);
    if (this.db.auditLogs.length > 5000) {
      this.db.auditLogs.length = 5000;
    }
  }

  public appendLoginHistoryInternal(
    userId: string | null,
    username: string,
    outcome: LoginHistoryEntry['outcome'],
    ipAddress: string,
    userAgent: string,
    reason: string
  ): void {
    const entry: LoginHistoryEntry = {
      id: crypto.randomUUID(),
      userId,
      username,
      outcome,
      ipAddress,
      userAgent,
      reason,
      timestamp: new Date().toISOString(),
    };
    this.db.loginHistory.unshift(entry);
    if (this.db.loginHistory.length > 2000) {
      this.db.loginHistory.length = 2000;
    }
  }

  public resolveEffectivePermissions(user: StoredUser): ModulePermissions {
    const effective = buildAllPermissions(false);

    // Union all assigned role permissions (deny-by-default base)
    for (const roleId of user.roleIds) {
      const role = this.db.roles.find((r) => r.id === roleId);
      if (!role) continue;
      for (const mod of APP_MODULES) {
        const rp = role.permissions[mod.key];
        if (!rp) continue;
        if (rp.full_access) {
          for (const act of PERMISSION_ACTIONS) {
            effective[mod.key][act.key] = true;
          }
        } else {
          for (const act of PERMISSION_ACTIONS) {
            if (rp[act.key]) {
              effective[mod.key][act.key] = true;
            }
          }
        }
      }
    }

    // Apply per-user overrides (explicit allow / deny takes precedence over roles)
    const overrides = user.permissionOverrides || {};
    for (const mod of APP_MODULES) {
      const mo = overrides[mod.key];
      if (!mo) continue;
      for (const act of PERMISSION_ACTIONS) {
        const state = mo[act.key];
        if (state === 'allow') effective[mod.key][act.key] = true;
        if (state === 'deny') effective[mod.key][act.key] = false;
      }
      if (mo.full_access === 'allow') {
        for (const act of PERMISSION_ACTIONS) {
          effective[mod.key][act.key] = true;
        }
      } else if (mo.full_access === 'deny') {
        effective[mod.key].full_access = false;
      }
    }

    return effective;
  }

  public hasPermission(user: StoredUser, module: ModuleKey, action: PermissionAction): boolean {
    const perms = this.resolveEffectivePermissions(user);
    const mp = perms[module];
    if (!mp) return false;
    if (mp.full_access) return true;
    return Boolean(mp[action]);
  }

  public toSafeUser(user: StoredUser): SafeUser {
    const active = this.db.sessions.some((s) => s.userId === user.id);
    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      email: user.email,
      department: user.department,
      status: user.status,
      roleIds: [...user.roleIds],
      roles: user.roleIds
        .map((id) => this.db.roles.find((r) => r.id === id))
        .filter((r): r is RoleRecord => Boolean(r))
        .map((r) => ({ id: r.id, name: r.name })),
      permissionOverrides: user.permissionOverrides || {},
      effectivePermissions: this.resolveEffectivePermissions(user),
      lastLoginAt: user.lastLoginAt,
      failedLoginAttempts: user.failedLoginAttempts,
      lockedUntil: user.lockedUntil,
      hasActiveSession: active,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  public toSessionInfo(s: StoredSession, currentSessionId?: string): ActiveSessionInfo {
    return {
      id: s.id,
      userId: s.userId,
      username: s.username,
      fullName: s.fullName,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastActivityAt: s.lastActivityAt,
      expiresAt: s.expiresAt,
      isCurrent: currentSessionId ? s.id === currentSessionId : false,
    };
  }

  public getCompositionSummary(): CompositionSummaryItem[] {
    return COMPOSITION_META.map((meta) => {
      const list = this.db.compositions[meta.type] as Array<{ isActive: boolean }>;
      return {
        ...meta,
        total: list.length,
        active: list.filter((item) => item.isActive).length,
      };
    });
  }

  public getNextCompositionCode(type: CompositionType): number {
    const list = this.db.compositions[type] as Array<{ codeNo: number }>;
    if (list.length === 0) return 1;
    return Math.max(...list.map((i) => i.codeNo)) + 1;
  }

  public getNextQualityCode(): number {
    if (this.db.qualities.length === 0) return 10001;
    return Math.max(...this.db.qualities.map((q) => q.qualityCode)) + 1;
  }

  public buildQualityDetail(quality: QualityRecord): QualityDetailResponse {
    const c = this.db.compositions;
    return {
      quality: {
        ...quality,
        codeDescription: buildCodeDescription(quality),
      },
      compositions: {
        packing: quality.pCode > 0 ? c.packing.find((x) => x.codeNo === quality.pCode) || null : null,
        countWarp: quality.wasCode > 0 ? c.count_warp.find((x) => x.codeNo === quality.wasCode) || null : null,
        countWeft: quality.wfsCode > 0 ? c.count_weft.find((x) => x.codeNo === quality.wfsCode) || null : null,
        fabric: quality.fCode > 0 ? c.fabric.find((x) => x.codeNo === quality.fCode) || null : null,
        finisherDrawingWarp: quality.wadCode > 0 ? c.finisher_drawing_warp.find((x) => x.codeNo === quality.wadCode) || null : null,
        finisherDrawingWeft: quality.wfdCode > 0 ? c.finisher_drawing_weft.find((x) => x.codeNo === quality.wfdCode) || null : null,
        ply: quality.tCode > 0 ? c.ply.find((x) => x.codeNo === quality.tCode) || null : null,
        finisherCardWarp: quality.wafCode > 0 ? c.finisher_card_warp.find((x) => x.codeNo === quality.wafCode) || null : null,
        finisherCardWeft: quality.wffCode > 0 ? c.finisher_card_weft.find((x) => x.codeNo === quality.wffCode) || null : null,
        batchWarp: quality.wabCode > 0 ? c.batch_warp.find((x) => x.codeNo === quality.wabCode) || null : null,
        batchWeft: quality.wfbCode > 0 ? c.batch_weft.find((x) => x.codeNo === quality.wfbCode) || null : null,
        bag: quality.bCode > 0 ? c.bag.find((x) => x.codeNo === quality.bCode) || null : null,
      },
    };
  }
}

export const store = new VeloraStore();
