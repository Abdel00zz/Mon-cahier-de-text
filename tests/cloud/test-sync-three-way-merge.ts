import test from 'node:test';
import assert from 'node:assert/strict';
import type { LessonsData } from '../../src/types';
import { mergeNotebooks, mergeRecords, notebookFromLines, notebookLines, stableJson } from '../../src/domain/sync/threeWayMerge';

const notebook = (): LessonsData => [
  {
    type: 'chapter', title: 'Suites numériques', _tempId: 'ch1',
    sections: [
      {
        name: 'Généralités', _tempId: 's1',
        items: [
          { type: 'definition', title: 'Suite', description: 'u : ℕ → ℝ', _tempId: 'i1' },
          { type: 'exemple', title: 'Suite arithmétique', _tempId: 'i2' },
        ],
        subsections: [{ name: 'Monotonie', _tempId: 'ss1', items: [{ type: 'propriete', title: 'Croissance', _tempId: 'i3' }] }],
      },
      { name: 'Limites', _tempId: 's2', items: [{ type: 'theoreme', title: 'Gendarmes', _tempId: 'i4' }] },
    ],
  },
  { type: 'controle_continu', title: 'Contrôle 1', date: '2026-10-12', _tempId: 'cc1' },
  {
    type: 'chapter', title: 'Dérivation', _tempId: 'ch2',
    sections: [{ name: 'Nombre dérivé', _tempId: 's3', items: [{ type: 'definition', title: 'Taux', _tempId: 'i5' }] }],
  },
] as LessonsData;

const edit = (data: LessonsData, change: (draft: any) => void): LessonsData => {
  const draft = structuredClone(data);
  change(draft);
  return draft;
};
const same = (actual: unknown, expected: unknown, message?: string) => assert.equal(stableJson(actual), stableJson(expected), message);

test('aplatir puis reconstruire rend le cahier à l’identique', () => {
  const data = notebook();
  same(notebookFromLines(notebookLines(data)), data);
  same(notebookFromLines(notebookLines([])), []);
});

test('une modification faite d’un seul côté est reprise telle quelle', () => {
  const base = notebook();
  const changed = edit(base, d => { d[0].sections[0].items[1].description = 'u(n+1) = u(n) + r'; });
  for (const prefer of ['local', 'remote'] as const) {
    same(mergeNotebooks(base, changed, base, prefer).merged, changed);
    same(mergeNotebooks(base, base, changed, prefer).merged, changed);
    same(mergeNotebooks(base, changed, changed, prefer).merged, changed);
    assert.equal(mergeNotebooks(base, changed, base, prefer).conflicts, 0);
  }
});

test('deux machines, deux chapitres différents : les deux saisies sont gardées', () => {
  const base = notebook();
  const local = edit(base, d => { d[0].sections[1].items.push({ type: 'exercice', title: 'Ex. 12 p. 40', _tempId: 'L1' }); });
  const remote = edit(base, d => { d[2].sections[0].items.push({ type: 'exercice', title: 'Ex. 3 p. 61', _tempId: 'R1' }); });
  const { merged, conflicts } = mergeNotebooks(base, local, remote, 'remote');
  assert.equal(conflicts, 0);
  same(merged, edit(base, d => {
    d[0].sections[1].items.push({ type: 'exercice', title: 'Ex. 12 p. 40', _tempId: 'L1' });
    d[2].sections[0].items.push({ type: 'exercice', title: 'Ex. 3 p. 61', _tempId: 'R1' });
  }));
});

test('même élément, champs différents : fusion champ par champ sans perte', () => {
  const base = notebook();
  const local = edit(base, d => { d[0].sections[0].items[0].date = '2026-09-15'; });
  const remote = edit(base, d => { d[0].sections[0].items[0].remark = 'À revoir'; });
  const { merged, conflicts } = mergeNotebooks(base, local, remote, 'local');
  assert.equal(conflicts, 0);
  same(merged, edit(base, d => Object.assign(d[0].sections[0].items[0], { date: '2026-09-15', remark: 'À revoir' })));
});

test('même champ changé des deux côtés : la version préférée gagne, le conflit est compté', () => {
  const base = notebook();
  const local = edit(base, d => { d[0].title = 'Suites (local)'; });
  const remote = edit(base, d => { d[0].title = 'Suites (cloud)'; });
  assert.equal(mergeNotebooks(base, local, remote, 'local').conflicts, 1);
  assert.equal((mergeNotebooks(base, local, remote, 'local').merged[0] as any).title, 'Suites (local)');
  assert.equal((mergeNotebooks(base, local, remote, 'remote').merged[0] as any).title, 'Suites (cloud)');
});

