# Evercare HMS PostgreSQL Migration and Recovery

## Preserved source export
The `database/` directory retains the original SQLite export:
- `database-full-backup.dump`: source DDL and DML
- `database-schema.sql`: source schema
- `database-data.sql`: source rows
- `database-manifest.txt`: source row counts (120 tables; 2,572 records)

These files are the rollback source. Do not edit them as part of a PostgreSQL migration.

## PostgreSQL restore (recommended)

1. Create an empty PostgreSQL database.
2. Configure `DATABASE_URL` and `DIRECT_URL` in `.env`.
3. Run `npm ci`.
4. Run `npm run prisma:setup` to generate the PostgreSQL client and create the schema.
5. Run `npm run db:import:sqlite-export`.

The importer:
- Requires an empty target database and refuses to overwrite existing records.
- Reads the canonical `database/database-data.sql` and row-count manifest.
- Converts SQLite epoch-millisecond DateTime values to PostgreSQL timestamps and 0/1 values to booleans based on the generated PostgreSQL column types.
- Inserts parent tables before dependent tables and handles self-referencing foreign keys in a second pass.
- Validates all 120 table counts and the total of 2,572 records.
- Runs inside a transaction and rolls back the entire import on failure.

To validate counts without changing data, run `npm run db:verify:sqlite-export`. The verification mode checks that the target contains the expected records; it does not import them.

## SQLite rollback

The original SQLite dump is retained for recovery in an isolated SQLite environment. This PostgreSQL branch does not support switching the running application back to SQLite by changing only the connection URL; the Prisma provider is PostgreSQL.
