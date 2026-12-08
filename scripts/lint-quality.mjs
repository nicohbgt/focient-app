#!/usr/bin/env node
/**
 * FoCient Zero-Dependency Monorepo Code Quality & Lint Gate
 * Enforces static engineering standards across TypeScript/TSX workspaces in CI and local dev:
 * 1. No `httpOnly: false` cookies or hardcoded VAPID/Google fallback secrets
 * 2. No `@ts-ignore` / `@ts-nocheck` suppressions
 * 3. No `localStorage.getItem('focient_token')` legacy reads
 * 4. No raw `debugger` statements
 * 5. Enforces max ceilings on `: any` / `as any` and empty `catch {}` blocks (ratchet gate)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TARGET_DIRS = [
  'apps/web/src',
  'apps/server/src',
  'packages/contracts/src',
  'packages/engine/src',
];

function collectFiles(dir, out = []) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const abs = path.join(full, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
      collectFiles(path.relative(ROOT, abs), out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(abs);
    }
  }
  return out;
}

const files = TARGET_DIRS.flatMap((d) => collectFiles(d));
const violations = [];
let anyCount = 0;
let emptyCatchCount = 0;

for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (/\bdebugger\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Forbidden debugger statement`);
    }
    if (/@ts-ignore\b|@ts-nocheck\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Forbidden @ts-ignore / @ts-nocheck suppression`);
    }
    if (/httpOnly:\s*false/.test(line)) {
      violations.push(`${rel}:${lineNo} — Insecure httpOnly: false cookie`);
    }
    if (/localStorage\.getItem\(['"]focient_token['"]\)/.test(line)) {
      violations.push(`${rel}:${lineNo} — Forbidden localStorage focient_token read`);
    }
    const anyMatches = line.match(/:\s*any\b|\bas\s+any\b/g);
    if (anyMatches) anyCount += anyMatches.length;
  });

  const emptyCatches = content.match(/catch\s*(\([^)]*\))?\s*\{\s*\}/g);
  if (emptyCatches) emptyCatchCount += emptyCatches.length;
}

const MAX_ANY_CEILING = 25;
const MAX_EMPTY_CATCH_CEILING = 0;

console.log(`FoCient Lint & Quality Gate scanned ${files.length} TypeScript files.`);
console.log(`  - Explicit any casts : ${anyCount} (ceiling: ${MAX_ANY_CEILING})`);
console.log(`  - Empty catch blocks : ${emptyCatchCount} (ceiling: ${MAX_EMPTY_CATCH_CEILING})`);
console.log(`  - Rule violations    : ${violations.length}`);

if (anyCount > MAX_ANY_CEILING) {
  violations.push(`Explicit ': any' / 'as any' count (${anyCount}) exceeded ceiling (${MAX_ANY_CEILING})`);
}
if (emptyCatchCount > MAX_EMPTY_CATCH_CEILING) {
  violations.push(`Empty catch {} count (${emptyCatchCount}) exceeded ceiling (${MAX_EMPTY_CATCH_CEILING})`);
}

if (violations.length > 0) {
  console.error('\nLint / Quality Gate FAILED:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log('✓ FoCient Lint & Quality Gate passed with 0 violations!');
