import path from 'node:path';
import dotenv from 'dotenv';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const schemaPath = path.join(rootDir, 'prisma', 'schema.prisma');
dotenv.config({ path: path.join(rootDir, '.env') });

if (!process.env.DATABASE_URL || !process.env.DIRECT_URL) {
  console.error('[setup-db] DATABASE_URL and DIRECT_URL must both point to PostgreSQL.');
  process.exit(1);
}
if (!/^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
  console.error('[setup-db] This branch requires PostgreSQL. SQLite URLs are not supported.');
  process.exit(1);
}

function run(args) {
  execFileSync(process.execPath, [path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js'), ...args], {
    cwd: rootDir,
    env: process.env,
    stdio: 'inherit',
  });
}

console.log('[setup-db] Generating PostgreSQL Prisma Client...');
run(['generate', '--schema', schemaPath]);
console.log('[setup-db] Applying non-destructive Prisma schema changes...');
run(['db', 'push', '--schema', schemaPath]);

if (process.env.SEED_DEMO_DATA === 'true') {
  console.log('[setup-db] SEED_DEMO_DATA=true; running demo seed scripts...');
  const seedScripts = [
    'seed.ts', 'seed-phase2.ts', 'seed-phase3.ts', 'seed-phase4.ts',
    'seed-phase5.ts', 'seed-missing.ts', 'seed-doctor-fees.ts',
    'seed-guardians.ts', 'seed-compliance.ts', 'seed-engagement.ts',
    'seed-governance.ts', 'seed-interop.ts', 'seed-support-ops.ts',
    'seed-system.ts', 'seed-tech-platform.ts', 'seed-demo-extra.ts',
  ];
  for (const script of seedScripts) {
    execFileSync(process.execPath, [path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(rootDir, 'prisma', script)], {
      cwd: rootDir,
      env: process.env,
      stdio: 'inherit',
    });
  }
}
