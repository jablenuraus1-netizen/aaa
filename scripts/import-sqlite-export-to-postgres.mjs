import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(__filename), '..');
dotenv.config({ path: path.join(rootDir, '.env') });

if (!process.env.DIRECT_URL || !/^postgres(?:ql)?:\/\//i.test(process.env.DIRECT_URL)) {
  throw new Error('DIRECT_URL must point to the target PostgreSQL database for a reliable import.');
}

const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.join(rootDir, 'server', 'generated', 'prisma'));
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });
const dataPath = path.join(rootDir, 'database', 'database-data.sql');
const manifestPath = path.join(rootDir, 'database', 'database-manifest.txt');
const verifyOnly = process.argv.includes('--verify-only');

function parseValues(source) {
  const values = [];
  let i = 0;
  while (i < source.length) {
    while (i < source.length && /[\s,]/.test(source[i])) i++;
    if (i >= source.length) break;
    if (source[i] === "'") {
      i++;
      let value = '';
      let closed = false;
      while (i < source.length) {
        if (source[i] === "'" && source[i + 1] === "'") {
          value += "'";
          i += 2;
        } else if (source[i] === "'") {
          i++;
          closed = true;
          break;
        } else {
          value += source[i++];
        }
      }
      if (!closed) throw new Error('Unterminated SQL string literal.');
      values.push(value);
    } else {
      const start = i;
      while (i < source.length && source[i] !== ',') i++;
      const token = source.slice(start, i).trim();
      if (/^NULL$/i.test(token)) values.push(null);
      else if (/^(TRUE|FALSE)$/i.test(token)) values.push(/^TRUE$/i.test(token));
      else if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(token)) values.push(Number(token));
      else throw new Error(`Unsupported SQL value token: ${token.slice(0, 80)}`);
    }
    while (i < source.length && /\s/.test(source[i])) i++;
    if (i < source.length && source[i] === ',') i++;
    else if (i < source.length) throw new Error('Unexpected characters after SQL value.');
  }
  return values;
}

function parseInsert(line) {
  const match = line.match(/^INSERT INTO "((?:[^"]|"")*)" \(([\s\S]*?)\) VALUES \(([\s\S]*)\);$/);
  if (!match) throw new Error(`Unsupported INSERT statement: ${line.slice(0, 160)}`);
  const table = match[1].replace(/""/g, '"');
  const columns = [...match[2].matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"'));
  const values = parseValues(match[3]);
  if (columns.length !== values.length) throw new Error(`Column/value mismatch in ${table}`);
  return { table, columns, values };
}

function loadManifest() {
  const manifest = new Map();
  for (const line of fs.readFileSync(manifestPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^(.+?)\s+\|\s+(\d+)$/);
    if (match) manifest.set(match[1].trim(), Number(match[2]));
  }
  if (manifest.size !== 120) throw new Error(`Expected 120 manifest tables, found ${manifest.size}.`);
  const total = [...manifest.values()].reduce((sum, count) => sum + count, 0);
  if (total !== 2572) throw new Error(`Expected 2,572 source records, manifest contains ${total}.`);
  return manifest;
}

function convertValue(value, dataType, table, column) {
  if (value === null) return null;
  if (dataType === 'boolean') {
    if (value === true || value === false) return value;
    if (value === 1 || value === '1') return true;
    if (value === 0 || value === '0') return false;
    throw new Error(`Cannot convert ${table}.${column} to boolean: ${value}`);
  }
  if (dataType === 'timestamp without time zone' || dataType === 'timestamp with time zone') {
    if (typeof value === 'number' || (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value))) {
      const numeric = Number(value);
      const milliseconds = Math.abs(numeric) < 100000000000 ? numeric * 1000 : numeric;
      const date = new Date(milliseconds);
      if (Number.isNaN(date.getTime())) throw new Error('Invalid timestamp in ' + table + '.' + column + ': ' + value);
      return date.toISOString();
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('Invalid timestamp in ' + table + '.' + column + ': ' + value);
    return date.toISOString();
  }
  return value;
}

