import dotenv from 'dotenv';
import {
  createEmptySyncState,
  createPostgresPool,
  ensurePostgresSchema,
  getPostgresConfigSummary,
  getPostgresTableCounts,
  loadDatabaseFromPostgres,
  syncDatabaseToPostgres,
} from './postgres.ts';
import { readJsonStoreFile } from './store.ts';

dotenv.config();

async function main() {
  const summary = getPostgresConfigSummary();
  if (!summary.configured) {
    console.error(
      'PostgreSQL is not configured in .env. Set PGHOST, PGPORT, PGDATABASE, PGUSER, and PGPASSWORD (or DATABASE_URL).'
    );
    process.exit(1);
  }

  const localDb = readJsonStoreFile();
  if (!localDb) {
    console.error('No local JSON store found at data/velora2-store.json (or VELORA_DATA_DIR). Nothing to migrate.');
    process.exit(1);
  }

  const pool = createPostgresPool();
  if (!pool) {
    console.error('Could not initialize PostgreSQL connection pool.');
    process.exit(1);
  }

  try {
    console.log(`Connecting to PostgreSQL "${summary.database}" at ${summary.host}:${summary.port}...`);
    await ensurePostgresSchema(pool);

    await loadDatabaseFromPostgres(pool);

    // Force full upsert of every row from local JSON into PostgreSQL
    localDb.settings.databaseTargetName = summary.database;
    await syncDatabaseToPostgres(pool, createEmptySyncState(), localDb);

    // Log summary of migrated tables
    const counts = await getPostgresTableCounts(pool);
    console.log(`\nMigration complete for database "${summary.database}":`);
    for (const row of counts) {
      console.log(`  - ${row.table.padEnd(36)} ${row.count}`);
    }
  } finally {
    await pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
