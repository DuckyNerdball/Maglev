import fs from 'node:fs';
import path from 'node:path';
import { DOCS_SITE_ROOT, REPO_ROOT, writeOrCheck } from './lib.mjs';

const CHECK = process.argv.includes('--check');
const buildSiteSrc = fs.readFileSync(path.join(REPO_ROOT, 'site/build/build-site.mjs'), 'utf8');
const appJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'app.json'), 'utf8')).expo;

const fpMatch = buildSiteSrc.match(/const FINGERPRINT = '([0-9a-f]+)'/);
if (!fpMatch) {
  console.error('Could not find FINGERPRINT in site/build/build-site.mjs');
  process.exit(1);
}
const fingerprint = fpMatch[1];

const apkMatch = buildSiteSrc.match(/const APK_FILES = (\[[\s\S]*?\]);/);
const apkFiles = apkMatch
  ? new Function(`return ${apkMatch[1]}`)()
  : [
      { kind: 'arm64-v8a', label: 'Most phones from the last six years' },
      { kind: 'armeabi-v7a', label: 'Older 32-bit phones' },
      { kind: 'x86_64', label: 'Chromebooks and emulators' },
      { kind: 'universal', label: 'Any device, if you are not sure' },
    ];

const data = {
  version: appJson.version,
  fingerprint,
  apkFiles,
  latestReleaseUrl: 'https://github.com/Kaos599/Maglev/releases/latest',
  repoUrl: 'https://github.com/Kaos599/Maglev',
};

const outPath = path.join(DOCS_SITE_ROOT, 'src', 'data', 'install-facts.json');
const ok = writeOrCheck(outPath, `${JSON.stringify(data, null, 2)}\n`, CHECK);
console.log(`gen-install: v${data.version}, ${data.apkFiles.length} APKs`);
if (!ok) process.exit(1);
