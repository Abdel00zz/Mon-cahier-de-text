import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

/*
 * Une seule famille d'icônes : Lucide (licence ISC), réglée une fois à la
 * racine — 18 px, trait de 1,5 — comme dans une interface de type Claude.ai.
 */
const walk = (directory: string): string[] => readdirSync(directory).flatMap(name => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

test('le jeu d’icônes maison a disparu : tout vient de lucide-react', () => {
  assert.equal(existsSync('src/components/ui/icons.ts'), false);
  assert.equal(existsSync('src/features/editor/editorIcons.ts'), false);
  const offenders = walk('src').filter(path => /\.tsx?$/.test(path))
    .filter(path => /from\s+['"][^'"]*\/icons['"]/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, []);
});

test('taille et trait des icônes sont réglés une seule fois, à chaque racine', () => {
  for (const root of ['src/app/main.tsx', 'src/admin/index.tsx']) {
    assert.match(readFileSync(root, 'utf8'), /<LucideProvider size=\{18\} strokeWidth=\{1\.5\}>/, root);
  }
});
