import assert from 'node:assert/strict';
import test from 'node:test';
import { shareApp } from '../../src/platform/shareApp';
import { shareInvitation } from '../../src/constants/share';

const origin = 'https://cahier.example';

test('le partage natif reçoit le titre, le texte et le lien de l’app', async () => {
  const shared: ShareData[] = [];
  const opened: string[] = [];
  const outcome = await shareApp('fr', { origin, share: async data => { shared.push(data); }, open: url => opened.push(url) });
  assert.equal(outcome, 'shared');
  assert.deepEqual(shared, [shareInvitation('fr', origin)]);
  assert.equal(shared[0].url, `${origin}/`);
  assert.deepEqual(opened, []);
});

test('annuler la feuille de partage n’ouvre rien et n’est pas une erreur', async () => {
  const opened: string[] = [];
  const outcome = await shareApp('ar', { origin, share: async () => { throw new DOMException('cancel', 'AbortError'); }, open: url => opened.push(url) });
  assert.equal(outcome, 'cancelled');
  assert.deepEqual(opened, []);
});

test('sans partage natif, WhatsApp s’ouvre sans destinataire avec le texte et le lien', async () => {
  for (const share of [undefined, async () => { throw new DOMException('denied', 'NotAllowedError'); }]) {
    const opened: string[] = [];
    const outcome = await shareApp('ar', { origin, share, open: url => opened.push(url) });
    assert.equal(outcome, 'fallback');
    assert.equal(opened.length, 1);
    const url = new URL(opened[0]);
    assert.equal(url.origin + url.pathname, 'https://wa.me/', 'aucun numéro : l’enseignant choisit son collègue');
    assert.ok(url.searchParams.get('text')!.includes(`${origin}/`));
  }
});

test('l’invitation reste humaine : ni prix, ni « gratuit », ni suivi dans le lien', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    const invitation = shareInvitation(locale, `${origin}//`);
    assert.equal(invitation.url, `${origin}/`);
    assert.doesNotMatch(invitation.text, /\d+\s*(?:DH|MAD|€)|درهم|gratuit|free|مجان/iu);
    assert.doesNotMatch(invitation.url, /[?#]/u);
  }
});
