#!/usr/bin/env node
/**
 * The spatial folder, copied into the portfolio site, and a drift check: the
 * way portfolio-tokens.mjs works, the other way round.
 *   node scripts/spatial-share.mjs --write   # copy src/spatial to the site
 *   node scripts/spatial-share.mjs --check   # name every file that differs
 * --check passes where there is no site beside this repo, and where the site
 * has not taken a copy yet. Point FES_SITE_DIR at a checkout to use another.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = join(WEB, 'src', 'spatial');
const SITE = resolve(process.env.FES_SITE_DIR ?? join(WEB, '..', '..', '..', 'site'));
const TO = join(SITE, 'lib', 'spatial');
const NOTE = 'GENERATED from Inchstone web/src/spatial by scripts/spatial-share.mjs. Do not edit: change it there and share it again.';

const files = (dir, root = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name), root) : [relative(root, join(dir, e.name)).replace(/\\/g, '/')])).sort();
const lf = (s) => s.replace(/\r\n/g, '\n');
/** The site resolves imports without endings, and its components run in the browser. */
function made(f) {
  const s = lf(readFileSync(join(FROM, f), 'utf8'));
  if (f.endsWith('.md')) return `<!-- ${NOTE} -->\n${s}`;
  if (f.endsWith('.css')) return `/* ${NOTE} */\n${s}`;
  const body = s.replace(/(from\s+'\.[^']*)\.tsx?'/g, "$1'");
  return `${f.endsWith('.tsx') ? "'use client';\n" : ''}/* ${NOTE} */\n${body}`;
}

const mode = process.argv[2];
if (mode !== '--write' && mode !== '--check') {
  console.error('usage: spatial-share.mjs --write | --check');
  process.exit(2);
}
if (!existsSync(join(SITE, 'app'))) {
  console.warn(`spatial-share: no site at ${SITE}${mode === '--check' ? '; nothing to check' : ''}`);
  process.exit(mode === '--check' ? 0 : 1);
}
const want = new Map(files(FROM).map((f) => [f, made(f)]));
if (mode === '--write') {
  for (const f of existsSync(TO) ? files(TO) : []) if (!want.has(f)) rmSync(join(TO, f));
  for (const [f, s] of want) {
    mkdirSync(dirname(join(TO, f)), { recursive: true });
    writeFileSync(join(TO, f), s);
  }
  console.log(`spatial-share: wrote ${want.size} files to ${TO}`);
} else if (!existsSync(TO)) {
  console.log('spatial-share: the site has no copy yet');
} else {
  const have = new Set(files(TO));
  const off = [...[...want].filter(([f, s]) => !have.has(f) || lf(readFileSync(join(TO, f), 'utf8')) !== s).map(([f]) => f), ...[...have].filter((f) => !want.has(f)).map((f) => `${f} (only in the site)`)];
  if (off.length) {
    console.error(`spatial-share: the site's copy differs:\n${off.map((f) => `  ${f}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`spatial-share: ${want.size} files match`);
}
