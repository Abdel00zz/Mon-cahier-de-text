import type { AppLocale } from '@/types';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { BookOpen, Search } from '@/components/ui/icons';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { GuideReference } from '../guide/content/model';
import { companionHelpCopy } from './companionHelpCopy';
import type { AssistantWorkspace } from './AssistantExplorer';

interface HeaderProps {
  id: string;
  locale: AppLocale;
  contextLabel: string;
  title: string;
  exploring: boolean;
  labels: { pager: string; previous: string; next: string; close: string };
  pager?: { index: number; total: number; onPrevious: () => void; onNext: () => void };
  onClose: () => void;
}

export function AssistantPopoverHeader({
  id,
  locale,
  contextLabel,
  title,
  exploring,
  labels,
  pager,
  onClose,
}: HeaderProps) {
  return (
    <div className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2.5">
      <div className="grid min-w-0 gap-0.5">
        <span className="text-[11px] font-medium text-muted-foreground" aria-hidden="true">
          {contextLabel}
        </span>
        <h2 id={`${id}-title`} className="text-sm font-semibold leading-snug text-foreground">
          {title}
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {pager && !exploring && (
          <div
            className="inline-flex items-center rounded-md border border-border bg-muted/40"
            role="group"
            aria-label={labels.pager}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-9 min-w-9"
              onClick={pager.onPrevious}
              aria-label={labels.previous}
            >
              <ChevronLeft className="assistant-forward h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="min-w-[2.25rem] text-center text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
              {new Intl.NumberFormat(locale).format(pager.index)}/{new Intl.NumberFormat(locale).format(pager.total)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-9 min-w-9"
              onClick={pager.onNext}
              aria-label={labels.next}
            >
              <ChevronRight className="assistant-forward h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label={labels.close}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

interface MoreSectionProps {
  locale: AppLocale;
  workspace?: AssistantWorkspace;
  exploreOpenLabel: string;
  helpReference?: GuideReference;
  onOpenGuide?: (reference: GuideReference, signal?: AbortSignal) => Promise<boolean>;
  helpBusy: boolean;
  helpError: boolean;
  contactLabel?: string;
  onContact?: () => void;
  onStartExplore: () => void;
  onOpenReference: (reference: GuideReference) => void;
  onClose: () => void;
}

export function AssistantPopoverMore({
  locale,
  workspace,
  exploreOpenLabel,
  helpReference,
  onOpenGuide,
  helpBusy,
  helpError,
  contactLabel,
  onContact,
  onStartExplore,
  onOpenReference,
  onClose,
}: MoreSectionProps) {
  const helpCopy = companionHelpCopy(locale);
  return (
    <Accordion type="single" collapsible>
      <AccordionItem value="more" className="border-t border-b-0 border-border">
        <AccordionTrigger className="text-xs text-muted-foreground hover:text-foreground">
          {helpCopy.more}
        </AccordionTrigger>
        <AccordionContent className="flex flex-wrap gap-1.5 pt-1">
          {workspace && (
            <Button type="button" variant="ghost" size="sm" onClick={onStartExplore}>
              <Search className="h-4 w-4" aria-hidden="true" />
              {exploreOpenLabel}
            </Button>
          )}
          {helpReference && onOpenGuide && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={helpBusy}
              aria-busy={helpBusy || undefined}
              onClick={() => onOpenReference(helpReference)}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {helpBusy ? helpCopy.opening : helpError ? helpCopy.retry : helpCopy.open}
            </Button>
          )}
          {onContact && contactLabel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onClose();
                onContact();
              }}
            >
              {contactLabel}
            </Button>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
