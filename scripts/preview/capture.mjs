/**
 * Capture multi-plateforme des écrans d'aperçu via `playwright-cli` (Chromium).
 * Usage :
 *   node scripts/preview/capture.mjs [--base http://localhost:3000] [--out tmp/preview-captures] [--screens classes,editor,schedule]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3000' },
    out: { type: 'string', default: 'tmp/preview-captures' },
    screens: { type: 'string', default: 'classes,editor,schedule,evaluations,auth,gallery' },
    langs: { type: 'string', default: 'fr,ar' },
  },
});

const outDir = path.resolve(values.out);
fs.mkdirSync(outDir, { recursive: true });
const screens = values.screens.split(',').map(s => s.trim()).filter(Boolean);
const langs = values.langs.split(',').map(s => s.trim()).filter(Boolean);

const run = args => execFileSync('playwright-cli', args, { stdio: 'inherit' });

try {
  let opened = false;
  for (const screen of screens) {
    for (const lang of langs) {
      const url = `${values.base}/scripts/preview/index.html?screen=${encodeURIComponent(screen)}&lang=${encodeURIComponent(lang)}`;
      const target = path.join(outDir, `${screen}-${lang}.png`);
      if (!opened) {
        run(['open', url, '--browser=chromium']);
        opened = true;
      } else {
        run(['goto', url]);
      }
      run(['resize', '1280', '800']);
      run(['screenshot', `--filename=${target}`]);
      console.log(`Capture écrite : ${target}`);
    }
  }
} finally {
  try { run(['close']); } catch {}
}
