import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DocumentPrintButton } from '@/components/documents/DocumentPrintButton';
import { DocumentSheetHeader } from '@/components/documents/DocumentSheetHeader';
import {
  detectDocumentContentDirection,
  harmonizeDocumentSheetSource,
  parseDocumentSheet,
  seedDocumentSheetSource,
} from '@/domain/evaluations/documentSheet';
import { Textarea } from '@/components/ui/textarea';
import { renderDescriptionWithBold } from '@/components/typography/textFormat';
import { CONTENT_DOCUMENT_WARN_CHARS, MAX_CONTENT_DOCUMENT_CHARS } from '@/constants/contentDocument';
import { SUPPORTED_HTML_TAGS } from '@/lib/text/htmlTags';
import { useLocale } from '@/i18n/LocaleProvider';
import { resolveDocumentDirection, textDirectionAttribute } from '@/lib/text/textDirection';
import { useTextHistory } from '@/hooks/useTextHistory';
import { useFormDraft } from '@/hooks/useFormDraft';
import { formDraftKey } from '@/infrastructure/storage/formDrafts';
import { ResumedInputNotice } from '@/components/ui/input-notices';
import type { ContentDocument } from '@/types';
import './contentDocument.css';

/*
 * Document pédagogique rédigé par le professeur : sujet de devoir surveillé,
 * devoir maison, olympiade, corrigé.
 *
 * Une seule SOURCE, deux onglets — « Source » pour écrire, « Aperçu » pour
 * relire. L'aperçu passe par `renderDescriptionWithBold`, exactement le moteur
 * qui compose les descriptions de séances : mêmes listes, mêmes formules KaTeX,
 * mêmes balises de mise en forme. Ce que l'enseignant relit ici est donc ce que
 * le carnet et le papier produisent — pas un rendu parallèle qui dériverait.
 *
 * Aucun HTML n'est exécuté : le moteur rend des nœuds React, une balise inconnue
 * reste du texte.
 */

interface ContentDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Identité du document, pour retrouver son brouillon après une coupure. */
  draftPlace: string;
  /** Titre de l'élément (« Devoir surveillé 2 ») : l'en-tête de la feuille, aperçu comme impression. */
  title: string;
  /** Classe : portée à l'autre bord de l'en-tête. */
  subtitle?: string;
  heading?: string;
  document?: ContentDocument;
  /** `false` : l'activité n'existe plus, rien n'a été écrit ; la feuille reste ouverte avec le texte. */
  onSave: (source: string) => boolean;
}

/** Rappel de syntaxe : les jetons sont universels, seul l'entourage est traduit. */
const SYNTAX_SAMPLES: ReadonlyArray<readonly [string, string]> = [  ['# Devoir surveillé 3', 'evaluations.doc.syntaxTitle'],
  ['## Exercice 1', 'evaluations.doc.syntaxExercise'],
  ['[[2pts]]', 'evaluations.doc.syntaxBareme'],  ['**gras**', 'editContent.formatBold'],
  ['*italique*', 'editContent.formatItalic'],
  ['++souligné++', 'editContent.formatUnderline'],
  ['==surligné==', 'evaluations.doc.syntaxHighlight'],
  ['- puce', 'editContent.formatBullets'],
  ['1. numéroté', 'editContent.formatNumbered'],
  ['\\begin{enumerate} \\item …', 'evaluations.doc.syntaxList'],
  ['$x^2+1$', 'editContent.formatMath'],
  ['$$\\frac{a}{b}$$', 'evaluations.doc.syntaxDisplayMath'],
];

