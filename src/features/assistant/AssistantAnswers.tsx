import { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { BookOpen, ChevronRight, CircleHelp, FileText, ListChecks, Sparkles } from 'lucide-react';
import type { AppLocale } from '../../types';
import type { GuideChapter, GuideReference } from '../../constants/guide/model';
import type { GuidanceAction } from '../../domain/assistant/classGuidance';
import type { PedagogicalTask } from '../../domain/assistant/pedagogicalTasks';
import { answerQuestion, progressLine, type AnswerSources } from './companionAnswers';
import { findCompanionResources, indexCompanionResources } from './companionSearch';

const COPY = {
  fr: { ask: 'Une classe, un devoir, un théorème…', none: 'Rien trouvé. Essayez un titre du cahier, le nom d’une classe ou « devoirs ».',
    loading: 'Chargement du guide…', nothing: 'Rien à corriger', nothingHint: 'Les cahiers, les dates et l’emploi du temps ne montrent aucun problème.',
    results: 'Réponses', answer: 'Réponse', content: 'Contenu', guide: 'Guide', class: 'Cahier', finding: 'À vérifier' },
  ar: { ask: 'قسم، فرض، مبرهنة…', none: 'لا توجد نتيجة. جرّب عنواناً من الدفتر أو اسم قسم أو «فروض».',
    loading: 'جارٍ تحميل الدليل…', nothing: 'لا شيء للتصحيح', nothingHint: 'لا تُظهر الدفاتر والتواريخ واستعمال الزمن أي مشكل.',
    results: 'الأجوبة', answer: 'جواب', content: 'محتوى', guide: 'الدليل', class: 'دفتر', finding: 'للمراجعة' },
  en: { ask: 'A class, a test, a theorem…', none: 'Nothing found. Try a title from the notebook, a class name or “tests”.',
    loading: 'Loading the guide…', nothing: 'Nothing to fix', nothingHint: 'Notebooks, dates and timetable show no problem.',
    results: 'Answers', answer: 'Answer', content: 'Content', guide: 'Guide (FR)', class: 'Notebook', finding: 'To review' },
} as const;
export const askLabels = (locale: AppLocale) => COPY[locale];

export interface AssistantWorkspace extends AnswerSources {
  tasks: readonly PedagogicalTask[];
  navigate: (action: GuidanceAction, note?: string) => void;
}
type Kind = 'answer' | 'content' | 'guide' | 'class' | 'finding';
interface Row { id: string; kind: Kind; title: string; hint: string; open?: () => void }

const ICONS = { answer: Sparkles, content: FileText, guide: CircleHelp, class: BookOpen, finding: ListChecks };
const EMPTY_CHAPTERS: readonly GuideChapter[] = [];

/** Une question, une seule liste : réponses, cahiers, points à vérifier, contenus, puis le guide. */
export function AssistantAnswers({ query, workspace, locale, onNavigate, onGuide, guideBusy }: {
  query: string; workspace: AssistantWorkspace; locale: AppLocale;
  onNavigate: (action: GuidanceAction, note?: string) => void; onGuide: (reference: GuideReference) => void; guideBusy: boolean;
}) {
  const copy = COPY[locale];
  const id = useId();
  const question = useDeferredValue(query);
  const [catalog, setCatalog] = useState<typeof import('../../constants/guides')>();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let current = true;
    // Le guide complète les réponses : son absence ne les retire jamais.
    void import('../../constants/guides').then(data => { if (current) setCatalog(data); }, () => undefined)
      .finally(() => { if (current) setSettled(true); });
    return () => { current = false; };
  }, []);
  const chapters = (locale === 'ar' ? catalog?.GUIDE_AR : catalog?.GUIDE_FR) ?? EMPTY_CHAPTERS;
  const entries = useMemo(() => indexCompanionResources(workspace.classes, workspace.tasks, chapters, locale),
    [workspace.classes, workspace.tasks, chapters, locale]);

  const rows = useMemo((): Row[] => {
    const { checks, rows: answers } = answerQuestion(question, workspace, locale);
    const resources = checks ? entries.filter(entry => entry.destination.kind === 'finding') : findCompanionResources(entries, question);
    const found = resources.map(({ id: key, title, hint, destination }): Row => {
      if (destination.kind === 'guide') return { id: key, kind: 'guide', title, hint, open: () => onGuide(destination.reference) };
      const { action } = destination;
      const target = destination.kind === 'class' && action.type === 'open-class' ? workspace.classes.find(item => item.id === action.classId) : undefined;
      return { id: key, kind: destination.kind, title, hint: target ? progressLine(target, workspace, locale).hint : hint,
        open: () => onNavigate(action, destination.kind === 'finding' ? hint : undefined) };
    });
    const replies = answers.map(({ action, ...row }): Row => ({ ...row, ...(action ? { open: () => onNavigate(action) } : {}) }));
    const direct = replies.filter(row => row.kind === 'answer');
    if (checks && !found.length) direct.push({ id: 'nothing', kind: 'answer', title: copy.nothing, hint: copy.nothingHint });
    return [...direct,
      ...found.filter(row => row.kind !== 'guide' && !(direct.length && row.kind === 'class')),
      ...replies.filter(row => row.kind === 'content'),
      ...found.filter(row => row.kind === 'guide').slice(0, 2)];
  }, [question, workspace, locale, entries, onGuide, onNavigate, copy]);

  return <div className="assistant-answers">
    <ul id={id} className="assistant-list">
      {rows.map(({ id: key, kind, title, hint, open }) => {
        const Icon = ICONS[kind];
        const body = <><Icon size={17} aria-hidden="true" /><span><bdi>{title}</bdi><small>{kind === 'answer' ? hint : `${copy[kind]} · ${hint}`}</small></span></>;
        return <li key={key}>{open
          ? <button type="button" disabled={guideBusy && kind === 'guide'} onClick={open}>{body}<ChevronRight size={14} className="assistant-forward" aria-hidden="true" /></button>
          : <div className="assistant-list__fact">{body}</div>}</li>;
      })}
    </ul>
    {!rows.length && <p role="status" className="assistant-panel__detail">{settled ? copy.none : copy.loading}</p>}
  </div>;
}
