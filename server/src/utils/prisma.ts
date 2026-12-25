import { PrismaClient } from '../../generated/prisma';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required. Configure PostgreSQL before starting Hospital HMS.');
}
if (!/^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
  throw new Error('Hospital HMS requires PostgreSQL. SQLite fallback has been removed.');
}

export const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});
