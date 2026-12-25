import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(__filename), '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

if (!process.env.DIRECT_URL || !/^postgres(?:ql)?:\/\//i.test(process.env.DIRECT_URL)) {
  throw new Error('DIRECT_URL must point to PostgreSQL before seeding.');
}
process.env.DATABASE_URL = process.env.DIRECT_URL;

const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.join(rootDir, 'server', 'generated', 'prisma'));
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

try {
  const tables = await prisma.$queryRawUnsafe(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema()",
  );
  let existingRows = 0;
  for (const item of tables) {
    const result = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${item.tablename}"`);
    existingRows += Number(result[0].count);
  }
  if (existingRows > 0) {
    throw new Error(`Refusing to seed a non-empty database (${existingRows} existing rows). Use the SQLite export importer to preserve the original records.`);
  }
} finally {
  await prisma.$disconnect();
}

const scripts = [
  'seed.ts', 'seed-phase2.ts', 'seed-phase3.ts', 'seed-phase4.ts',
  'seed-phase5.ts', 'seed-missing.ts', 'seed-doctor-fees.ts',
  'seed-guardians.ts', 'seed-compliance.ts', 'seed-engagement.ts',
  'seed-governance.ts', 'seed-interop.ts', 'seed-support-ops.ts',
  'seed-system.ts', 'seed-tech-platform.ts', 'seed-demo-extra.ts',
];
const tsxPath = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
for (const script of scripts) {
  console.log(`[seed-db] Running ${script}...`);
  execFileSync(process.execPath, [tsxPath, path.join(rootDir, 'prisma', script)], {
    cwd: rootDir,
    env: process.env,
    stdio: 'inherit',
  });
}
