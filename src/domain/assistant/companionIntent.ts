import { queryWords } from './queryWords';
import { readWhen, WHEN_WORDS, type AskedWhen } from './companionWhen';

/** Ce qu'une question demande, quand elle porte sur le travail de l'enseignant et non sur un mot du cahier. */
type CompanionIntent = 'assessments' | 'breaks' | 'progress' | 'check' | 'today';

const words = (value: string) => new Set(queryWords(value));
// L'ordre tranche : « prochain devoir » parle du devoir, pas de la prochaine séance.
const VOCABULARY: readonly [CompanionIntent, ReadonlySet<string>][] = [
  ['assessments', words('devoir devoirs controle controles evaluation evaluations examen examens epreuve epreuves فرض فروض الفروض تقويم تقويمات امتحان امتحانات assessment assessments exam exams test tests')],
  ['breaks', words('vacances vacance ferie feries conge conges عطلة عطل العطل holiday holidays vacation vacations break breaks')],
  ['progress', words('suis avancement avancer progression reste restant programme rythme fin finir retard وصلت تقدم تقدمي برنامج انجزت متبقي تاخر progress far pace behind finish')],
  ['check', words('erreur erreurs probleme problemes corriger verifier faute fautes alerte alertes خطا اخطاء مشكل مشاكل مشكلة مراجعة تصحيح error errors problem problems issue issues fix check wrong')],
  ['today', words("aujourd'hui maintenant seance seances prochain prochains prochaine prochaines venir horaire horaires اليوم الان حصة حصص حصتي قادمة today now next lesson lessons session sessions")],
];
const SESSIONS = words('seance seances حصة حصص lesson lessons session sessions');
export const QUERY_FILLER = words('comment puis je j est ce que qu pour les des de d la le l mon ma mes un une du au aux en et ou a ai ont il y t quel quelle quels quelles quand combien suis avec avant dois faire fais how do i am my the to for of an in on is are when what where many before have with كيف هل من في عن ما هو هي متى اين الى مع كم قبل لدي عندي ماذا');
/** Mots que le robot comprend : une faute de frappe est d'abord rapprochée d'eux. */
export const SPOKEN_WORDS: readonly string[] = [...new Set([...VOCABULARY.flatMap(([, vocabulary]) => [...vocabulary]), ...WHEN_WORDS])];

export interface CompanionQuestion {
  intent?: CompanionIntent;
  /** Mots qui restent : une classe, un numéro, un sujet. */
  rest: string[];
  when?: AskedWhen;
  /** La question compte des séances : « combien de séances avant les vacances ». */
  counting: boolean;
}

export function readQuestion(query: string, today: string): CompanionQuestion {
  const asked = [...new Set(queryWords(query))];
  const when = readWhen(query, today);
  const counting = asked.some(word => SESSIONS.has(word));
  const intent = VOCABULARY.find(([, vocabulary]) => asked.some(word => vocabulary.has(word)))?.[0] ?? (when ? 'today' as const : undefined);
  if (!intent) return { rest: asked.filter(word => !QUERY_FILLER.has(word)), counting };
  const spoken = new Set(VOCABULARY.flatMap(([, vocabulary]) => [...vocabulary]));
  return { intent, rest: asked.filter(word => !QUERY_FILLER.has(word) && !spoken.has(word) && !when?.words.has(word)), counting, ...(when ? { when } : {}) };
}
