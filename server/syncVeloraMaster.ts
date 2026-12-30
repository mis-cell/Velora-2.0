import dotenv from 'dotenv';
import {
  createPostgresPool,
  ensurePostgresSchema,
  getPostgresConfigSummary,
  loadDatabaseFromPostgres,
} from './postgres.ts';
import { veloraMasterSyncer } from './veloraMasterSync.ts';

dotenv.config();

async function main() {
  const sourceCfg = getPostgresConfigSummary();
  if (!sourceCfg.configured) {
    console.error('Source PostgreSQL database is not configured in .env.');
    process.exit(1);
  }

  const sourcePool = createPostgresPool();
  if (!sourcePool) {
    console.error('Could not initialize source PostgreSQL connection pool.');
    process.exit(1);
  }

  try {
    console.log(`Reading qualities from source DB "${sourceCfg.database}" (${sourceCfg.host}:${sourceCfg.port})...`);
    await ensurePostgresSchema(sourcePool);
    const loaded = await loadDatabaseFromPostgres(sourcePool);
    console.log(`Found ${loaded.db.qualities.length} quality record(s) in "${sourceCfg.database}.public.qualities".`);

    const schema = await veloraMasterSyncer.connectAndEnsureSchema();
    if (!schema.ready || !schema.config) {
      console.error('Target velora.qulity_master sync is disabled or missing credentials in .env.');
      process.exit(1);
    }

    if (schema.addedColumns.length > 0) {
      console.log(
        `Added ${schema.addedColumns.length} missing column(s) to "${schema.config.database}.${schema.config.schema}.${schema.config.table}":`
      );
      console.log(`  ${schema.addedColumns.join(', ')}`);
    } else {
      console.log(
        `All columns from "qualities" are already present on "${schema.config.database}.${schema.config.schema}.${schema.config.table}".`
      );
    }

    const res = await veloraMasterSyncer.syncQualities(loaded.db.qualities);
    if (res) {
      console.log(
        `\nSync complete -> "${res.database}.${res.table}" (${res.inserted} inserted, ${res.updated} updated, ID column: ${res.idColumn}).`
      );
    }
  } finally {
    await veloraMasterSyncer.close();
    await sourcePool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('Velora master sync failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