test('deux ajouts au même endroit : les deux sont gardés, un ajout identique une seule fois', () => {
  const base = notebook();
  const shared = { type: 'exercice', title: 'Ex. 1', _tempId: 'S' };
  const local = edit(base, d => { d[1].title = 'Contrôle 1'; d.splice(2, 0, { type: 'devoir_maison', title: 'DM 1', _tempId: 'L' }, shared); });
  const remote = edit(base, d => { d.splice(2, 0, { type: 'oral', title: 'Oral', _tempId: 'R' }, shared); });
  const { merged, conflicts } = mergeNotebooks(base, local, remote, 'remote');
  assert.equal(conflicts, 0);
  assert.deepEqual(merged.map(node => (node as any)._tempId), ['ch1', 'cc1', 'L', 'S', 'R', 'ch2']);
});

test('ajouts simultanés au même endroit : chacun reste chez son parent', () => {
  const base = notebook();
  // Un exercice ajouté à « Limites », une section et un chapitre ajoutés au même point.
  const local = edit(base, d => { d[0].sections[1].items.push({ type: 'exercice', title: 'Ex. L', _tempId: 'L' }); });
  const remote = edit(base, d => {
    d[0].sections.push({ name: 'Continuité', _tempId: 's9', items: [{ type: 'definition', title: 'Déf. R', _tempId: 'R' }] });
    d.splice(1, 0, { type: 'chapter', title: 'Nouveau', _tempId: 'ch9', sections: [{ name: 'Intro', _tempId: 's10' }] });
  });
  for (const prefer of ['local', 'remote'] as const) {
    const merged = mergeNotebooks(base, local, remote, prefer).merged as any;
    assert.deepEqual(merged[0].sections[1].items.map((item: any) => item._tempId), ['i4', 'L'], `exercice dans « Limites » (${prefer})`);
    assert.deepEqual(merged[0].sections[2].items.map((item: any) => item._tempId), ['R'], `section ajoutée intacte (${prefer})`);
    assert.deepEqual(merged.map((node: any) => node._tempId), ['ch1', 'ch9', 'cc1', 'ch2'], `chapitre ajouté à sa place (${prefer})`);
  }
});

test('suppression d’un côté, modification ailleurs de l’autre : les deux s’appliquent', () => {
  const base = notebook();
  const local = edit(base, d => { d.splice(1, 1); });
  const remote = edit(base, d => { d[2].sections[0].name = 'Nombre dérivé en a'; });
  const { merged, conflicts } = mergeNotebooks(base, local, remote, 'local');
  assert.equal(conflicts, 0);
  assert.deepEqual(merged.map(node => (node as any)._tempId), ['ch1', 'ch2']);
  assert.equal((merged[1] as any).sections[0].name, 'Nombre dérivé en a');
});

test('chapitre supprimé d’un côté, section ajoutée dedans de l’autre : rien n’est perdu', () => {
  const base = notebook();
  const local = edit(base, d => { d.splice(2, 1); });
  const remote = edit(base, d => { d[2].sections.push({ name: 'Fonction dérivée', _tempId: 's4', items: [{ type: 'definition', title: 'f′', _tempId: 'i6' }] }); });
  const { merged, conflicts } = mergeNotebooks(base, local, remote, 'local');
  assert.equal(conflicts, 1, 'signalé au professeur');
  const lines = notebookLines(merged).join('\n');
  assert.match(lines, /Fonction dérivée/, 'la nouvelle section survit');
  assert.equal((merged[2] as any)?._tempId, 'ch2', 'dans son chapitre d’origine');
  assert.match(lines, /"i6"/, 'avec son contenu');
  same(notebookFromLines(notebookLines(merged)), merged, 'résultat toujours bien formé');
});

/* ── Propriétés sur des cahiers aléatoires ────────────────────────────── */

const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const randomNotebook = (next: () => number): LessonsData => {
  let id = 0;
  const items = () => Array.from({ length: Math.floor(next() * 3) }, () => ({ type: 'exercice', title: `Ex ${id}`, _tempId: `i${id++}` }));
  const level = (depth: number): any => {
    const node: any = depth === 0 ? { type: 'chapter', title: `Ch ${id}`, _tempId: `n${id++}` } : { name: `S ${id}`, _tempId: `n${id++}` };
    if (next() < 0.8) node.items = items();
    if (depth < 3 && next() < 0.7) node[['sections', 'subsections', 'subsubsections'][depth]] = Array.from({ length: Math.floor(next() * 3) }, () => level(depth + 1));
    return node;
  };
  return Array.from({ length: 1 + Math.floor(next() * 4) }, () => level(0));
};

/** Une retouche au hasard : champ modifié, élément ajouté ou supprimé. */
const randomEdit = (data: LessonsData, next: () => number, tag: string, insertOnly = false): LessonsData => edit(data, draft => {
  const holders: any[][] = [draft];
  const walk = (node: any) => {
    for (const key of ['items', 'sections', 'subsections', 'subsubsections']) {
      if (Array.isArray(node[key])) { holders.push(node[key]); node[key].forEach(walk); }
    }
  };
  draft.forEach(walk);
  const list = holders[Math.floor(next() * holders.length)];
  const roll = insertOnly ? 0.5 : next();
  if (roll < 0.4 && list.length) list[Math.floor(next() * list.length)].remark = `note ${tag}`;
  else if (roll < 0.75) list.splice(Math.floor(next() * (list.length + 1)), 0, { type: 'exercice', title: `Nouveau ${tag}`, _tempId: tag });
  else if (list.length) list.splice(Math.floor(next() * list.length), 1);
});

