import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';

const rootDir = path.resolve(process.cwd());
const zipPath = path.join(rootDir, 'client', 'public', 'evercare-hospital-hms-portable.zip');

const zip = new AdmZip();

const excludeDirs = new Set([
  'node_modules',
  'dist',
  '.git',
  '.bun',
  'uploads',
  'server/uploads',
  'server/dist',
  'client/dist',
  '.vscode',
]);

const excludeFiles = new Set([
  'bun.lock',
  'bun.lockb',
  'bunfig.toml',
  '.DS_Store',
  'Thumbs.db',
]);

function shouldExclude(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  for (const part of parts) {
    if (excludeDirs.has(part)) return true;
  }
  const filename = parts[parts.length - 1];
  if (excludeFiles.has(filename)) return true;
  if (filename.endsWith('.db') || filename.endsWith('.db-journal') || filename.endsWith('.db-wal') || filename.endsWith('.db-shm')) {
    return true;
  }
  if (normalized.includes('server/uploads/') || normalized.includes('uploads/')) {
    return true;
  }
  return false;
}

function addRecursive(dir, base) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(rootDir, fullPath);
    if (shouldExclude(relPath)) continue;

    if (entry.isDirectory()) {
      addRecursive(fullPath, base);
    } else if (entry.isFile()) {
      const folderInZip = path.dirname(relPath) === '.' ? '' : path.dirname(relPath);
      zip.addLocalFile(fullPath, folderInZip);
      console.log(`[ZIP] Added: ${relPath}`);
    }
  }
}

console.log('Building portable ZIP archive...');
fs.mkdirSync(path.dirname(zipPath), { recursive: true });
addRecursive(rootDir, rootDir);
zip.writeZip(zipPath);
console.log(`Successfully generated portable ZIP at: ${zipPath}`);
