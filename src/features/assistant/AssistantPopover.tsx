import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppLocale } from '@/types';
import { BloubAvatar, type BloubExpression } from '@/components/ui/BloubAvatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { companionLabels, type CompanionMessage } from './companionCopy';
import { attachAssistantPushOffset } from './assistantPlacement';
import { useCompanionWelcome } from './welcomeSession';
import type { GuideReference } from '../guide/content/model';
import { companionHelpCopy } from './companionHelpCopy';
import { CompanionText } from './CompanionText';
import { AssistantTips } from './AssistantTips';
import { Search } from '@/components/ui/icons';
import { Clock3 } from 'lucide-react';
import { AssistantExplorer, explorerLabels, type AssistantWorkspace } from './AssistantExplorer';
import { AssistantPopoverHeader, AssistantPopoverMore } from './AssistantPopoverSections';
import './companion.css';

interface AssistantPopoverProps {
  locale: AppLocale;
  workspace?: AssistantWorkspace;
  message: CompanionMessage;
  attentionKey?: string;
  mood?: BloubExpression;
  robotAction?: 'success' | 'inspect' | 'warning' | 'failure' | 'waiting';
  problemCount?: number;
  antennaFlash?: boolean;
  headRoundness?: number;
  autoSleepMs?: number;
  onAction?: () => void;
  actionBusy?: boolean;
  keepOpenOnAction?: boolean;
  contactLabel?: string;
  onContact?: () => void;
  primaryAction?: ReactNode;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  dismissLabel?: string;
  onDismiss?: () => void;
  keepOpenOnDismiss?: boolean;
  helpReference?: GuideReference;
  onOpenGuide?: (reference: GuideReference, signal?: AbortSignal) => Promise<boolean>;
  tips?: { day: string; initiallyOpen: boolean };
  onOpen?: () => void;
  pager?: { index: number; total: number; onPrevious: () => void; onNext: () => void };
}

