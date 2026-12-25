# Hospital HMS

Full-stack Hospital Management System built with React, TypeScript, Express, and Prisma (PostgreSQL).

## Application inventory
- Modules: 86 (Phase 5)
- Prisma models: 119
- Existing demo database export: 120 tables and 2,572 records
- Frontend: 36 pages (32 interactive CRUD/workflow pages, 4 read-only views)

## Requirements
- Node.js 22 or newer
- npm
- PostgreSQL 14 or newer

## Local setup (Windows PowerShell)

1. Install PostgreSQL and make sure the PostgreSQL service is running.
2. Create the application database:
   ```powershell
   createdb -U postgres evercare_hms
   ```
   If `createdb` is not on PATH, use pgAdmin or add PostgreSQL's `bin` directory to PATH.
3. Copy `.env.example` to `.env`. Set both `DATABASE_URL` and `DIRECT_URL` to your local PostgreSQL connection string. For local PostgreSQL, both can use the same URL.
4. Generate two different secrets and set `JWT_SECRET` and `JWT_REFRESH_SECRET`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
5. Install dependencies and initialize the PostgreSQL schema:
   ```powershell
   npm ci
   npm run prisma:setup
   ```
6. Import the preserved SQLite export (2,572 records across 120 tables):
   ```powershell
   npm run db:import:sqlite-export
   ```
   The importer refuses to run against non-empty tables, converts SQLite epoch-millisecond dates and integer booleans to PostgreSQL types, orders inserts by foreign-key dependencies, and verifies every table count. It runs in a transaction; a failed import rolls back.
7. Start the app:
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3001`; health check: `http://localhost:3001/api/health`.

## Existing data and rollback

The original `database/database-full-backup.dump`, schema, data export, and manifest remain unchanged as the SQLite recovery source. Do not run the seed scripts after importing this export; that would create duplicate demo records. To initialize an empty demo database without the export, set `SEED_DEMO_DATA=true` before running setup.

## Hosted PostgreSQL / Supabase

Use a direct PostgreSQL URL for `DIRECT_URL` (schema pushes and administrative operations) and the provider's runtime/pooler URL for `DATABASE_URL` if it supplies one. Keep both values private. Apply the schema with `npm run prisma:migrate`, then import the SQLite export once into an empty database.

The seeded demo administrator credential is `super_admin@hospital.com` / `Admin@123`. It is a public demo credential; change it immediately and never use it in a real deployment.