async function main() {
  if (!fs.existsSync(dataPath)) throw new Error(`Missing source export: ${dataPath}`);
  const expected = loadManifest();
  const sourceRows = new Map([...expected.keys()].map((table) => [table, []]));

  const sqlExport = fs.readFileSync(dataPath, 'utf8');
  let scanOffset = 0;
  while (true) {
    const start = sqlExport.indexOf('INSERT INTO ', scanOffset);
    if (start < 0) break;
    let end = start;
    let inString = false;
    while (end < sqlExport.length) {
      const char = sqlExport[end];
      if (char === "'") {
        if (inString && sqlExport[end + 1] === "'") {
          end += 2;
          continue;
        }
        inString = !inString;
      } else if (char === ';' && !inString) {
        break;
      }
      end++;
    }
    if (end >= sqlExport.length) throw new Error('Unterminated INSERT statement in database-data.sql');
    const insert = parseInsert(sqlExport.slice(start, end + 1));
    if (!sourceRows.has(insert.table)) throw new Error(`Table not present in manifest: ${insert.table}`);
    sourceRows.get(insert.table).push(insert);
    scanOffset = end + 1;
  }

  for (const [table, rows] of sourceRows) {
    if (rows.length !== expected.get(table)) {
      throw new Error(`Source count mismatch for ${table}: manifest=${expected.get(table)}, SQL inserts=${rows.length}`);
    }
  }

  const columns = await prisma.$queryRawUnsafe(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = current_schema()
    ORDER BY table_name, ordinal_position
  `);
  const columnTypes = new Map();
  for (const item of columns) {
    if (!columnTypes.has(item.table_name)) columnTypes.set(item.table_name, new Map());
    columnTypes.get(item.table_name).set(item.column_name, item.data_type);
  }

  const missingTables = [...expected.keys()].filter((table) => !columnTypes.has(table));
  if (missingTables.length) throw new Error(`PostgreSQL schema is missing tables: ${missingTables.join(', ')}`);

  const foreignKeys = await prisma.$queryRawUnsafe(`
    SELECT tc.table_name, kcu.column_name, ccu.table_name AS foreign_table_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name AND tc.constraint_schema = kcu.constraint_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.constraint_schema
    WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = current_schema()
  `);
  const dependencies = new Map([...expected.keys()].map((table) => [table, new Set()]));
  const selfReferences = new Map([...expected.keys()].map((table) => [table, new Set()]));
  for (const fk of foreignKeys) {
    if (!dependencies.has(fk.table_name) || !expected.has(fk.foreign_table_name)) continue;
    if (fk.table_name === fk.foreign_table_name) selfReferences.get(fk.table_name).add(fk.column_name);
    else dependencies.get(fk.table_name).add(fk.foreign_table_name);
  }

  const ordered = [];
  const remaining = new Set(expected.keys());
  while (remaining.size) {
    const ready = [...remaining].filter((table) => [...dependencies.get(table)].every((parent) => !remaining.has(parent)));
    if (!ready.length) {
      throw new Error(`Foreign-key dependency cycle detected between tables: ${[...remaining].join(', ')}`);
    }
    for (const table of ready) {
      ordered.push(table);
      remaining.delete(table);
    }
  }

  const primaryKeys = await prisma.$queryRawUnsafe(`
    SELECT tc.table_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name AND tc.constraint_schema = kcu.constraint_schema
    WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = current_schema()
  `);
  const primaryKeyByTable = new Map();
  for (const item of primaryKeys) {
    if (primaryKeyByTable.has(item.table_name)) throw new Error(`Composite primary key not supported by importer: ${item.table_name}`);
    primaryKeyByTable.set(item.table_name, item.column_name);
  }

  await prisma.$transaction(async (tx) => {
    for (const table of expected.keys()) {
      const result = await tx.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}"`);
      const count = Number(result[0].count);
      if (verifyOnly) {
        if (count !== expected.get(table)) throw new Error(`Verification failed for ${table}: expected ${expected.get(table)}, found ${count}`);
      } else if (count !== 0) {
        throw new Error(`Refusing to import into non-empty table ${table} (found ${count} rows). Use a fresh empty database.`);
      }
    }

    if (verifyOnly) {
      console.log('Verified all 120 PostgreSQL tables and all 2,572 records.');
      return;
    }

    const deferredUpdates = [];
    for (const table of ordered) {
      const rows = sourceRows.get(table);
      if (!rows.length) continue;
      const tableTypes = columnTypes.get(table);
      const selfCols = selfReferences.get(table);
      const pk = primaryKeyByTable.get(table);
      if (!pk) throw new Error(`Primary key not found for ${table}`);

      for (let offset = 0; offset < rows.length; offset += 100) {
        const batch = rows.slice(offset, offset + 100);
        const names = batch[0].columns;
        const placeholders = [];
        const params = [];
        for (const row of batch) {
          const rowValues = [...row.values];
          for (const selfColumn of selfCols) {
            const columnIndex = row.columns.indexOf(selfColumn);
            if (columnIndex >= 0 && rowValues[columnIndex] !== null) {
              deferredUpdates.push({ table, pk, pkValue: row.values[row.columns.indexOf(pk)], column: selfColumn, value: rowValues[columnIndex] });
              rowValues[columnIndex] = null;
            }
          }
          const tuple = [];
          for (let i = 0; i < row.columns.length; i++) {
            const column = row.columns[i];
            const type = tableTypes.get(column);
            if (!type) throw new Error(`Column not found in PostgreSQL schema: ${table}.${column}`);
            params.push(convertValue(rowValues[i], type, table, column));
            let placeholder = String.fromCharCode(36) + params.length;
            if (type === 'timestamp without time zone') placeholder += '::timestamp';
            else if (type === 'timestamp with time zone') placeholder += '::timestamptz';
            else if (type === 'boolean') placeholder += '::boolean';
            tuple.push(placeholder);
          }
          placeholders.push(`(${tuple.join(', ')})`);
        }
        const quotedColumns = names.map((name) => `"${name}"`).join(', ');
        await tx.$executeRawUnsafe(`INSERT INTO "${table}" (${quotedColumns}) VALUES ${placeholders.join(', ')}`, ...params);
      }
      console.log(`Imported ${table}: ${rows.length} rows`);
    }

    for (const update of deferredUpdates) {
      await tx.$executeRawUnsafe(
        `UPDATE "${update.table}" SET "${update.column}" = $1 WHERE "${update.pk}" = $2`,
        update.value,
        update.pkValue,
      );
    }

    let total = 0;
    for (const [table, expectedCount] of expected) {
      const result = await tx.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}"`);
      const count = Number(result[0].count);
      if (count !== expectedCount) throw new Error(`Post-import count mismatch for ${table}: expected ${expectedCount}, found ${count}`);
      total += count;
    }
    if (total !== 2572) throw new Error(`Post-import total mismatch: expected 2,572, found ${total}`);
  }, { maxWait: 10000, timeout: 120000 });

  console.log(verifyOnly ? 'PostgreSQL data verification passed.' : 'PostgreSQL import completed: 120 tables, 2,572 records.');
}

