import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppLocale } from '@/types';
import { BloubAvatar, type BloubExpression } from '@/components/ui/BloubAvatar';
import { companionLabels, type CompanionMessage } from './companionCopy';
import { attachAssistantDismiss } from './assistantPopoverController';
import { attachAssistantPlacement } from './assistantPlacement';
import { useCompanionWelcome } from './welcomeSession';
import type { GuideReference } from '../../constants/guide/model';
import { companionHelpCopy } from './companionHelpCopy';
import { CompanionText } from './CompanionText';
import { AssistantTips } from './AssistantTips';
import { BookOpen, Search } from '@/components/ui/icons';
import { ChevronLeft, ChevronRight, Clock3, X } from 'lucide-react';
import { AssistantExplorer, explorerLabels, type AssistantWorkspace } from './AssistantExplorer';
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
  /** Appelé à chaque ouverture : le compagnon mémorise ce qu'il a déjà montré. */
  onOpen?: () => void;
  /** Parcours des points relevés, sans les reporter. */
  pager?: { index: number; total: number; onPrevious: () => void; onNext: () => void };
}

/** Gestion autonome de l'ouverture et fermeture de la bulle avec focus accessible. */
function useAssistantPopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (open && root.current && panel.current) return attachAssistantPlacement(root.current, panel.current);
  }, [open]);

  useEffect(() => {
    if (!open || !root.current) return;
    return attachAssistantDismiss(root.current, panel.current, close);
  }, [open, close]);

  return { root, trigger, panel, open, setOpen, close };
}

