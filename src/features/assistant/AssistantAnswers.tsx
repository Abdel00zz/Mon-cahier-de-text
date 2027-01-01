import { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { BookOpen, CalendarDays, ChevronRight, Clock3, CircleHelp, FileText, ListChecks, Sparkles, UserRound } from 'lucide-react';
import type { AppLocale } from '../../types';
import type { GuideChapter, GuideReference } from '../../constants/guide/model';
import type { GuidanceAction } from '../../domain/assistant/classGuidance';
import type { PedagogicalTask } from '../../domain/assistant/pedagogicalTasks';
import { correctQuery } from '../../domain/assistant/queryCorrection';
import { answerQuestion, knownWords } from './companionAnswers';
import { progressLine, type AnswerSources } from './companionProgress';
import { findCompanionResources, indexCompanionResources } from './companionSearch';

const COPY = {
  fr: { ask: 'Une classe, un élève, un jour…', none: 'Rien trouvé. Essayez « demain », un titre du cahier, une classe ou un élève.',
    near: 'Rien d’exact. Voici le plus proche :', student: 'Élève',
    loading: 'Chargement du guide…', nothing: 'Rien à corriger', nothingHint: 'Les cahiers, les dates et l’emploi du temps ne montrent aucun problème.',
    results: 'Réponses', answer: 'Réponse', content: 'Contenu', guide: 'Guide', class: 'Cahier', finding: 'À vérifier' },
  ar: { ask: 'قسم، تلميذ، يوم…', none: 'لا توجد نتيجة. جرّب «غداً» أو عنواناً من الدفتر أو اسم قسم أو تلميذ.',
    near: 'لا توجد نتيجة مطابقة. هذا هو الأقرب:', student: 'تلميذ',
    loading: 'جارٍ تحميل الدليل…', nothing: 'لا شيء للتصحيح', nothingHint: 'لا تُظهر الدفاتر والتواريخ واستعمال الزمن أي مشكل.',
    results: 'الأجوبة', answer: 'جواب', content: 'محتوى', guide: 'الدليل', class: 'دفتر', finding: 'للمراجعة' },
  en: { ask: 'A class, a student, a day…', none: 'Nothing found. Try “tomorrow”, a notebook title, a class or a student.',
    near: 'No exact match. Here is the closest:', student: 'Student',
    loading: 'Loading the guide…', nothing: 'Nothing to fix', nothingHint: 'Notebooks, dates and timetable show no problem.',
    results: 'Answers', answer: 'Answer', content: 'Content', guide: 'Guide (FR)', class: 'Notebook', finding: 'To review' },
} as const;
export const askLabels = (locale: AppLocale) => COPY[locale];

export interface AssistantWorkspace extends AnswerSources {
  tasks: readonly PedagogicalTask[];
  navigate: (action: GuidanceAction, note?: string) => void;
}
type Kind = 'answer' | 'student' | 'content' | 'guide' | 'class' | 'finding';
interface Row { id: string; kind: Kind; title: string; hint: string; open?: () => void }

const ICONS = { answer: Sparkles, student: UserRound, content: FileText, guide: CircleHelp, class: BookOpen, finding: ListChecks };
/** Un jour et une séance se reconnaissent avant d'être lus. */
const iconFor = (id: string, kind: Kind) => /^answer:(?:day|week|break|done)/.test(id) ? CalendarDays : /^answer:(?:session|before)/.test(id) ? Clock3 : ICONS[kind];
const EMPTY_CHAPTERS: readonly GuideChapter[] = [];

/** Une question, une seule liste : réponses, cahiers, points à vérifier, élèves et contenus, puis le guide. */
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

  const { rows, near } = useMemo(() => {
    const reply = (asked: string): Row[] => {
      const { checks, rows: answers } = answerQuestion(asked, workspace, locale);
      const resources = checks ? entries.filter(entry => entry.destination.kind === 'finding') : findCompanionResources(entries, asked);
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
        ...replies.filter(row => row.kind !== 'answer'),
        ...found.filter(row => row.kind === 'guide').slice(0, 2)];
    };
    const exact = reply(question);
    // Le guide arrive un instant après : on ne corrige qu'une fois certain qu'il n'a rien non plus.
    if (exact.length || !settled) return { rows: exact, near: false };
    const corrected = correctQuery(question, [...knownWords(workspace, locale), entries.flatMap(entry => entry.terms)]);
    const closest = corrected ? reply(corrected) : [];
    return { rows: closest, near: closest.length > 0 };
  }, [question, workspace, locale, entries, settled, onGuide, onNavigate, copy]);

  return <div className="assistant-answers">
    {near && <p role="status" className="assistant-panel__detail assistant-answers__near">{copy.near}</p>}
    <ul id={id} className="assistant-list">
      {rows.map(({ id: key, kind, title, hint, open }) => {
        const Icon = iconFor(key, kind);
        const body = <><Icon size={17} aria-hidden="true" /><span><bdi>{title}</bdi>{hint && <small>{kind === 'answer' ? hint : `${copy[kind]} · ${hint}`}</small>}</span></>;
        return <li key={key}>{open
          ? <button type="button" disabled={guideBusy && kind === 'guide'} onClick={open}>{body}<ChevronRight size={14} className="assistant-forward" aria-hidden="true" /></button>
          : <div className="assistant-list__fact">{body}</div>}</li>;
      })}
    </ul>
    {!rows.length && <p role="status" className="assistant-panel__detail">{settled ? copy.none : copy.loading}</p>}
  </div>;
}
