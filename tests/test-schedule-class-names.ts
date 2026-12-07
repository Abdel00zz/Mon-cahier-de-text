import assert from 'node:assert/strict';
import test from 'node:test';
import { classIdentityFor } from '../src/domain/classes/classIdentity';
import { scheduleClassLabel } from '../src/domain/classes/classAbbreviation';

test('mixed legacy class names produce the same localized timetable label as canonical names', () => {
  for (const name of ['قسم الثانية بكالوريا Sciences Physiques 3', '2ème Bac علوم فيزيائية 3', 'قسم الثانية بكالوريا PC 3']) {
    for (const locale of ['fr', 'ar'] as const) {
      const label = scheduleClassLabel(classIdentityFor(name, locale), locale, true);
      const canonical = scheduleClassLabel(classIdentityFor('2ème Bac Sciences Physiques 3', locale), locale, true);
      assert.equal(label, canonical, `${locale}: ${name}`);
      assert.doesNotMatch(label, locale === 'ar' ? /Sciences|Bac|PC/ : /[\p{Script=Arabic}]/u);
    }
  }
});

test('custom names and official CPGE acronyms are preserved', () => {
  for (const locale of ['fr', 'ar'] as const) {
    assert.equal(scheduleClassLabel(classIdentityFor('Atelier Einstein', locale), locale), 'Atelier Einstein');
    assert.match(scheduleClassLabel(classIdentityFor('1re année MPSI 2', locale), locale), /MPSI/);
  }
});

test('la pastille d’une carte porte le palier reconnu, ou les initiales d’un nom libre', async () => {
  const { classChipCode } = await import('../src/domain/classes/classAbbreviation');
  const { classIdentityFor } = await import('../src/domain/classes/classIdentity');
  const chip = (name: string, locale: 'fr' | 'ar') => classChipCode(classIdentityFor(name, locale), locale);
  assert.equal(chip('2ème Bac Sciences Physiques 3', 'fr'), '2B');
  assert.equal(chip('2ème Bac Sciences Physiques 3', 'ar'), '2ب');
  assert.equal(chip('Tronc Commun Scientifique 1', 'fr'), 'TC');
  assert.equal(chip('3ème Année Collégiale 2', 'fr'), '3AC');
  assert.equal(chip('2Bacpc3', 'fr'), '2B');
  assert.equal(chip('Ma classe', 'fr'), 'MC');
});