export function AssistantPopover({
  locale, workspace,
  message,
  attentionKey,
  mood = 'attentive',
  robotAction,
  problemCount = 0,
  antennaFlash,
  headRoundness,
  autoSleepMs,
  onAction, actionBusy = false, keepOpenOnAction = false, contactLabel, onContact, primaryAction,
  secondaryActionLabel, onSecondaryAction,
  dismissLabel, onDismiss, keepOpenOnDismiss = false, helpReference, onOpenGuide, tips, onOpen, pager,
}: AssistantPopoverProps) {
  const { root, trigger, panel, open, setOpen, close } = useAssistantPopover();
  const { welcoming, dismissWelcome } = useCompanionWelcome();
  const [seen, setSeen] = useState<string | undefined>();
  const [hovered, setHovered] = useState(false);
  const [helpBusy, setHelpBusy] = useState(false);
  const [helpError, setHelpError] = useState(false);
  const helpRequest = useRef<AbortController | null>(null);
  const id = useId();
  const labels = companionLabels(locale);
  const assistantLabel = locale === 'ar' ? 'المساعد' : 'Assistant';
  const [exploring, setExploring] = useState(false);
  const explorerTrigger = useRef<HTMLButtonElement>(null);
  const explore = explorerLabels(locale);
  useEffect(() => { if (!open) setExploring(false); }, [open]);
  const highlights = [...(message.detailHighlights ?? []), ...(message.detailEmphasis ? [message.detailEmphasis] : [])];

  useEffect(() => {
    setHelpBusy(false); setHelpError(false);
    return () => { helpRequest.current?.abort(); helpRequest.current = null; };
  }, [open, message.id, helpReference?.chapterId, helpReference?.sectionId]);

  const handleDismissAndClose = useCallback((restoreFocus = false) => {
    onDismiss?.();
    close(restoreFocus);
  }, [onDismiss, close]);

  useEffect(() => { if (open || !attentionKey) setSeen(attentionKey); }, [open, attentionKey]);
  const unread = Boolean(attentionKey && seen !== attentionKey && !open);

  // The domain decision owns the expression. Interactions never replace a real
  // warning with a random happy/sleeping gesture or invent a success during class.
  const baseExpression = robotAction ?? mood;
  const activeExpression: BloubExpression = welcoming && !open && baseExpression === 'success' ? 'excited'
    : hovered && baseExpression === 'success' ? 'love' : baseExpression;

  const openReference = (reference: GuideReference) => {
    if (!onOpenGuide || helpRequest.current) return;
    const request = new AbortController();
    helpRequest.current = request;
    setHelpBusy(true); setHelpError(false);
    void onOpenGuide(reference, request.signal).then(opened => {
      if (opened && !request.signal.aborted) close();
    }).catch(() => { if (!request.signal.aborted) setHelpError(true); })
      .finally(() => { if (!request.signal.aborted) { helpRequest.current = null; setHelpBusy(false); } });
  };
  const badgeVariant = problemCount === 0 || message.id === 'standby' ? 'serene' : problemCount <= 2 ? 'minor' : 'alert';

  return (
    <div className="assistant-anchor" ref={root} dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
      <button
        ref={trigger}
        type="button"
        className="assistant-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={`${id}-panel`}
        aria-describedby={!open ? `${id}-preview` : undefined}
        aria-label={`${open ? labels.close : labels.open}${message.context ? ` · ${message.context}` : unread ? ` · ${labels.attention}` : ''}`}
        onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onPointerCancel={() => setHovered(false)}
        onClick={() => {
          dismissWelcome();
          if (open) close(true);
          else { setSeen(attentionKey); setOpen(true); onOpen?.(); }
        }}
      >
        <BloubAvatar
          interactive={false}
          size={30}
          color="var(--assistant-avatar, #625398)"
          expression={activeExpression}
          attention={unread && activeExpression !== 'excited' && message.id !== 'standby'}
          antennaFlash={Boolean(antennaFlash && unread && activeExpression !== 'excited' && message.id !== 'standby')}
          headRoundness={headRoundness}
          autoSleepMs={autoSleepMs}
        />
        {problemCount > 0 && message.id !== 'standby' && !open && (
          <span
            className={`assistant-trigger__badge assistant-trigger__badge--${badgeVariant}`}
            aria-hidden="true"
          >
            {problemCount > 99 ? '99+' : problemCount}
          </span>
        )}
      </button>
      <span id={`${id}-preview`} role="tooltip" className="assistant-preview" hidden={open}>{message.title}{message.subject ? ` · ${message.subject}` : ''}</span>
      <div
        id={`${id}-panel`}
        hidden={!open}
        ref={panel}
        tabIndex={-1}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? false : undefined}
        aria-labelledby={open ? `${id}-title` : undefined}
        aria-describedby={open && !exploring ? `${id}-detail` : undefined}
        className="assistant-panel"
        data-codex-surface="inset"
        data-state={robotAction ?? mood}
      >
        {open && (
          <>
            <div className="assistant-panel__header">
              <div className="assistant-panel__heading">
                <span className="assistant-panel__eyebrow" aria-hidden="true">{message.context || assistantLabel}</span>
                <h2 id={`${id}-title`} className="assistant-panel__title">{exploring ? explore.open : message.title}</h2>
              </div>
              {pager && !exploring && <div className="assistant-pager" role="group" aria-label={labels.pager}>
                <button type="button" className="assistant-pager__step" onClick={pager.onPrevious} aria-label={labels.previous}>
                  <ChevronLeft size={15} aria-hidden="true" className="assistant-forward" />
                </button>
                <span className="assistant-pager__count" aria-live="polite">{new Intl.NumberFormat(locale).format(pager.index)}/{new Intl.NumberFormat(locale).format(pager.total)}</span>
                <button type="button" className="assistant-pager__step" onClick={pager.onNext} aria-label={labels.next}>
                  <ChevronRight size={15} aria-hidden="true" className="assistant-forward" />
                </button>
              </div>}
              <button type="button" className="assistant-panel__close" onClick={() => close(true)} aria-label={labels.close}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <div className="assistant-panel__body">
            {!exploring && <>
              <div className="assistant-panel__message">
                <p id={`${id}-detail`} className="assistant-panel__detail" aria-live="polite" aria-atomic="true">
                  <CompanionText text={message.detail} highlights={highlights} />
                </p>
                {message.facts && message.facts.length > 0 && <dl className="assistant-facts">
                  {message.facts.map(fact => <div key={fact.label} className="assistant-facts__item">
                    <dt>{fact.label}</dt><dd>{fact.value}</dd>
                  </div>)}
                </dl>}
              </div>
              {(primaryAction || (onAction && message.action)) && <div className="assistant-panel__actions">
                {primaryAction ?? (onAction && message.action && <button type="button" className="assistant-panel__action"
                  disabled={actionBusy} aria-busy={actionBusy || undefined} onClick={() => { if (!keepOpenOnAction) close(); onAction(); }}>
                  <span>{message.action}</span>
                </button>)}
              </div>}
              {((onSecondaryAction && secondaryActionLabel) || (onDismiss && dismissLabel)) && <div className="assistant-panel__navigation">
                {onDismiss && dismissLabel && <button type="button" className="assistant-panel__dismiss"
                  onClick={() => { if (keepOpenOnDismiss) onDismiss(); else handleDismissAndClose(true); }}>
                  <Clock3 size={14} aria-hidden="true" />{dismissLabel}</button>}
                {onSecondaryAction && secondaryActionLabel && <button type="button" className="assistant-panel__link"
                  onClick={() => { close(); onSecondaryAction(); }}>{secondaryActionLabel}</button>}
              </div>}
              {tips && <AssistantTips key={`${tips.day}:${locale}`} locale={locale} {...tips} />}
            </>}
            {exploring && workspace && <AssistantExplorer workspace={workspace} locale={locale} guideBusy={helpBusy}
              onGuide={openReference} onNavigate={action => { close(); workspace.navigate(action); }} />}
            {exploring && <div className="assistant-panel__tools">
              <button ref={explorerTrigger} type="button" className="assistant-panel__tool" onClick={() => { setExploring(false); }}>
                <Search size={15} aria-hidden="true" />{explore.back}</button>
            </div>}
            {!exploring && (workspace || (helpReference && onOpenGuide) || (onContact && contactLabel)) && (
              <details className="assistant-panel__disclosure">
                <summary className="assistant-panel__disclosure-summary">{companionHelpCopy(locale).more}</summary>
                <div className="assistant-panel__tools">
                  {workspace && <button type="button" className="assistant-panel__tool" onClick={() => setExploring(true)}>
                    <Search size={15} aria-hidden="true" />{explore.open}</button>}
                  {helpReference && onOpenGuide && <button type="button" className="assistant-panel__tool"
                    disabled={helpBusy} aria-busy={helpBusy || undefined} onClick={() => openReference(helpReference)}>
                    <BookOpen size={15} aria-hidden="true" />{helpBusy ? companionHelpCopy(locale).opening : helpError ? companionHelpCopy(locale).retry : companionHelpCopy(locale).open}
                  </button>}
                  {onContact && contactLabel && <button type="button" className="assistant-panel__tool"
                    onClick={() => { close(); onContact(); }}>{contactLabel}</button>}
                </div>
              </details>
            )}
            {helpError && <p role="alert" className="assistant-panel__detail">{companionHelpCopy(locale).error}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