main()
  .catch((error) => {
    console.error('[postgres-import] FAILED:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
 + params.length;
            if (type === 'timestamp without time zone') placeholder += '::timestamp';
            else if (type === 'timestamp with time zone') placeholder += '::timestamptz';
            else if (type === 'boolean') placeholder += '::boolean';
            tuple.push(placeholder);
          }
          placeholders.push(`(${tuple.join(', ')})`);
        }
        const quotedColumns = names.map((name) => `"${name}"`).join(', ');
        await tx.$executeRawUnsafe(`INSERT INTO "${table}" (${quotedColumns}) VALUES ${placeholders.join(', ')}`, ...params);
      }
      console.log(`Imported ${table}: ${rows.length} rows`);
    }

    for (const update of deferredUpdates) {
      await tx.$executeRawUnsafe(
        `UPDATE "${update.table}" SET "${update.column}" = $1 WHERE "${update.pk}" = $2`,
        update.value,
        update.pkValue,
      );
    }

    let total = 0;
    for (const [table, expectedCount] of expected) {
      const result = await tx.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}"`);
      const count = Number(result[0].count);
      if (count !== expectedCount) throw new Error(`Post-import count mismatch for ${table}: expected ${expectedCount}, found ${count}`);
      total += count;
    }
    if (total !== 2572) throw new Error(`Post-import total mismatch: expected 2,572, found ${total}`);
  }, { maxWait: 10000, timeout: 120000 });

  console.log(verifyOnly ? 'PostgreSQL data verification passed.' : 'PostgreSQL import completed: 120 tables, 2,572 records.');
}

main()
  .catch((error) => {
    console.error('[postgres-import] FAILED:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
