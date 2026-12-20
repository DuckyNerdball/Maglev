import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Write content to filePath, or in --check mode verify it matches disk. */
export function writeOrCheck(filePath, content, check) {
  const rel = path.relative(process.cwd(), filePath);
  if (check) {
    if (!fs.existsSync(filePath)) {
      console.error(`Missing generated file: ${rel} (run npm run gen)`);
      return false;
    }
    const existing = fs.readFileSync(filePath, 'utf8');
    if (existing !== content) {
      console.error(`Stale generated file: ${rel} (run npm run gen)`);
      return false;
    }
    return true;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

export const DOCS_SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(DOCS_SITE_ROOT, '..');
export const DOCS_OUT = path.join(DOCS_SITE_ROOT, 'src', 'content', 'docs');

export function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escYaml(s) {
  return JSON.stringify(String(s));
}
