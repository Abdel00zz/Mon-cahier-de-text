import { useEffect, useId, useMemo, useState } from 'react';
import type { AppLocale, ClassInfo } from '../../types';
import type { GuideChapter, GuideReference } from '../guide/content/model';
import type { GuidanceAction } from '../../domain/assistant/classGuidance';
import type { PedagogicalTask } from '../../domain/assistant/pedagogicalTasks';
import { BookOpen, ChevronRight, CircleHelp, ListChecks, Search } from '../../components/ui/icons';
import { findCompanionResources, indexCompanionResources } from './companionSearch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const text = {
  fr: { open: 'Explorer', back: 'Retour au conseil', search: 'Classe, horaire, évaluation…', none: 'Aucun résultat. Essayez le nom de la classe ou un mot du guide.', loading: 'Chargement du guide…', retry: 'Recharger le guide', error: 'Le guide est indisponible.', guide: 'Guide', class: 'Cahier', finding: 'À vérifier' },
  ar: { open: 'استكشاف', back: 'العودة إلى الاقتراح', search: 'قسم، توقيت، تقويم…', none: 'لا توجد نتيجة. جرّب اسم القسم أو كلمة من الدليل.', loading: 'جارٍ تحميل الدليل…', retry: 'إعادة تحميل الدليل', error: 'تعذّر تحميل الدليل.', guide: 'الدليل', class: 'دفتر القسم', finding: 'للمراجعة' },
  en: { open: 'Explore', back: 'Back to suggestion', search: 'Class, schedule, assessment…', none: 'No match. Try the class name or a guide topic.', loading: 'Loading guide…', retry: 'Reload guide', error: 'Guide unavailable.', guide: 'Guide (FR)', class: 'Notebook', finding: 'To review' },
} as const;
export const explorerLabels = (locale: AppLocale) => text[locale];
export interface AssistantWorkspace {
  classes: readonly ClassInfo[];
  tasks: readonly PedagogicalTask[];
  navigate: (action: GuidanceAction) => void;
}
const EMPTY_CHAPTERS: readonly GuideChapter[] = [];

export function AssistantExplorer({ workspace, locale, onNavigate, onGuide, guideBusy }: {
  workspace: AssistantWorkspace;
  locale: AppLocale;
  onNavigate: (action: GuidanceAction) => void;
  onGuide: (reference: GuideReference) => void;
  guideBusy: boolean;
}) {
  const copy = text[locale];
  const id = useId();
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<typeof import('../guide/content/guides')>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setFailed(false);
    void import('../guide/content/guides').then(
      data => { if (current) setCatalog(data); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [attempt]);

  const chapters = (locale === 'ar' ? catalog?.GUIDE_AR : catalog?.GUIDE_FR) ?? EMPTY_CHAPTERS;
  const entries = useMemo(
    () => indexCompanionResources(workspace.classes, workspace.tasks, chapters, locale),
    [workspace.classes, workspace.tasks, chapters, locale],
  );
  const results = useMemo(() => findCompanionResources(entries, query), [entries, query]);

  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute start-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <Input
          autoFocus
          type="search"
          dir="auto"
          aria-label={copy.search}
          aria-controls={id}
          placeholder={copy.search}
          value={query}
          maxLength={120}
          onChange={event => setQuery(event.target.value)}
          className="ps-9"
        />
      </div>
      <ul id={id} className="m-0 list-none space-y-1 p-0">
        {results.map(({ id: key, title, hint, destination }) => {
          const Icon = destination.kind === 'guide' ? CircleHelp : destination.kind === 'finding' ? ListChecks : BookOpen;
          return (
            <li key={key}>
              <Button
                type="button"
                variant="ghost"
                disabled={guideBusy && destination.kind === 'guide'}
                onClick={() => (destination.kind === 'guide' ? onGuide(destination.reference) : onNavigate(destination.action))}
                className="h-auto w-full justify-start gap-2.5 px-2.5 py-2 text-start font-normal"
              >
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="grid min-w-0 flex-1 gap-0.5 text-start">
                  <small className="text-[11px] font-medium text-muted-foreground">{copy[destination.kind]}</small>
                  <bdi className="truncate text-sm font-medium text-foreground">{title}</bdi>
                  {destination.kind !== 'class' && (
                    <span className="line-clamp-2 text-xs text-muted-foreground">{hint}</span>
                  )}
                </span>
                <ChevronRight className="assistant-forward h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
      {!catalog && !failed && <p role="status" className="text-xs text-muted-foreground">{copy.loading}</p>}
      {failed && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{copy.error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(n => n + 1)}>
            {copy.retry}
          </Button>
        </div>
      )}
      {!results.length && (catalog || failed) && <p role="status" className="text-xs text-muted-foreground">{copy.none}</p>}
    </div>
  );
}
