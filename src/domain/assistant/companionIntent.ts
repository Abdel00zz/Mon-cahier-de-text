import { queryWords } from './queryWords';

/** Ce qu'une question demande, quand elle porte sur le travail de l'enseignant et non sur un mot du cahier. */
type CompanionIntent = 'assessments' | 'breaks' | 'progress' | 'check' | 'today';

const words = (value: string) => new Set(queryWords(value));
// L'ordre tranche : « prochain devoir » parle du devoir, pas de la prochaine séance.
const VOCABULARY: readonly [CompanionIntent, ReadonlySet<string>][] = [
  ['assessments', words('devoir devoirs controle controles evaluation evaluations examen examens epreuve epreuves فرض فروض الفروض تقويم تقويمات امتحان امتحانات assessment assessments exam exams test tests')],
  ['breaks', words('vacances vacance ferie feries conge conges عطلة عطل العطل holiday holidays vacation vacations break breaks')],
  ['progress', words('suis avancement avancer progression reste restant programme rythme fin finir retard وصلت تقدم تقدمي برنامج انجزت متبقي تاخر progress far pace behind finish')],
  ['check', words('erreur erreurs probleme problemes corriger verifier faute fautes alerte alertes خطا اخطاء مشكل مشاكل مشكلة مراجعة تصحيح error errors problem problems issue issues fix check wrong')],
  ['today', words("aujourd'hui demain maintenant seance seances prochain prochains prochaine prochaines venir horaire اليوم غدا الان حصة حصص حصتي قادمة today tomorrow now next lesson lessons session sessions")],
];
export const QUERY_FILLER = words('comment puis je j est ce que qu pour les des de d la le l mon ma mes un une du au aux en et ou quel quelle quels quelles quand combien ai suis how do i am my the to for of a an in is are when what where كيف هل من في عن ما هو هي متى اين الى مع');

interface CompanionQuestion { intent?: CompanionIntent; /** Mots qui restent : une classe, un numéro, un sujet. */ rest: string[] }

export function readQuestion(query: string): CompanionQuestion {
  const asked = [...new Set(queryWords(query))];
  const match = VOCABULARY.find(([, vocabulary]) => asked.some(word => vocabulary.has(word)));
  if (!match) return { rest: asked.filter(word => !QUERY_FILLER.has(word)) };
  const spoken = new Set(VOCABULARY.flatMap(([, vocabulary]) => [...vocabulary]));
  return { intent: match[0], rest: asked.filter(word => !QUERY_FILLER.has(word) && !spoken.has(word)) };
}
