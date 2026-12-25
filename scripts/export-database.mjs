import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const rootDir = path.resolve(process.cwd());
const dbPath = path.join(rootDir, 'prisma', 'dev.db');
const dbDir = path.join(rootDir, 'database');

fs.mkdirSync(dbDir, { recursive: true });

if (!fs.existsSync(dbPath)) {
  console.error('[export-database] SQLite database not found at:', dbPath);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);

console.log('Inspecting SQLite database tables...');
const tablesQuery = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;").all();
const tables = tablesQuery.map(r => r.name);

console.log(`Found ${tables.length} tables in database.`);

let schemaSql = `-- Evercare HMS Database Schema Export (SQLite / PostgreSQL Compatible)\n`;
schemaSql += `-- Exported at: ${new Date().toISOString()}\n\n`;

let dataSql = `-- Evercare HMS Database Data Export\n`;
dataSql += `-- Exported at: ${new Date().toISOString()}\n\n`;

let manifestContent = `EVERCARE HMS DATABASE MANIFEST\n`;
manifestContent += `================================\n`;
manifestContent += `Export Timestamp: ${new Date().toISOString()}\n`;
manifestContent += `Total Tables: ${tables.length}\n\n`;
manifestContent += `TABLE NAME | RECORD COUNT\n`;
manifestContent += `----------------------------------------\n`;

const dumpParts = [];
dumpParts.push(schemaSql);

let totalRecords = 0;

for (const tableName of tables) {
  const ddlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?;").get(tableName);
  const ddl = ddlRow && ddlRow.sql ? ddlRow.sql + ';\n\n' : `-- Table ${tableName}\n\n`;
  schemaSql += ddl;
  dumpParts.push(ddl);

  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM "${tableName}";`).get();
  const count = countRow ? countRow.cnt : 0;
  totalRecords += count;

  manifestContent += `${tableName.padEnd(35, ' ')} | ${count}\n`;
  console.log(`Table: ${tableName} — ${count} rows`);

  if (count > 0) {
    const rows = db.prepare(`SELECT * FROM "${tableName}";`).all();
    if (rows.length > 0) {
      const columns = Object.keys(rows[0]);
      dataSql += `-- Data for table: ${tableName} (${count} rows)\n`;
      dumpParts.push(`-- Data for table: ${tableName}\n`);

      for (const row of rows) {
        const colsEscaped = columns.map(c => `"${c}"`).join(', ');
        const valsEscaped = columns.map(c => {
          const val = row[c];
          if (val === null || val === undefined) return 'NULL';
          if (typeof val === 'number') return val;
          if (typeof val === 'boolean') return val ? 1 : 0;
          if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
          return `'${String(val).replace(/'/g, "''")}'`;
        }).join(', ');

        const insertStmt = `INSERT INTO "${tableName}" (${colsEscaped}) VALUES (${valsEscaped});\n`;
        dataSql += insertStmt;
        dumpParts.push(insertStmt);
      }
      dataSql += '\n';
      dumpParts.push('\n');
    }
  }
}

manifestContent += `----------------------------------------\n`;
manifestContent += `TOTAL RECORDS EXPORTED: ${totalRecords}\n`;

fs.writeFileSync(path.join(dbDir, 'database-schema.sql'), schemaSql, 'utf8');
fs.writeFileSync(path.join(dbDir, 'database-data.sql'), dataSql, 'utf8');
fs.writeFileSync(path.join(dbDir, 'database-manifest.txt'), manifestContent, 'utf8');
fs.writeFileSync(path.join(dbDir, 'database-full-backup.dump'), dumpParts.join(''), 'utf8');

const restoreGuide = `# Evercare HMS Database Restoration Guide

This document outlines how to restore the Evercare HMS database from the provided full backup and schema exports into SQLite or PostgreSQL.

## Files Included in /database:
1. \`database-full-backup.dump\` — Complete SQL DDL + DML dump containing all tables, constraints, and demo data records.
2. \`database-schema.sql\` — Complete database schema DDL definitions for all tables.
3. \`database-data.sql\` — Complete database records and demo data rows across all tables.
4. \`database-manifest.txt\` — Inventory of table names and exact record counts.

## Restoration Instructions (SQLite - Default):
If using SQLite (matching Prisma schema \`schema.prisma\`):
\`\`\`bash
sqlite3 prisma/dev.db < database/database-full-backup.dump
\`\`\`
Or via Prisma:
\`\`\`bash
npx prisma db push
npx tsx prisma/seed.ts
\`\`\`

## Restoration Instructions (PostgreSQL / Supabase):
If migrating to PostgreSQL / Supabase:
1. Update \`prisma/schema.prisma\` datasource provider to \`postgresql\`.
2. Update \`DATABASE_URL\` in your \`.env\` to point to your PostgreSQL instance.
3. Run Prisma migration:
\`\`\`bash
npx prisma db push
\`\`\`
4. Import data using standard PostgreSQL migration tools or via the provided SQL dump.
`;

fs.writeFileSync(path.join(dbDir, 'database-restore-guide.md'), restoreGuide, 'utf8');

console.log('Database export completed successfully into /database directory.');