test('propriétés : identité, symétrie des cas triviaux et résultat toujours bien formé (500 cas)', () => {
  const next = random(20261205);
  for (let run = 0; run < 500; run += 1) {
    const base = randomNotebook(next);
    same(notebookFromLines(notebookLines(base)), base, `aller-retour, cas ${run}`);
    const local = randomEdit(base, next, `L${run}`);
    const remote = randomEdit(base, next, `R${run}`);
    same(mergeNotebooks(base, local, base, 'remote').merged, local, `seul local a changé, cas ${run}`);
    same(mergeNotebooks(base, base, remote, 'local').merged, remote, `seul le cloud a changé, cas ${run}`);
    same(mergeNotebooks(base, local, local, 'remote').merged, local, `même changement des deux côtés, cas ${run}`);
    const { merged, conflicts } = mergeNotebooks(base, local, remote, 'local');
    same(notebookFromLines(notebookLines(merged)), merged, `résultat bien formé, cas ${run}`);
    // Sans conflit, chaque ajout fait d'un côté figure dans le résultat.
    if (conflicts === 0) {
      const text = JSON.stringify(merged);
      if (JSON.stringify(local).includes(`"L${run}"`) && !JSON.stringify(remote).includes(`note R${run}`)) {
        assert.ok(text.includes(`L${run}`), `ajout local gardé, cas ${run}`);
      }
      if (JSON.stringify(remote).includes(`"R${run}"`) && !JSON.stringify(local).includes(`note L${run}`)) {
        assert.ok(text.includes(`R${run}`), `ajout du cloud gardé, cas ${run}`);
      }
    }
  }
});

/** Chemin des ancêtres de chaque nœud : `_tempId` → « ch/s/ss ». */
const ancestry = (data: LessonsData): Map<string, string> => {
  const paths = new Map<string, string>();
  const walk = (node: any, path: string) => {
    paths.set(node._tempId, path);
    for (const key of ['items', 'sections', 'subsections', 'subsubsections']) {
      for (const child of node[key] ?? []) walk(child, `${path}/${node._tempId}`);
    }
  };
  data.forEach(node => walk(node, ''));
  return paths;
};

test('propriété : ajouts concurrents, chaque nœud garde exactement ses ancêtres (500 cas)', () => {
  const next = random(5122026);
  for (let run = 0; run < 500; run += 1) {
    const base = randomNotebook(next);
    let local = base;
    let remote = base;
    for (let step = 0; step < 3; step += 1) {
      local = randomEdit(local, next, `L${run}-${step}`, true);
      remote = randomEdit(remote, next, `R${run}-${step}`, true);
    }
    const { merged, conflicts } = mergeNotebooks(base, local, remote, run % 2 ? 'local' : 'remote');
    assert.equal(conflicts, 0, `ajouts seuls : aucun conflit, cas ${run}`);
    const result = ancestry(merged);
    for (const side of [local, remote]) {
      for (const [id, path] of ancestry(side)) assert.equal(result.get(id), path, `nœud ${id} à sa place, cas ${run}`);
    }
  }
});

test('réglages : chaque clé suit sa propre histoire, en profondeur', () => {
  const base = { theme: 'light', assessmentDates: { a: { cc1: '2026-10-01' } }, holidays: ['2026-11-01'] };
  const local = { theme: 'dark', assessmentDates: { a: { cc1: '2026-10-01', cc2: '2026-11-10' } }, holidays: ['2026-11-01'] };
  const remote = { theme: 'light', assessmentDates: { a: { cc1: '2026-10-01' }, b: { dm1: '2026-10-20' } }, holidays: ['2026-11-01', '2026-12-20'] };
  const { merged, conflicts } = mergeRecords(base, local, remote, 'remote');
  assert.equal(conflicts, 0);
  same(merged, {
    theme: 'dark',
    assessmentDates: { a: { cc1: '2026-10-01', cc2: '2026-11-10' }, b: { dm1: '2026-10-20' } },
    holidays: ['2026-11-01', '2026-12-20'],
  });
  const removed = mergeRecords({ x: 1, y: 2 }, { x: 1 }, { x: 1, y: 2, z: 3 }, 'remote');
  same(removed.merged, { x: 1, z: 3 }, 'une clé supprimée sur une machine reste supprimée');
  const clash = mergeRecords({ theme: 'light' }, { theme: 'dark' }, { theme: 'sepia' }, 'remote');
  assert.deepEqual([clash.merged.theme, clash.conflicts], ['sepia', 1]);
});
