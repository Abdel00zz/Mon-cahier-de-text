import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createAutosave, type AutosaveStatus } from '../../src/hooks/useAutosave';
import { FORM_DRAFT_MAX_AGE_MS, FORM_DRAFT_PREFIX, formDraftKey, pruneFormDrafts, readFormDraft, removeFormDraft, writeFormDraft } from '../../src/infrastructure/storage/formDrafts';
import { isWorkspaceKey, switchAccountWorkspace } from '../../src/infrastructure/storage/accountWorkspace';
import { askBeforeLosingInput, guardUnsavedInput } from '../../src/platform/unsavedInput';

/* « Ne plus jamais perdre une saisie » : enregistrement continu, garde des fenêtres, brouillons. */

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
class MemoryStorage {
  entries = new Map<string, string>();
  full = false;
  get length() { return this.entries.size; }
  key(index: number) { return [...this.entries.keys()][index] ?? null; }
  getItem(key: string) { return this.entries.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (this.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.entries.set(key, value);
  }
  removeItem(key: string) { this.entries.delete(key); }
}

test('enregistrement continu : une rafale de choix ne fait qu’une écriture, la dernière', async () => {
  const written: number[] = [];
  const autosave = createAutosave<number>(value => { written.push(value); }, { delay: 20 });
  autosave.schedule(1); autosave.schedule(2); autosave.schedule(3);
  assert.deepEqual(written, []);
  await pause(60);
  assert.deepEqual(written, [3]);
});

test('enregistrement continu : fermer écrit aussitôt, et rien n’est écrit sans changement', () => {
  const written: number[] = [];
  const autosave = createAutosave<number>(value => { written.push(value); }, { delay: 10_000 });
  assert.equal(autosave.flush(), true);
  assert.deepEqual(written, [], 'ouvrir puis fermer n’écrit rien');
  autosave.schedule(7);
  assert.equal(autosave.flush(), true);
  assert.equal(autosave.flush(), true);
  assert.deepEqual(written, [7], 'une seule écriture');
});

test('enregistrement continu : un échec garde la valeur et le dit, le prochain essai réussit', () => {
  let ready = false;
  const written: number[] = [];
  const statuses: AutosaveStatus[] = [];
  const autosave = createAutosave<number>(value => { if (!ready) return false; written.push(value); }, { delay: 10_000, onStatus: status => statuses.push(status) });
  autosave.schedule(4);
  assert.equal(autosave.flush(), false);
  ready = true;
  assert.equal(autosave.flush(), true);
  assert.deepEqual(written, [4]);
  assert.deepEqual(statuses, ['pending', 'error', 'saved']);
});

test('brouillon : relu tel quel, retiré à la demande, expiré après quatorze jours', () => {
  const storage = new MemoryStorage();
  const key = formDraftKey('session', 'c1:remark:0', { remark: 'avant' });
  writeFormDraft(key, { remark: 'en cours' }, storage, 1_000);
  assert.deepEqual(readFormDraft(key, storage, 2_000), { remark: 'en cours' });
  assert.equal(readFormDraft(key, storage, 1_000 + FORM_DRAFT_MAX_AGE_MS), null);
  storage.setItem(`${FORM_DRAFT_PREFIX}illisible`, '{');
  storage.setItem('classData_v1_c1', '[]');
  pruneFormDrafts(storage, 1_000 + FORM_DRAFT_MAX_AGE_MS);
  assert.deepEqual([...storage.entries.keys()], ['classData_v1_c1'], 'seuls les brouillons périmés partent');
  writeFormDraft(key, 'x', storage);
  removeFormDraft(key, storage);
  assert.equal(readFormDraft(key, storage), null);
});

test('brouillon : une ligne modifiée entre-temps ne reçoit pas un vieux texte', () => {
  const key = (remark: string) => formDraftKey('session', 'c1:remark:0', { remark });
  assert.notEqual(key('avant'), key('réécrite ailleurs'));
  assert.equal(key('avant'), key('avant'));
});

test('brouillon : une mémoire pleine ne bloque jamais la saisie', () => {
  const storage = new MemoryStorage();
  storage.full = true;
  assert.doesNotThrow(() => writeFormDraft('formDraft_v1_x', 'texte', storage));
});

test('brouillon : il ne passe jamais d’un compte à l’autre', () => {
  const key = formDraftKey('content', 'c1:new');
  assert.ok(isWorkspaceKey(key));
  const storage = new MemoryStorage();
  switchAccountWorkspace('0600000001', { storage });
  writeFormDraft(key, 'texte du premier compte', storage);
  switchAccountWorkspace('0600000002', { storage });
  assert.equal(readFormDraft(key, storage), null, 'absent chez le second');
  switchAccountWorkspace('0600000001', { storage });
  assert.equal(readFormDraft(key, storage), 'texte du premier compte', 'retrouvé chez le premier');
});

test('« retour » : seule la fenêtre du dessus pose sa question', () => {
  const asked: string[] = [];
  assert.equal(askBeforeLosingInput(), false, 'aucune saisie : la navigation continue');
  const releaseA = guardUnsavedInput(() => asked.push('A'));
  const releaseB = guardUnsavedInput(() => asked.push('B'));
  assert.equal(askBeforeLosingInput(), true);
  releaseB();
  assert.equal(askBeforeLosingInput(), true);
  releaseA();
  assert.equal(askBeforeLosingInput(), false);
  assert.deepEqual(asked, ['B', 'A']);
});

/*
 * GARDE-FOU PERMANENT. Toute fenêtre qui contient un champ — le sien ou celui d'un composant
 * qu'elle affiche — doit déclarer `unsaved`, ou figurer ici avec la raison pour laquelle rien
 * ne peut s'y perdre. Une nouvelle fenêtre ne peut donc pas réintroduire la perte de saisie.
 */
const NOTHING_TO_LOSE: Record<string, string> = {
  'src/admin/components/TeacherDetail.tsx': 'le message commencé reste dans la page, et « retour » rouvre sa fenêtre',
  'src/features/evaluations/ClassEvaluationsSheet.tsx': 'les listes d’élèves s’enregistrent en continu dans StudentReviewDialog',
  'src/features/guide/GuideModal.tsx': 'un champ de recherche',
  'src/features/settings/ImportPlatformModal.tsx': 'un fichier choisi se rechoisit d’un geste',
  'src/features/editor/modals/PrintModal.tsx': 'des options d’impression, sans texte saisi',
};
const FIELD = /<(Input|Textarea|input|textarea|select|SelectTrigger|Switch|Checkbox|ContextualDescriptionEditor)\b/;
const WINDOW = /<(Modal|ModalBottomSheet)\b/;
const read = (file: string) => readFileSync(file, 'utf8');
const screens = readdirSync('src', { recursive: true }).map(String).map(file => join('src', file).replaceAll('\\', '/'))
  .filter(file => file.endsWith('.tsx') && !file.startsWith('src/components/ui/'));
const windows = screens.filter(file => WINDOW.test(read(file)));

const resolveImport = (from: string, target: string): string | null => {
  const base = target.startsWith('@/') ? join('src', target.slice(2)) : target.startsWith('.') ? join(dirname(from), target) : null;
  const file = base && `${base}.tsx`.replaceAll('\\', '/');
  return file && existsSync(file) ? file : null;
};
/** Écrans affichés par la fenêtre, sans entrer dans une autre fenêtre : celle-ci répond d'elle-même. */
const contentsOf = (file: string): string[] => {
  const seen = new Set([file]);
  for (const current of seen) {
    for (const [, target] of read(current).matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
      const next = resolveImport(current, target);
      if (next && !next.startsWith('src/components/ui/') && !windows.includes(next)) seen.add(next);
    }
  }
  return [...seen];
};

test('garde-fou : aucune fenêtre avec un champ ne peut perdre une saisie en silence', () => {
  assert.ok(windows.length > 15, 'les fenêtres sont bien trouvées');
  const exposed = windows.filter(file => !/\bunsaved=/.test(read(file)) && !NOTHING_TO_LOSE[file] && contentsOf(file).some(part => FIELD.test(read(part))));
  assert.deepEqual(exposed, [], 'déclarez `unsaved` sur ces fenêtres, ou écrivez dans NOTHING_TO_LOSE pourquoi rien ne peut s’y perdre');
});

test('garde-fou : les raisons écrites restent vraies', () => {
  for (const file of Object.keys(NOTHING_TO_LOSE)) {
    assert.ok(windows.includes(file), `${file} n’est plus une fenêtre : retirez sa raison`);
    assert.doesNotMatch(read(file), /\bunsaved=/, `${file} a maintenant sa garde : retirez sa raison`);
  }
  assert.match(read('src/features/evaluations/hooks/useStudentReview.ts'), /useAutosave[<(]/, 'les listes d’élèves s’enregistrent en continu');
  assert.match(read('src/admin/components/TeacherDetail.tsx'), /guardUnsavedInput\(/);
});

test('garde-fou : une croix faite à la main passe par la garde commune', () => {
  for (const file of windows) {
    const source = read(file);
    if (/\bunsaved=/.test(source) && /\bhideClose(=\{true\})?\s/.test(source)) assert.match(source, /useModalDismiss\(\)/, `${file} masque la croix commune`);
    assert.doesNotMatch(source, /<X\b[^>]*onClick=\{onClose\}/, file);
  }
});

test('synchronisation : relire le cahier ne se relance pas lui-même', () => {
  // La lecture met à jour les évaluations, ce qui annonce une modification : sans verrou, l'éditeur
  // se relisait en boucle, échouait, et la fenêtre ouverte perdait sa ligne.
  const editor = read('src/features/editor/Editor.tsx');
  const load = editor.slice(editor.indexOf('const loadData = '), editor.indexOf('const persistCurrentData = '));
  assert.ok(load.indexOf('isSelfPersistingRef.current = true') > 0 && load.indexOf('isSelfPersistingRef.current = true') < load.indexOf('updateConfig(patch)'));
  assert.match(load, /finally \{\s+isSelfPersistingRef\.current = nested;/);
  assert.match(editor, /const reloadStoredNotebook = useCallback\(\(\) => \{\s+if \(isSelfPersistingRef\.current/);
});