export function AssistantPopover({
  locale,
  workspace,
  message,
  attentionKey,
  mood = 'attentive',
  robotAction,
  problemCount = 0,
  antennaFlash,
  headRoundness,
  autoSleepMs,
  onAction,
  actionBusy = false,
  keepOpenOnAction = false,
  contactLabel,
  onContact,
  primaryAction,
  secondaryActionLabel,
  onSecondaryAction,
  dismissLabel,
  onDismiss,
  keepOpenOnDismiss = false,
  helpReference,
  onOpenGuide,
  tips,
  onOpen,
  pager,
}: AssistantPopoverProps) {
  const [open, setOpen] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  const { welcoming, dismissWelcome } = useCompanionWelcome();
  const [seen, setSeen] = useState<string | undefined>();
  const [hovered, setHovered] = useState(false);
  const [helpBusy, setHelpBusy] = useState(false);
  const [helpError, setHelpError] = useState(false);
  const [exploring, setExploring] = useState(false);
  const helpRequest = useRef<AbortController | null>(null);
  const id = useId();
  const labels = companionLabels(locale);
  const assistantLabel = locale === 'ar' ? 'المساعد' : 'Assistant';
  const explore = explorerLabels(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!open) setExploring(false);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !rootRef.current || !panelEl) return;
    return attachAssistantPushOffset(rootRef.current, panelEl);
  }, [open, panelEl, exploring, message.id]);

  const highlights = [
    ...(message.detailHighlights ?? []),
    ...(message.detailEmphasis ? [message.detailEmphasis] : []),
  ];

  useEffect(() => {
    setHelpBusy(false);
    setHelpError(false);
    return () => {
      helpRequest.current?.abort();
      helpRequest.current = null;
    };
  }, [open, message.id, helpReference?.chapterId, helpReference?.sectionId]);

  const close = useCallback(() => setOpen(false), []);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      dismissWelcome();
      if (nextOpen) {
        setTooltipOpen(false);
        setSeen(attentionKey);
        onOpen?.();
      }
      setOpen(nextOpen);
    },
    [attentionKey, dismissWelcome, onOpen],
  );

  const handleDismissAndClose = useCallback(() => {
    onDismiss?.();
    close();
  }, [onDismiss, close]);

  useEffect(() => {
    if (open || !attentionKey) setSeen(attentionKey);
  }, [open, attentionKey]);
  const unread = Boolean(attentionKey && seen !== attentionKey && !open);

  const baseExpression = robotAction ?? mood;
  const activeExpression: BloubExpression =
    welcoming && !open && baseExpression === 'success'
      ? 'excited'
      : hovered && baseExpression === 'success'
        ? 'love'
        : baseExpression;

  const openReference = (reference: GuideReference) => {
    if (!onOpenGuide || helpRequest.current) return;
    const request = new AbortController();
    helpRequest.current = request;
    setHelpBusy(true);
    setHelpError(false);
    void onOpenGuide(reference, request.signal)
      .then(opened => {
        if (opened && !request.signal.aborted) close();
      })
      .catch(() => {
        if (!request.signal.aborted) setHelpError(true);
      })
      .finally(() => {
        if (!request.signal.aborted) {
          helpRequest.current = null;
          setHelpBusy(false);
        }
      });
  };

  const isAlert = problemCount > 2 && message.id !== 'standby';
  const showBadge = problemCount > 0 && message.id !== 'standby' && !open;
  const previewText = `${message.title}${message.subject ? ` · ${message.subject}` : ''}`;

  return (
    <div className="assistant-anchor relative flex-none" ref={rootRef} dir={dir} lang={locale}>
      <TooltipProvider delayDuration={300}>
        <Popover open={open} onOpenChange={handleOpenChange}>
          <Tooltip open={!open && tooltipOpen} onOpenChange={setTooltipOpen}>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="assistant-trigger relative h-11 w-11 rounded-full bg-card p-0 shadow-xs"
                  aria-label={`${open ? labels.close : labels.open}${message.context ? ` · ${message.context}` : unread ? ` · ${labels.attention}` : ''}`}
                  onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(true); }}
                  onPointerLeave={() => setHovered(false)}
                  onPointerCancel={() => setHovered(false)}
                >
                  <BloubAvatar
                    interactive={false}
                    size={30}
                    color="hsl(var(--primary))"
                    expression={activeExpression}
                    attention={unread && activeExpression !== 'excited' && message.id !== 'standby'}
                    antennaFlash={Boolean(antennaFlash && unread && activeExpression !== 'excited' && message.id !== 'standby')}
                    headRoundness={headRoundness}
                    autoSleepMs={autoSleepMs}
                  />
                  {showBadge && (
                    <Badge
                      variant={isAlert ? 'destructive' : 'secondary'}
                      aria-hidden="true"
                      className={`assistant-trigger__badge pointer-events-none absolute -top-1.5 -end-1.5 h-5 min-w-5 justify-center rounded-full px-1.5 py-0 text-[11px] leading-none ring-2 ring-background ${isAlert ? 'assistant-trigger__badge--alert' : ''}`}
                    >
                      {problemCount > 99 ? '99+' : problemCount}
                    </Badge>
                  )}
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end">{previewText}</TooltipContent>
          </Tooltip>

          <PopoverContent
            ref={setPanelEl}
            dir={dir}
            lang={locale}
            align="end"
            sideOffset={8}
            collisionPadding={12}
            aria-labelledby={`${id}-title`}
            aria-describedby={!exploring ? `${id}-detail` : undefined}
            data-state-mood={robotAction ?? mood}
            className="assistant-popover-surface flex max-h-[min(480px,76dvh)] w-[23.5rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden p-0 text-start"
          >
            <AssistantPopoverHeader
              id={id}
              locale={locale}
              contextLabel={message.context || assistantLabel}
              title={exploring ? explore.open : message.title}
              exploring={exploring}
              labels={labels}
              pager={pager}
              onClose={close}
            />

            <Separator />

          <div className="modern-scrollbar grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-4 py-3">
            {!exploring && (
              <>
                <div className="min-w-0 space-y-2.5">
                  <p id={`${id}-detail`} className="text-sm leading-relaxed text-muted-foreground" aria-live="polite" aria-atomic="true">
                    <CompanionText text={message.detail} highlights={highlights} />
                  </p>
                  {message.facts && message.facts.length > 0 && (
                    <dl className="rounded-md border border-border bg-muted/30">
                      {message.facts.map((fact, idx) => (
                        <div key={fact.label}>
                          {idx > 0 && <Separator />}
                          <div className="flex items-baseline justify-between gap-3 px-3 py-2 text-xs">
                            <dt className="truncate text-muted-foreground">{fact.label}</dt>
                            <dd className="shrink-0 font-medium tabular-nums text-foreground">{fact.value}</dd>
                          </div>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                {(primaryAction || (onAction && message.action)) && (
                  <div className="grid gap-1.5">
                    {primaryAction ?? (onAction && message.action && (
                      <Button
                        type="button"
                        className="w-full"
                        disabled={actionBusy}
                        aria-busy={actionBusy || undefined}
                        onClick={() => {
                          if (!keepOpenOnAction) close();
                          onAction();
                        }}
                      >
                        {message.action}
                      </Button>
                    ))}
                  </div>
                )}

                {((onSecondaryAction && secondaryActionLabel) || (onDismiss && dismissLabel)) && (
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    {onDismiss && dismissLabel && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground"
                        onClick={() => {
                          if (keepOpenOnDismiss) onDismiss();
                          else handleDismissAndClose();
                        }}
                      >
                        <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                        {dismissLabel}
                      </Button>
                    )}
                    {onSecondaryAction && secondaryActionLabel && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="ms-auto"
                        onClick={() => {
                          close();
                          onSecondaryAction();
                        }}
                      >
                        {secondaryActionLabel}
                      </Button>
                    )}
                  </div>
                )}

                {tips && <AssistantTips key={`${tips.day}:${locale}`} locale={locale} {...tips} />}
              </>
            )}

            {exploring && workspace && (
              <AssistantExplorer
                workspace={workspace}
                locale={locale}
                guideBusy={helpBusy}
                onGuide={openReference}
                onNavigate={action => {
                  close();
                  workspace.navigate(action);
                }}
              />
            )}

            {exploring && (
              <div className="border-t border-border pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-muted-foreground"
                  onClick={() => setExploring(false)}
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  {explore.back}
                </Button>
              </div>
            )}

            {!exploring && (workspace || (helpReference && onOpenGuide) || (onContact && contactLabel)) && (
              <AssistantPopoverMore
                locale={locale}
                workspace={workspace}
                exploreOpenLabel={explore.open}
                helpReference={helpReference}
                onOpenGuide={onOpenGuide}
                helpBusy={helpBusy}
                helpError={helpError}
                contactLabel={contactLabel}
                onContact={onContact}
                onStartExplore={() => setExploring(true)}
                onOpenReference={openReference}
                onClose={close}
              />
            )}

            {helpError && (
              <p role="alert" className="text-xs text-destructive">
                {companionHelpCopy(locale).error}
              </p>
            )}
          </div>
        </PopoverContent>
        </Popover>
      </TooltipProvider>
    </div>
  );
}
