import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TESTS_DIR = path.join(ROOT, 'tests');

function discover(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      discover(full, out);
    } else if (/^test-.*\.(?:ts|mjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = discover(TESTS_DIR).sort((a, b) => a.localeCompare(b));
if (files.length === 0) {
  console.log('Aucun test trouvé dans tests/.');
  process.exit(0);
}

let failed = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/');
  const isTs = file.endsWith('.ts');
  const args = isTs ? ['--import', 'tsx', '--test', file] : ['--test', file];
  const res = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`Échec : ${rel}`);
    failed += 1;
  }
}

console.log(`Tests : ${files.length - failed}/${files.length} réussi(s).`);
process.exit(failed ? 1 : 0);
