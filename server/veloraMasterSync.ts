import pg from 'pg';
import { buildCodeDescription, type QualityRecord } from '../shared/types.ts';
import { getPostgresConfigSummary, toUuid } from './postgres.ts';

const { Pool } = pg;

const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

interface SyncColumnSpec {
  name: string;
  sqlType: string;
  value: (q: QualityRecord) => unknown;
}

function dateOnly(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const str = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(str) ? str.slice(0, 10) : null;
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clip(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

/**
 * Complete list of columns mirrored from velora2.0.qualities -> velora.qulity_master.
 * Existing columns on velora.qulity_master are ALWAYS preserved untouched.
 */
const QUALITY_SYNC_COLUMNS: SyncColumnSpec[] = [
  { name: 'quality_code', sqlType: 'INTEGER', value: (q) => q.qualityCode },
  { name: 'old_quality_code', sqlType: 'VARCHAR(40)', value: (q) => clip(q.oldQualityCode, 40) },
  { name: 'end_product', sqlType: 'VARCHAR(40)', value: (q) => clip(q.endProduct, 40) },
  { name: 'odd_quality', sqlType: 'BOOLEAN', value: (q) => Boolean(q.oddQuality) },
  { name: 'quality_group', sqlType: 'VARCHAR(80)', value: (q) => clip(q.qualityGroup, 80) },
  { name: 'group_description', sqlType: 'TEXT', value: (q) => String(q.groupDescription || '') },
  { name: 'bale_weight_kgs', sqlType: 'NUMERIC(12,3)', value: (q) => numOrNull(q.baleWeightKgs) },
  { name: 'packsheet_weight_kgs', sqlType: 'NUMERIC(12,3)', value: (q) => numOrNull(q.packsheetWeightKgs) },
  { name: 'quality_name_cgs', sqlType: 'TEXT', value: (q) => String(q.qualityNameCgs || '') },
  { name: 'quality_name_fps', sqlType: 'TEXT', value: (q) => String(q.qualityNameFps || '') },
  { name: 'hsn_code', sqlType: 'VARCHAR(20)', value: (q) => clip(q.hsnCode, 20) },
  { name: 'batch_code', sqlType: 'VARCHAR(80)', value: (q) => clip(q.batchCode, 80) },
  { name: 'standard_moisture', sqlType: 'NUMERIC(8,3)', value: (q) => numOrNull(q.standardMoisture) },
  { name: 'no_of_chatak', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.noOfChatak) },
  { name: 'chatak_conversion_rate', sqlType: 'NUMERIC(10,4)', value: (q) => numOrNull(q.chatakConversionRate) },
  { name: 'twist_per_inch', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.twistPerInch) },
  { name: 'target_efficiency', sqlType: 'NUMERIC(8,3)', value: (q) => numOrNull(q.targetEfficiency) },
  { name: 'delivery_speed_rpm', sqlType: 'NUMERIC(10,2)', value: (q) => numOrNull(q.deliverySpeedRpm) },
  { name: 'calculation_shot', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.calculationShot) },
  { name: 'rate', sqlType: 'NUMERIC(12,4)', value: (q) => numOrNull(q.rate) },
  { name: 'effective_from', sqlType: 'DATE', value: (q) => dateOnly(q.effectiveFrom) },
  { name: 'target_production_doff_kg', sqlType: 'NUMERIC(12,3)', value: (q) => numOrNull(q.targetProductionDoffKg) },
  { name: 'target_prod_per_machine_kg', sqlType: 'NUMERIC(12,3)', value: (q) => numOrNull(q.targetProdPerMachineKg) },
  { name: 'standard_production', sqlType: 'NUMERIC(12,3)', value: (q) => numOrNull(q.standardProduction) },
  { name: 'standard_spindles', sqlType: 'NUMERIC(10,2)', value: (q) => numOrNull(q.standardSpindles) },
  { name: 'input_output_ratio', sqlType: 'NUMERIC(10,4)', value: (q) => numOrNull(q.inputOutputRatio) },
  { name: 'factor', sqlType: 'NUMERIC(10,4)', value: (q) => numOrNull(q.factor) },
  { name: 'sw_tw_reqd_per_yard', sqlType: 'NUMERIC(10,4)', value: (q) => numOrNull(q.swTwReqdPerYard) },
  { name: 'finisher_length', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.finisherLength) },
  { name: 'cgs_quality_warp', sqlType: 'TEXT', value: (q) => String(q.cgsQualityWarp || '') },
  { name: 'fps_quality_warp', sqlType: 'TEXT', value: (q) => String(q.fpsQualityWarp || '') },
  { name: 'cgs_quality_weft', sqlType: 'TEXT', value: (q) => String(q.cgsQualityWeft || '') },
  { name: 'fps_quality_weft', sqlType: 'TEXT', value: (q) => String(q.fpsQualityWeft || '') },
  { name: 'cut_length', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.cutLength) },
  { name: 'total_ends', sqlType: 'NUMERIC(10,3)', value: (q) => numOrNull(q.totalEnds) },
  { name: 'p_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.pCode) ?? 0 },
  { name: 'f_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.fCode) ?? 0 },
  { name: 'was_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wasCode) ?? 0 },
  { name: 'wfs_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wfsCode) ?? 0 },
  { name: 't_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.tCode) ?? 0 },
  { name: 'wad_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wadCode) ?? 0 },
  { name: 'wfd_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wfdCode) ?? 0 },
  { name: 'waf_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wafCode) ?? 0 },
  { name: 'wff_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wffCode) ?? 0 },
  { name: 'wab_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wabCode) ?? 0 },
  { name: 'wfb_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.wfbCode) ?? 0 },
  { name: 'b_code', sqlType: 'INTEGER', value: (q) => numOrNull(q.bCode) ?? 0 },
  { name: 'code_description', sqlType: 'VARCHAR(200)', value: (q) => clip(q.codeDescription || buildCodeDescription(q), 200) },
  { name: 'status', sqlType: 'VARCHAR(20)', value: (q) => clip(q.status, 20) },
  { name: 'approval_reason', sqlType: 'TEXT', value: (q) => String(q.approvalReason || '') },
  { name: 'approved_by', sqlType: 'VARCHAR(60)', value: (q) => (q.approvedBy ? clip(q.approvedBy, 60) : null) },
  { name: 'approved_at', sqlType: 'TIMESTAMPTZ', value: (q) => isoOrNull(q.approvedAt) },
  { name: 'is_active', sqlType: 'BOOLEAN', value: (q) => Boolean(q.isActive) },
  { name: 'created_at', sqlType: 'TIMESTAMPTZ', value: (q) => isoOrNull(q.createdAt) ?? new Date().toISOString() },
  { name: 'updated_at', sqlType: 'TIMESTAMPTZ', value: (q) => isoOrNull(q.updatedAt) ?? new Date().toISOString() },
  { name: 'created_by', sqlType: 'VARCHAR(60)', value: (q) => (q.createdBy ? clip(q.createdBy, 60) : null) },
  { name: 'updated_by', sqlType: 'VARCHAR(60)', value: (q) => (q.updatedBy ? clip(q.updatedBy, 60) : null) },
];

export interface VeloraMasterSyncConfig {
  enabled: boolean;
  host: string;
  port: number;
  database: string;
  schema: string;
  table: string;
  user: string;
  password: string;
}

export function getVeloraMasterSyncConfig(): VeloraMasterSyncConfig | null {
  const enabledFlag = (process.env.VELORA_SYNC_ENABLED || 'true').trim().toLowerCase();
  if (enabledFlag === 'false' || enabledFlag === '0' || enabledFlag === 'no') {
    return null;
  }

  const base = getPostgresConfigSummary();
  const database = (process.env.VELORA_SYNC_DB || 'velora').trim();
  const schema = (process.env.VELORA_SYNC_SCHEMA || 'public').trim();
  const table = (process.env.VELORA_SYNC_TABLE || 'qulity_master').trim();

  if (!SAFE_IDENT_RE.test(schema) || !SAFE_IDENT_RE.test(table)) {
    throw new Error(`Invalid VELORA_SYNC_SCHEMA ("${schema}") or VELORA_SYNC_TABLE ("${table}") identifier.`);
  }

  const host = (process.env.VELORA_SYNC_HOST || base.host || '127.0.0.1').trim();
  const portRaw = Number(process.env.VELORA_SYNC_PORT || base.port || 5432);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 5432;
  const user = (process.env.VELORA_SYNC_USER || base.user || '').trim();
  const password = process.env.VELORA_SYNC_PASSWORD ?? process.env.PGPASSWORD ?? '';

  if (!database || !user || (!password && process.env.PGFORCE !== 'true')) {
    return null;
  }

  return { enabled: true, host, port, database, schema, table, user, password };
}

function qIdent(ident: string): string {
  if (!SAFE_IDENT_RE.test(ident)) {
    throw new Error(`Unsafe SQL identifier rejected: "${ident}"`);
  }
  return `"${ident}"`;
}

function coerceValueForPgType(value: unknown, dataType: string): unknown {
  if (value === null || value === undefined) return null;
  const t = dataType.toLowerCase();
  if (t.includes('char') || t === 'text') {
    return String(value);
  }
  if (t === 'integer' || t === 'smallint' || t === 'bigint') {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  if (t === 'numeric' || t === 'decimal' || t === 'real' || t === 'double precision') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  if (t === 'boolean') {
    return Boolean(value);
  }
  if (t === 'date') {
    return dateOnly(value);
  }
  if (t.includes('timestamp')) {
    return isoOrNull(value);
  }
  return value;
}

export interface VeloraMasterSyncResult {
  database: string;
  table: string;
  addedColumns: string[];
  inserted: number;
  updated: number;
  idColumn: 'id' | 'velora2_id';
}

interface TargetColumnMeta {
  actualName: string;
  dataType: string;
  isNullable: boolean;
  hasDefault: boolean;
  isIdentity: boolean;
  maxLength: number | null;
}

function buildFallbackValueForRequiredColumn(col: TargetColumnMeta, q: QualityRecord, qUuid: string): unknown {
  const lower = col.actualName.toLowerCase();
  const t = col.dataType.toLowerCase();
  const maxLen = col.maxLength && col.maxLength > 0 ? col.maxLength : null;
  const clipStr = (s: string) => (maxLen ? s.slice(0, maxLen) : s);

  if (t === 'uuid') return qUuid;
  if (t === 'boolean') return false;
  if (t === 'date') return dateOnly(q.effectiveFrom) || new Date().toISOString().slice(0, 10);
  if (t.includes('timestamp')) return isoOrNull(q.createdAt) || new Date().toISOString();

  if (t === 'integer' || t === 'smallint' || t === 'bigint' || t === 'numeric' || t === 'decimal' || t === 'real' || t === 'double precision') {
    if (lower.includes('quality') || lower.includes('code') || lower.endsWith('id')) {
      return q.qualityCode;
    }
    return 0;
  }

  // Character / text columns
  if (lower.includes('buyerqualityid') || lower === 'qualityid' || lower === 'quality_id' || lower.includes('code')) {
    return clipStr(String(q.qualityCode));
  }
  if (lower.includes('name') || lower.includes('desc')) {
    return clipStr(q.qualityNameCgs || q.groupDescription || String(q.qualityCode));
  }
  if (lower.includes('status')) {
    return clipStr(q.status || 'Pending');
  }
  return '';
}

class VeloraMasterSyncer {
  private pool: pg.Pool | null = null;
  private config: VeloraMasterSyncConfig | null = null;
  private idColumn: 'id' | 'velora2_id' = 'id';
  private colMeta: Map<string, TargetColumnMeta> = new Map();
  private schemaReady = false;

  public async connectAndEnsureSchema(): Promise<{ ready: boolean; addedColumns: string[]; config: VeloraMasterSyncConfig | null }> {
    const cfg = getVeloraMasterSyncConfig();
    if (!cfg) {
      return { ready: false, addedColumns: [], config: null };
    }

    if (!this.pool) {
      const sslMode = (process.env.PGSSLMODE || 'prefer').trim().toLowerCase();
      const isLocal = cfg.host === '127.0.0.1' || cfg.host === 'localhost' || cfg.host === '::1';
      const ssl =
        sslMode === 'disable' || (sslMode === 'prefer' && isLocal)
          ? false
          : sslMode === 'verify-full' || sslMode === 'verify-ca'
            ? { rejectUnauthorized: true }
            : sslMode === 'require'
              ? { rejectUnauthorized: false }
              : false;

      this.config = cfg;
      this.pool = new Pool({
        host: cfg.host,
        port: cfg.port,
        database: cfg.database,
        user: cfg.user,
        password: cfg.password,
        ssl,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      });
    }

    const fullTable = `${qIdent(cfg.schema)}.${qIdent(cfg.table)}`;
    const client = await this.pool.connect();
    const addedColumns: string[] = [];

    try {
      await client.query('BEGIN');

      const existsRes = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = $1 AND table_name = $2
         ) AS exists`,
        [cfg.schema, cfg.table]
      );

      if (!existsRes.rows[0]?.exists) {
        const colDefs = [
          `"id" UUID PRIMARY KEY`,
          ...QUALITY_SYNC_COLUMNS.map((c) =>
            c.name === 'quality_code' ? `"quality_code" INTEGER NOT NULL UNIQUE` : `${qIdent(c.name)} ${c.sqlType}`
          ),
        ];
        await client.query(`CREATE TABLE ${fullTable} (${colDefs.join(', ')})`);
        addedColumns.push('id', ...QUALITY_SYNC_COLUMNS.map((c) => c.name));
      } else {
        // Inspect existing columns so we keep ALL existing headers untouched
        const existingRes = await client.query<{ column_name: string; data_type: string }>(
          `SELECT column_name, data_type
           FROM information_schema.columns
           WHERE table_schema = $1 AND table_name = $2`,
          [cfg.schema, cfg.table]
        );
        const existingMap = new Map<string, string>(
          existingRes.rows.map((r) => [r.column_name.toLowerCase(), r.data_type.toLowerCase()])
        );

        // If target already has a non-UUID `id` column (e.g. serial integer), store Velora 2.0 UUID in `velora2_id`
        const existingIdType = existingMap.get('id');
        if (!existingIdType) {
          await client.query(`ALTER TABLE ${fullTable} ADD COLUMN IF NOT EXISTS "id" UUID`);
          addedColumns.push('id');
          this.idColumn = 'id';
        } else if (existingIdType === 'uuid') {
          this.idColumn = 'id';
        } else {
          this.idColumn = 'velora2_id';
          if (!existingMap.has('velora2_id')) {
            await client.query(`ALTER TABLE ${fullTable} ADD COLUMN IF NOT EXISTS "velora2_id" UUID`);
            addedColumns.push('velora2_id');
          }
        }

        // Add only missing columns from qualities; never drop or alter existing columns
        for (const col of QUALITY_SYNC_COLUMNS) {
          if (!existingMap.has(col.name.toLowerCase())) {
            await client.query(`ALTER TABLE ${fullTable} ADD COLUMN IF NOT EXISTS ${qIdent(col.name)} ${col.sqlType}`);
            addedColumns.push(col.name);
          }
        }
      }

      // Reload final column metadata (casing, nullability, defaults, max length) for safe insert/update
      const finalColsRes = await client.query<{
        column_name: string;
        data_type: string;
        is_nullable: string;
        column_default: string | null;
        is_identity: string;
        character_maximum_length: number | null;
      }>(
        `SELECT column_name, data_type, is_nullable, column_default, is_identity, character_maximum_length
         FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = $2`,
        [cfg.schema, cfg.table]
      );
      this.colMeta = new Map(
        finalColsRes.rows.map((r) => [
          r.column_name.toLowerCase(),
          {
            actualName: r.column_name,
            dataType: r.data_type.toLowerCase(),
            isNullable: r.is_nullable === 'YES',
            hasDefault: r.column_default !== null && r.column_default !== '',
            isIdentity: r.is_identity === 'YES',
            maxLength: r.character_maximum_length,
          },
        ])
      );

      await client.query('COMMIT');
      this.schemaReady = true;
      return { ready: true, addedColumns, config: cfg };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Upserts the supplied qualities into velora.qulity_master without touching any extra existing columns on UPDATE.
   * For INSERT of brand-new rows, automatically supplies safe values for any extra legacy NOT NULL columns without defaults.
   */
  public async syncQualities(qualities: QualityRecord[]): Promise<VeloraMasterSyncResult | null> {
    if (!this.schemaReady) {
      const status = await this.connectAndEnsureSchema();
      if (!status.ready) return null;
    }
    const cfg = this.config;
    const pool = this.pool;
    if (!cfg || !pool) return null;

    const fullTable = `${qIdent(cfg.schema)}.${qIdent(cfg.table)}`;
    const client = await pool.connect();
    let inserted = 0;
    let updated = 0;

    try {
      await client.query('BEGIN');

      const qcMeta = this.colMeta.get('quality_code');
      const qcType = qcMeta?.dataType || 'integer';
      const idMeta = this.colMeta.get(this.idColumn);
      const idType = idMeta?.dataType || 'uuid';
      const idColIdent = qIdent(idMeta?.actualName || this.idColumn);
      const mirroredLowerNames = new Set<string>([
        this.idColumn.toLowerCase(),
        ...QUALITY_SYNC_COLUMNS.map((c) => c.name.toLowerCase()),
      ]);

      // Extra legacy NOT NULL columns without defaults (e.g. "BUYERQUALITYID")
      const extraRequiredCols = Array.from(this.colMeta.values()).filter(
        (m) => !mirroredLowerNames.has(m.actualName.toLowerCase()) && !m.isNullable && !m.hasDefault && !m.isIdentity
      );

      for (const q of qualities) {
        const qUuid = toUuid(q.id);
        const qcVal = coerceValueForPgType(q.qualityCode, qcType);

        // Build column/value list containing ONLY mirrored columns (preserves all existing custom columns on UPDATE)
        const cols: string[] = [idMeta?.actualName || this.idColumn];
        const vals: unknown[] = [coerceValueForPgType(qUuid, idType)];
        for (const spec of QUALITY_SYNC_COLUMNS) {
          const meta = this.colMeta.get(spec.name.toLowerCase());
          const actualName = meta?.actualName || spec.name;
          const existingType = meta?.dataType || spec.sqlType;
          cols.push(actualName);
          vals.push(coerceValueForPgType(spec.value(q), existingType));
        }

        // Match existing row by velora2_id/id UUID first, then fallback to quality_code
        const byIdRes = await client.query<{ matched: number }>(
          `SELECT 1 AS matched FROM ${fullTable} WHERE ${idColIdent} = $1 LIMIT 1`,
          [vals[0]]
        );
        let matchWhere = `${idColIdent} = $1`;
        let matchParam: unknown = vals[0];

        if (byIdRes.rowCount === 0) {
          const qcColIdent = qIdent(qcMeta?.actualName || 'quality_code');
          const byCodeRes = await client.query<{ matched: number }>(
            `SELECT 1 AS matched FROM ${fullTable} WHERE ${qcColIdent} = $1 LIMIT 1`,
            [qcVal]
          );
          if ((byCodeRes.rowCount || 0) > 0) {
            matchWhere = `${qcColIdent} = $1`;
            matchParam = qcVal;
          } else {
            matchWhere = '';
          }
        }

        if (matchWhere) {
          const setClauses = cols.map((col, idx) => `${qIdent(col)} = $${idx + 2}`);
          await client.query(
            `UPDATE ${fullTable} SET ${setClauses.join(', ')} WHERE ${matchWhere}`,
            [matchParam, ...vals]
          );
          updated++;
        } else {
          // Include safe fallback values for any legacy NOT NULL columns with no default on INSERT
          const insertCols = [...cols];
          const insertVals = [...vals];
          for (const extra of extraRequiredCols) {
            insertCols.push(extra.actualName);
            insertVals.push(buildFallbackValueForRequiredColumn(extra, q, qUuid));
          }
          const colList = insertCols.map(qIdent).join(', ');
          const placeholders = insertCols.map((_, idx) => `$${idx + 1}`).join(', ');
          await client.query(
            `INSERT INTO ${fullTable} (${colList}) VALUES (${placeholders})`,
            insertVals
          );
          inserted++;
        }
      }

      await client.query('COMMIT');
      return {
        database: cfg.database,
        table: `${cfg.schema}.${cfg.table}`,
        addedColumns: [],
        inserted,
        updated,
        idColumn: this.idColumn,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public async close(): Promise<void> {
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      this.schemaReady = false;
      await p.end().catch(() => {});
    }
  }
}

export const veloraMasterSyncer = new VeloraMasterSyncer();
