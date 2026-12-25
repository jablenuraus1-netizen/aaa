# Hospital HMS

Full-stack Hospital Management System built with React, TypeScript, Express, and Prisma (SQLite).

## Status
- Modules: 86 (Phase 5)
- Database: 119 Prisma models / SQLite tables (all 119 populated with seed data)
- Frontend: 36 pages (32 interactive CRUD/workflow pages, 4 read-only views)
- TypeScript: Server and client compile cleanly with zero errors

## Local Setup
1. Copy the root `.env.example` to `.env`.
2. Generate two different secrets (each command prints a cryptographically random value) and put them in `JWT_SECRET` and `JWT_REFRESH_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
3. Set `DATABASE_URL=file:./prisma/dev.db` for the bundled SQLite development setup. PostgreSQL is not the active Prisma provider in this branch.
4. Install the workspace dependencies: `npm ci`.
5. Generate the Prisma client and initialize the local database: `npx prisma generate --schema=prisma/schema.prisma` then `npm run prisma:setup`.
6. Start the bundled app: `npm run dev`, then open `http://localhost:3001`.
   - Health check: `http://localhost:3001/api/health`
   - For Vite hot reload, run `npm run dev:server` and `npm run dev:client` in separate terminals; open `http://localhost:5173`. The Vite proxy forwards API calls to port 3001.

The seeded demo administrator uses `super_admin@hospital.com` / `Admin@123`. Change this password immediately and never use the demo credential in a real deployment. The application now rejects requests without a valid bearer token; there is no automatic administrator session.
