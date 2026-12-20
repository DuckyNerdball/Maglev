import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHECK = process.argv.includes('--check');

const scripts = [
  'gen-settings.mjs',
  'gen-errors.mjs',
  'gen-sites.mjs',
  'gen-changelog.mjs',
  'gen-tips.mjs',
  'gen-install.mjs',
  'gen-guides.mjs',
  'gen-llms.mjs',
  'gen-markdown.mjs',
];

let failed = false;
for (const s of scripts) {
  const args = [path.join(HERE, s)];
  if (CHECK) args.push('--check');
  try {
    execFileSync(process.execPath, args, { stdio: 'inherit' });
  } catch {
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
