import React from 'react';
import { Loader2, Printer } from 'lucide-react';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Segmented } from '@/components/ui/segmented';
import { useIsMobile } from '@/hooks/use-mobile';
import { DescriptionVisibilityControl } from '@/features/settings/components/DescriptionVisibilityControl';
import { useLocale } from '@/i18n/LocaleProvider';
import { NewDatesLine, PrintChoiceList, PrintSessionPicker, PrintSettingRow, type PrintChoice } from './PrintModalParts';
import { PrintPaperPreview } from './PrintPaperPreview';
import { usePrintModalState } from './usePrintModalState';
import type { PrintHeaderMode, PrintLineSpacing, PrintModalProps, PrintTextSize } from './printModalTypes';
import './PrintModal.css';

export type { PrintHeaderMode, PrintMode, PrintOptions } from './printModalTypes';

/**
 * Modale d'impression. Trois questions, dans l'ordre où l'enseignant se les
 * pose : quoi imprimer (avec le volume de chaque choix), à quoi ressemblera
 * la page (aperçu en direct, mise en page repliée derrière un résumé), puis
 * l'unique action. Boîte de dialogue sur ordinateur, tiroir sur téléphone.
 */
export const PrintModal: React.FC<PrintModalProps> = ({
  classId, isOpen, onClose, totalDates, newDates, allDates, printedDates, lastPrintedAt, savedPrefs,
  historyKnown = true, isPrinting = false, config, onConfigChange, onPrint,
}) => {
  const { t, locale } = useLocale();
  const isMobile = useIsMobile();
  const number = React.useMemo(() => new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-MA'), [locale]);
  const sessionCountLabel = (count: number) => t(count === 1 ? 'print.sessionOne' : count === 2 ? 'print.sessionTwo' : 'print.sessionMany', { count: number.format(count) });
  // Sans historique consultable, « nouveauté » n'a aucun sens : on ne
  // recommande jamais un mode qui prétendrait savoir ce qui a déjà été tiré.
  const recommendNew = historyKnown && lastPrintedAt !== null && newDates.length > 0;
  const { mode, setMode, options, setOption, selectedDates, setSelectedDates } = usePrintModalState({ classId, isOpen, newDates, allDates, savedPrefs, recommendNew });
  const printedSet = React.useMemo(() => new Set(printedDates), [printedDates]);
  const ctaRef = React.useRef<HTMLButtonElement>(null);

  const choices: PrintChoice[] = [
    ...(historyKnown ? [{
      value: 'new' as const,
      title: t('print.newOnly'),
      detail: newDates.length > 0
        ? t(newDates.length === 1 ? 'print.newSubtitleOne' : 'print.newSubtitleMany', { count: number.format(newDates.length) })
        : t(totalDates === 0 ? 'print.noDates' : 'print.noNew'),
      recommended: recommendNew,
      disabled: newDates.length === 0,
    }] : []),
    { value: 'all', title: t('print.fullDocument'), detail: t('print.fullSubtitle') },
    { value: 'custom', title: t('print.customTitle'), detail: t('print.customSubtitle'), disabled: allDates.length === 0 },
  ];

  const selectionCount = mode === 'new' ? newDates.length : mode === 'custom' ? selectedDates.size : null;
  const amountLabel = selectionCount === null ? t('print.complete') : sessionCountLabel(selectionCount);
  const cannotPrint = isPrinting || (mode === 'custom' && selectedDates.size === 0) || (mode === 'new' && newDates.length === 0);
  // Une seule phrase utile au pied : ce que le moteur fera pour CE choix.
  const engineNote = mode === 'all' ? t('print.engineFull') : options.pageNumbers ? t('print.engineContinuous') : t('print.balanceHint');
  const lastPrintedDay = lastPrintedAt ? formatDateDDMMYYYY(lastPrintedAt.slice(0, 10)) : null;
  const subtitle = !historyKnown ? t('print.historyShort') : lastPrintedDay ? t('print.lastPrinted', { date: lastPrintedDay }) : t('print.neverPrinted');

  const lower = (value: string) => locale === 'ar' ? value : value.toLocaleLowerCase(locale);
  const sizeLabel = { s: t('print.small'), m: t('print.normal'), l: t('print.large'), xl: t('print.extraLarge') }[options.textSize];
  const spacingLabel = { compact: t('print.compact'), normal: t('print.normal'), aere: t('print.airy') }[options.lineSpacing];
  const headerLabel = { first: t('print.firstPage'), all: t('print.allPages'), none: t('print.noHeader') }[options.headerMode];
  const layoutSummary = [
    t('print.summaryText', { value: lower(sizeLabel) }),
    t('print.summarySpacing', { value: lower(spacingLabel) }),
    t('print.summaryHeader', { value: lower(headerLabel) }),
    ...(options.pageNumbers ? [t('print.summaryNumbers')] : []),
    ...(options.colorContent ? [t('print.summaryColor')] : []),
  ].join(' · ');
  const descriptionMode = config.printDescriptionMode ?? 'all';

  const submit = () => onPrint(mode, options, mode === 'custom' ? Array.from(selectedDates) : undefined);
  const close = (open: boolean) => { if (!open && !isPrinting) onClose(); };

  const body = (
    <fieldset disabled={isPrinting} aria-busy={isPrinting} className="print-body">
      <div className="print-main">
        {!historyKnown && <p className="print-history-note">{t('print.historyUnavailable')}</p>}
        <section aria-labelledby="print-what">
          <h3 id="print-what" className="print-section-label">{t('print.groupContent')}</h3>
          <PrintChoiceList choices={choices} value={mode} onChange={setMode}>
            {current => current === 'new' && newDates.length > 0 ? <NewDatesLine dates={newDates} format={number.format} />
              : current === 'custom' && allDates.length > 0 ? (
                <PrintSessionPicker allDates={allDates} newDates={newDates} selected={selectedDates} printedSet={printedSet}
                  historyKnown={historyKnown} format={number.format} onChange={setSelectedDates} />
              ) : null}
          </PrintChoiceList>
        </section>

        <Accordion type="single" collapsible className="print-layout">
          <AccordionItem value="layout" className="border-b-0">
            <AccordionTrigger className="print-layout-trigger">
              <span className="print-layout-head">
                <span className="print-section-label">{t('print.groupLayout')}</span>
                <span className="print-layout-summary">{layoutSummary}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="print-settings-list">
              <PrintSettingRow label={t('print.textSize')} control={
                <Segmented<PrintTextSize> value={options.textSize} ariaLabel={t('print.textSize')} onChange={value => setOption('textSize', value)} options={[
                  { value: 's', label: t('print.small') }, { value: 'm', label: t('print.normal') }, { value: 'l', label: t('print.large') }, { value: 'xl', label: t('print.extraLarge') },
                ]} />
              } />
              <PrintSettingRow label={t('print.lineSpacing')} hint={t('print.spacingHint')} control={
                <Segmented<PrintLineSpacing> value={options.lineSpacing} ariaLabel={t('print.lineSpacing')} onChange={value => setOption('lineSpacing', value)} options={[
                  { value: 'compact', label: t('print.compact') }, { value: 'normal', label: t('print.normal') }, { value: 'aere', label: t('print.airy') },
                ]} />
              } />
              <PrintSettingRow label={t('print.header')} control={
                <Segmented<PrintHeaderMode> value={options.headerMode} ariaLabel={t('print.header')} onChange={value => setOption('headerMode', value)} options={[
                  { value: 'first', label: t('print.firstPage') }, { value: 'all', label: t('print.allPages') }, { value: 'none', label: t('print.noHeader') },
                ]} />
              } />
              <DescriptionVisibilityControl context="print" inline mode={descriptionMode} types={config.printDescriptionTypes ?? []}
                onChange={next => onConfigChange({ printDescriptionMode: next.mode, printDescriptionTypes: next.types })} />
              <PrintSettingRow as="label" label={t('print.pageNumbers')} hint={t('print.pageNumbersHint')} control={
                <Switch checked={options.pageNumbers} aria-label={t('print.pageNumbers')} onCheckedChange={value => setOption('pageNumbers', value)} />
              } />
              <PrintSettingRow as="label" label={t('print.colorContent')} hint={t('print.colorContentHint')} control={
                <Switch checked={options.colorContent} aria-label={t('print.colorContent')} onCheckedChange={value => setOption('colorContent', value)} />
              } />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
      {!isMobile && <PrintPaperPreview options={options} descriptions={descriptionMode !== 'none'} />}
    </fieldset>
  );

  const actions = (
    <>
      <p className="print-engine-note" aria-live="polite">{engineNote}</p>
      <div className="print-actions">
        <Button type="button" variant="secondary" size="modal" onClick={onClose} disabled={isPrinting}>{t('common.cancel')}</Button>
        <Button ref={ctaRef} type="button" size="modal" disabled={cannotPrint} onClick={submit} className="print-cta">
          {isPrinting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Printer aria-hidden="true" />}
          <span role={isPrinting ? 'status' : undefined}>{isPrinting ? t('print.preparing') : <>{t('print.print')} · {amountLabel}</>}</span>
        </Button>
      </div>
    </>
  );

  if (isMobile) {
    return (
      <Drawer open={isOpen} onOpenChange={close} dismissible={!isPrinting}>
        <DrawerContent className="print-sheet print-sheet--drawer max-h-[92dvh]">
          <DrawerHeader className="print-head">
            <DrawerTitle>{t('print.title')}</DrawerTitle>
            <DrawerDescription>{subtitle}</DrawerDescription>
          </DrawerHeader>
          <div className="print-scroll">{body}</div>
          <DrawerFooter className="print-foot">{actions}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={close}>
      <DialogContent className="print-sheet flex max-h-[min(88dvh,52rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[46rem]" showCloseButton={!isPrinting}
        // Le focus va à l'action principale, pas au premier choix (anneau parasite).
        onOpenAutoFocus={event => { if (ctaRef.current && !ctaRef.current.disabled) { event.preventDefault(); ctaRef.current.focus(); } }}
        onEscapeKeyDown={event => { if (isPrinting) event.preventDefault(); }}
        onInteractOutside={event => { if (isPrinting) event.preventDefault(); }}>
        <DialogHeader className="print-head">
          <DialogTitle>{t('print.title')}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        <div className="print-scroll">{body}</div>
        <DialogFooter className="print-foot">{actions}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
