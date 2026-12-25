# Evercare HMS Database Restoration Guide

This document outlines how to restore the Evercare HMS database from the provided full backup and schema exports into SQLite or PostgreSQL.

## Files Included in /database:
1. `database-full-backup.dump` — Complete SQL DDL + DML dump containing all tables, constraints, and demo data records.
2. `database-schema.sql` — Complete database schema DDL definitions for all tables.
3. `database-data.sql` — Complete database records and demo data rows across all tables.
4. `database-manifest.txt` — Inventory of table names and exact record counts.

## Restoration Instructions (SQLite - Default):
If using SQLite (matching Prisma schema `schema.prisma`):
```bash
sqlite3 prisma/dev.db < database/database-full-backup.dump
```
Or via Prisma:
```bash
npx prisma db push
npx tsx prisma/seed.ts
```

## Restoration Instructions (PostgreSQL / Supabase):
If migrating to PostgreSQL / Supabase:
1. Update `prisma/schema.prisma` datasource provider to `postgresql`.
2. Update `DATABASE_URL` in your `.env` to point to your PostgreSQL instance.
3. Run Prisma migration:
```bash
npx prisma db push
```
4. Import data using standard PostgreSQL migration tools or via the provided SQL dump.
