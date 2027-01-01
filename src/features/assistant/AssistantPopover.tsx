import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppLocale } from '@/types';
import { BloubAvatar, type BloubExpression } from '@/components/ui/BloubAvatar';
import { companionLabels, type CompanionMessage } from './companionCopy';
import { attachAssistantDismiss } from './assistantPopoverController';
import { attachAssistantPlacement } from './assistantPlacement';
import { attachAssistantSheet, opensAsSheet } from './assistantSheet';
import { useCompanionWelcome } from './welcomeSession';
import type { GuideReference } from '../../constants/guide/model';
import { companionHelpCopy } from './companionHelpCopy';
import { companionEyebrow } from './companionEyebrow';
import { CompanionText } from './CompanionText';
import { AssistantTips } from './AssistantTips';
import { ArrowLeft, BookOpen, ChevronRight, Search, X } from 'lucide-react';
import { AssistantAnswers, askLabels, type AssistantWorkspace } from './AssistantAnswers';
import { QUICK_QUESTIONS } from './companionAnswerCopy';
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
  /** Rappelé à chaque fermeture : la prochaine ouverture repart de l'essentiel. */
  onClose?: () => void;
  /** Les autres points relevés, tous visibles : toucher une ligne l'explique au-dessus. */
  findings?: { items: readonly { id: string; title: string; hint: string }[]; onSelect: (id: string) => void };
}

const FINDINGS_SHOWN = 3;