export const ContentDocumentModal: React.FC<ContentDocumentModalProps> = ({
  isOpen,
  onClose: leave,
  draftPlace,
  title: sheetTitle,
  subtitle: sheetClass,
  heading,
  document: saved,
  onSave,
}) => {
  const { t, isRtl } = useLocale();
  const [tab, setTab] = useState<'source' | 'preview'>('preview');
  const [source, setSource] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const opened = useRef(false);
  const baseline = useRef<ContentDocument | undefined>(undefined);
  const seededSourceRef = useRef('');
  const prevBodyDirRef = useRef<'ltr' | 'rtl' | undefined>(undefined);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Annuler / rétablir au clavier (Ctrl/Cmd + Z, Maj + Z, Y) : une pile interne, aucun bouton.
  const history = useTextHistory({ value: source, setValue: setSource, textareaRef });
  const resetHistory = history.reset;
  const isDirty = source !== seededSourceRef.current;
  const draft = useFormDraft({ open: isOpen, dirty: isDirty, value: source });
  const onClose = () => { draft.finish(); leave(); };

  // Le document est rechargé à chaque ouverture : l'en-tête et le nom de la classe
  // sont transmis dans la langue du contenu et inscrits en tête de l'éditeur (« Source »)
  // afin d'être visibles et modifiables directement par l'enseignant.
  useEffect(() => {
    if (!isOpen) { opened.current = false; return; }
    if (opened.current) return;
    opened.current = true;
    baseline.current = saved;
    const initialSource = seedDocumentSheetSource(saved?.source ?? '', sheetTitle, sheetClass);
    seededSourceRef.current = initialSource;
    const initialParts = parseDocumentSheet(initialSource, sheetTitle, sheetClass, { seeded: true });
    prevBodyDirRef.current = initialParts.body.trim() ? detectDocumentContentDirection(initialParts.body) : undefined;
    resetHistory(initialSource);
    const interrupted = draft.take(formDraftKey('document', draftPlace, { content: saved?.source ?? '' }));
    setSource(interrupted ?? initialSource);
    setTab(saved?.source.trim() && interrupted === null ? 'preview' : 'source');
    setShowHelp(false);
    setConflictOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une initialisation par ouverture.
  }, [isOpen, saved, sheetTitle, sheetClass, resetHistory]);

  const sheet = useMemo(
    () => parseDocumentSheet(source, sheetTitle, sheetClass, { seeded: true }),
    [source, sheetTitle, sheetClass],
  );

  /* Sens général de la feuille : prose du document, puis titre, puis langue de l'interface. */
  const documentDir = detectDocumentContentDirection(source)
    ?? textDirectionAttribute(source)
    ?? resolveDocumentDirection(source, sheet.title ?? sheetTitle, isRtl ? 'rtl' : 'ltr');
  const headerTitle = sheet.title;
  const resolvedClassLabel = sheet.classLabel;
  const length = source.length;
  const isTooLong = length > MAX_CONTENT_DOCUMENT_CHARS;
  const isTight = length > CONTENT_DOCUMENT_WARN_CHARS;

  const handleSourceChange = (nextRaw: string) => {
    const nextParts = parseDocumentSheet(nextRaw, sheetTitle, sheetClass, { seeded: true });
    const nextBodyDir = nextParts.body.trim() ? detectDocumentContentDirection(nextParts.body) : undefined;
    if (nextBodyDir && nextBodyDir !== prevBodyDirRef.current) {
      prevBodyDirRef.current = nextBodyDir;
      setSource(harmonizeDocumentSheetSource(nextRaw));
      return;
    }
    prevBodyDirRef.current = nextBodyDir;
    setSource(nextRaw);
  };

  useEffect(() => {
    if (isOpen && tab === 'source' && !window.document.activeElement?.closest('[role="tablist"]')) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen, tab]);

  // L'aperçu n'est composé QUE lorsque son onglet est visible : écrire ne
  // déclenche donc aucune composition KaTeX, aussi longue soit la formule.
  const preview = useMemo(
    () => (tab === 'preview' && source.trim() ? renderDescriptionWithBold(sheet.body) : null),
    [tab, source, sheet.body],
  );

  const commit = () => {
    if (isTooLong) return;
    try {
      const isUntouchedEmptyTemplate = !saved?.source?.trim() && !sheet.body.trim() && source.trim() === seededSourceRef.current.trim();
      const valueToSave = !source.trim() || isUntouchedEmptyTemplate ? '' : harmonizeDocumentSheetSource(source);
      if (!onSave(valueToSave)) { toast.error(t('saving.failedBody')); return; }
      toast.success(valueToSave ? t('evaluations.doc.saved') : t('evaluations.doc.cleared'));
      onClose();
    } catch {
      toast.error(t('editorNotice.saveError'));
    }
  };
  const handleSave = () => {
    if (isTooLong) return;
    if ((saved?.source ?? '') !== (baseline.current?.source ?? '') && source !== (saved?.source ?? '')) {
      setConflictOpen(true);
      return;
    }
    commit();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      unsaved={{ dirty: isDirty, save: isTooLong ? undefined : handleSave }}
      maxWidth="3xl"
      className="document-modal-frame evaluation-modal content-document-modal"
      bodyClassName="content-document-body"
      footerClassName="content-document-footer"
      footer={<div className="document-editor-actions modal-actions">
          <DocumentPrintButton source={source} title={headerTitle} classLabel={resolvedClassLabel} showLabel className="modal-actions__lead" />
          <Button
            type="button"
            size="modal"
            onClick={handleSave}
            disabled={isTooLong}
            className="modal-actions__primary"
          >
            {t('common.save')}
          </Button>
        </div>}
      title={heading ?? t('documentPreview.heading')}
    >
      <Tabs value={tab} onValueChange={value => setTab(value as 'source' | 'preview')} dir={isRtl ? 'rtl' : 'ltr'} className="content-document-workspace">
        <ConfirmDialog open={conflictOpen} onOpenChange={setConflictOpen} variant="default"
          title={t('evaluations.doc.concurrentTitle')} description={t('evaluations.doc.concurrentBody')}
          confirmLabel={t('evaluations.doc.keepDraft')} onConfirm={commit} />
        {draft.resumed && <ResumedInputNotice onStartOver={() => setSource(seededSourceRef.current)} />}
        {/* Deux onglets plutôt que deux colonnes : sur téléphone, la feuille est
            haute et étroite — on commence par l'aperçu, puis on bascule sur la rédaction. */}
        <TabsList variant="segmented" aria-label={heading ?? t('documentPreview.heading')}
          dir={isRtl ? 'rtl' : 'ltr'} className="content-document-tabs">
          {(['preview', 'source'] as const).map(value => (
            <TabsTrigger key={value} value={value}>
              {t(value === 'preview' ? 'evaluations.doc.preview' : 'evaluations.doc.source')}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={tab} data-mode={tab} className="content-document-panel modern-scrollbar mt-0">
        {tab === 'source' ? (
          <div className="content-document-source">
            <Textarea
              ref={textareaRef}
              value={source}
              onChange={(event) => handleSourceChange(event.target.value)}
              onKeyDown={history.onKeyDown}
              rows={12}
              /* Source uses native per-paragraph bidi; preview excludes syntax when detecting prose. */
              dir={source.trim() ? 'auto' : (isRtl ? 'rtl' : 'ltr')}
              spellCheck={false}
              placeholder={t('evaluations.doc.placeholder')}
              aria-label={t('evaluations.doc.source')}
              className="content-document-textarea resize-none rounded-xl border-border/70 bg-card font-mono text-[13px] leading-relaxed p-3.5 shadow-2xs"
            />
            <div className="flex items-center justify-between gap-2 px-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowHelp(open => !open)}
                className="min-h-11 rounded-md px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 hover:text-primary"
                aria-expanded={showHelp}
              >
                {t('evaluations.doc.helpToggle')}
              </Button>
              <span className={cn('text-[11px] font-semibold tabular-nums', isTooLong ? 'text-destructive' : isTight ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}>
                {t('evaluations.doc.counter', { count: length, max: MAX_CONTENT_DOCUMENT_CHARS })}
              </span>
            </div>
            {showHelp && (
              <div className="content-document-help modern-scrollbar rounded-xl border border-border/70 bg-muted/30 p-3.5" tabIndex={0} role="region" aria-label={t('evaluations.doc.helpTitle')}>
                <p className="mb-2 text-[11px] font-bold text-foreground">{t('evaluations.doc.helpTitle')}</p>
                <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {SYNTAX_SAMPLES.map(([sample, labelKey]) => (
                    <div key={sample} className="flex items-baseline gap-2 text-[11px]">
                      <dt className="shrink-0 rounded-md bg-background px-1.5 py-0.5 font-mono text-[10.5px] text-foreground ring-1 ring-border/70" dir="ltr">{sample}</dt>
                      <dd className="min-w-0 text-muted-foreground">{t(labelKey)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  {t('evaluations.doc.helpHtml', { tags: SUPPORTED_HTML_TAGS.map(tag => `<${tag}>`).join(' ') })}
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  {t('evaluations.doc.helpGuide')}
                </p>
              </div>
            )}
          </div>
        ) : (
          /* Le vide est une affaire de contenu : la feuille épouse son texte, sans hauteur
             minimale qui creuserait un blanc sous un sujet court. Seul l'état vide en garde une. */
          <div className={cn('document-preview-paper rounded-xl border border-border/70 bg-card p-3 sm:p-5 shadow-xs', !preview && 'min-h-[12rem]')}>
            {preview ? (
              <div dir={documentDir}>
                <DocumentSheetHeader title={headerTitle} classLabel={resolvedClassLabel} dir={documentDir} />
                {/* La feuille est une PAGE : colonne de lecture bornée, jamais
                    étirée sur toute la largeur d'un grand écran. */}
                <div className="devoir-document mx-auto max-w-[56rem]" dir={documentDir}>{preview}</div>
              </div>
            ) : (
              <div className="space-y-3 py-12 text-center text-xs text-muted-foreground">
                <p>{t('evaluations.doc.empty')}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => { setTab('source'); textareaRef.current?.focus(); }}
                  className="rounded-md bg-primary/10 px-4 text-xs font-semibold text-primary hover:bg-primary/20 hover:text-primary"
                >
                  <span>{t('evaluations.doc.source')}</span>
                </Button>
              </div>
            )}
          </div>
        )}
        </TabsContent>


      </Tabs>
    </Modal>
  );
};