/** Gestion autonome de l'ouverture et fermeture de la bulle avec focus accessible. */
function useAssistantPopover(onClose?: () => void) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    onClose?.();
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [onClose]);

  useLayoutEffect(() => {
    if (!open || !root.current || !panel.current) return;
    return opensAsSheet(panel.current) ? attachAssistantSheet(panel.current, close) : attachAssistantPlacement(root.current, panel.current);
  }, [open, close]);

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
  dismissLabel, onDismiss, keepOpenOnDismiss = false, helpReference, onOpenGuide, tips, onOpen, onClose, findings,
}: AssistantPopoverProps) {
  const { root, trigger, panel, open, setOpen, close } = useAssistantPopover(onClose);
  const { welcoming, dismissWelcome } = useCompanionWelcome();
  const [seen, setSeen] = useState<string | undefined>();
  const [hovered, setHovered] = useState(false);
  const [helpBusy, setHelpBusy] = useState(false);
  const [helpError, setHelpError] = useState(false);
  const helpRequest = useRef<AbortController | null>(null);
  const id = useId();
  const labels = companionLabels(locale);
  const ask = askLabels(locale);
  const help = companionHelpCopy(locale);
  const [query, setQuery] = useState('');
  const [allFindings, setAllFindings] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const asking = Boolean(workspace && query.trim());
  useEffect(() => { if (!open) { setQuery(''); setAllFindings(false); } }, [open]);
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
  const eyebrow = companionEyebrow(message.context, message.title);
  const concerned = problemCount > 0 && message.id !== 'standby';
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
        aria-label={`${open ? labels.close : labels.open} · ${message.title}${concerned ? ` · ${help.findings(new Intl.NumberFormat(locale).format(problemCount))}` : unread ? ` · ${labels.attention}` : ''}`}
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
          color="var(--assistant-avatar)"
          expression={activeExpression}
          attention={unread && activeExpression !== 'excited' && message.id !== 'standby'}
          antennaFlash={Boolean(antennaFlash && unread && activeExpression !== 'excited' && message.id !== 'standby')}
          headRoundness={headRoundness}
          autoSleepMs={autoSleepMs}
        />
        {concerned && !open && (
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
        aria-label={open && asking ? ask.results : undefined}
        aria-labelledby={open && !asking ? `${id}-title` : undefined}
        aria-describedby={open && !asking ? `${id}-detail` : undefined}
        className="assistant-panel"
        data-codex-surface="inset"
        data-state={robotAction ?? mood}
      >
        {open && (
          <>
            <header className="assistant-panel__header" data-assistant-grip>
              {asking ? <button type="button" className="assistant-panel__round assistant-forward" aria-label={help.back}
                onClick={() => { setQuery(''); panel.current?.focus({ preventScroll: true }); }}>
                <ArrowLeft size={18} strokeWidth={2.25} aria-hidden="true" />
              </button> : <span className="assistant-panel__face">
                <BloubAvatar interactive={false} size={26} color="var(--assistant-avatar)" expression={baseExpression} headRoundness={headRoundness} autoSleepMs={autoSleepMs} />
              </span>}
              <p className="assistant-panel__name">
                <strong>{asking ? ask.results : help.name}</strong>
                {!asking && <span>{concerned ? help.findings(new Intl.NumberFormat(locale).format(problemCount)) : help.calm}</span>}
              </p>
              <button type="button" className="assistant-panel__round" onClick={() => close(true)} aria-label={labels.close}>
                <X size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </header>
            <div className="assistant-panel__body" ref={body}>
            {asking && workspace ? <AssistantAnswers query={query} workspace={workspace} locale={locale} guideBusy={helpBusy}
              onGuide={openReference} onNavigate={(action, note) => { close(); workspace.navigate(action, note); }} /> : <>
              <div className="assistant-panel__message">
                {eyebrow && <span className="assistant-panel__eyebrow">{eyebrow}</span>}
                <h2 id={`${id}-title`} className="assistant-panel__title">{message.title}</h2>
                <p id={`${id}-detail`} className="assistant-panel__detail" aria-live="polite" aria-atomic="true">
                  <CompanionText text={message.detail} highlights={highlights} />
                </p>
                {message.facts && message.facts.length > 0 && <dl className="assistant-facts">
                  {message.facts.map(fact => <div key={fact.label} className="assistant-facts__item">
                    <dt>{fact.label}</dt><dd>{fact.value}</dd>
                  </div>)}
                </dl>}
              {(primaryAction || (onAction && message.action)) && <div className="assistant-panel__actions">
                {primaryAction ?? (onAction && message.action && <button type="button" className="assistant-panel__action"
                  disabled={actionBusy} aria-busy={actionBusy || undefined} onClick={() => { if (!keepOpenOnAction) close(); onAction(); }}>
                  <span>{message.action}</span>
                </button>)}
              </div>}
              {((onSecondaryAction && secondaryActionLabel) || (onDismiss && dismissLabel)) && <div className="assistant-panel__navigation">
                {onSecondaryAction && secondaryActionLabel && <button type="button" className="assistant-panel__link"
                  onClick={() => { close(); onSecondaryAction(); }}>{secondaryActionLabel}</button>}
                {onDismiss && dismissLabel && <button type="button" className="assistant-panel__dismiss"
                  onClick={() => { if (keepOpenOnDismiss) onDismiss(); else handleDismissAndClose(true); }}>
                  {dismissLabel}</button>}
              </div>}
              </div>
              {findings && findings.items.length > 0 && <section className="assistant-findings" aria-labelledby={`${id}-findings`}>
                <h3 id={`${id}-findings`}>{help.others}</h3>
                <ul className="assistant-list">
                  {(allFindings ? findings.items : findings.items.slice(0, FINDINGS_SHOWN)).map(item => <li key={item.id}>
                    <button type="button" onClick={() => { findings.onSelect(item.id); body.current?.scrollTo({ top: 0 }); panel.current?.focus({ preventScroll: true }); }}>
                      <span><bdi>{item.title}</bdi><small>{item.hint}</small></span>
                      <ChevronRight size={14} className="assistant-forward" aria-hidden="true" />
                    </button></li>)}
                </ul>
                {!allFindings && findings.items.length > FINDINGS_SHOWN && <button type="button" className="assistant-panel__link"
                  onClick={() => setAllFindings(true)}>{help.all(new Intl.NumberFormat(locale).format(findings.items.length))}</button>}
              </section>}
              {tips && <AssistantTips key={`${tips.day}:${locale}`} locale={locale} {...tips} />}
              {((helpReference && onOpenGuide) || (onContact && contactLabel)) && <div className="assistant-panel__tools">
                {helpReference && onOpenGuide && <button type="button" className="assistant-panel__tool"
                  disabled={helpBusy} aria-busy={helpBusy || undefined} onClick={() => openReference(helpReference)}>
                  <BookOpen size={15} aria-hidden="true" />{helpBusy ? help.opening : helpError ? help.retry : help.open}
                </button>}
                {onContact && contactLabel && <button type="button" className="assistant-panel__tool"
                  onClick={() => { close(); onContact(); }}>{contactLabel}</button>}
              </div>}
            </>}
            {helpError && <p role="alert" className="assistant-panel__detail">{help.error}</p>}
            </div>
            {workspace && <footer className="assistant-panel__footer">
              {!asking && workspace.classes.length > 0 && <div className="assistant-chips">
                {QUICK_QUESTIONS[locale].map(question => <button key={question} type="button" onClick={() => setQuery(question)}>{question}</button>)}
              </div>}
              <form role="search" className="assistant-ask" onSubmit={event => {
                // « Entrée » range le clavier et passe à la première réponse, sans l'ouvrir.
                event.preventDefault();
                (body.current?.querySelector<HTMLElement>('.assistant-list button') ?? panel.current)?.focus();
              }}>
                <Search size={18} aria-hidden="true" />
                <input type="search" dir="auto" enterKeyHint="search" autoComplete="off" aria-label={ask.ask} placeholder={ask.ask}
                  value={query} maxLength={120} onChange={event => setQuery(event.target.value)} />
              </form>
            </footer>}
          </>
        )}
      </div>
    </div>
  );
}
