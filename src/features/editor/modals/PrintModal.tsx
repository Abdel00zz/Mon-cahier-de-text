import React, { useState } from 'react';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { PrintGroup, PrintSettingRow, PrintSessionPicker, NewDatesPreview, PrintProgress } from './PrintModalParts';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Printer, CalendarCheck, CalendarDays, FileText } from '@/components/ui/icons';
import { DescriptionVisibilityControl } from '@/features/settings/components/DescriptionVisibilityControl';
import { Switch } from '@/components/ui/switch';
import { Segmented } from '@/components/ui/segmented';
import { useLocale } from '@/i18n/LocaleProvider';
import type { PrintHeaderMode, PrintLineSpacing, PrintModalProps, PrintMode, PrintTextSize } from './printModalTypes';
import './PrintModal.css';

export type { PrintHeaderMode, PrintMode, PrintOptions } from './printModalTypes';

export const PrintModal: React.FC<PrintModalProps> = ({
  classId,
  isOpen,
  onClose,
  totalDates,
  newDates,
  allDates,
  printedDates,
  lastPrintedAt,
  savedPrefs,
  historyKnown = true,
  isPrinting = false,
  config,
  onConfigChange,
  onPrint,
}) => {
  const { t, locale } = useLocale();
  const number = React.useMemo(() => new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-MA'), [locale]);
  const sessionCountLabel = (count: number) => {
    if (count === 1) return t('print.sessionOne', { count: number.format(count) });
    if (count === 2) return t('print.sessionTwo', { count: number.format(count) });
    return t('print.sessionMany', { count: number.format(count) });
  };
  const hasHistory = lastPrintedAt !== null;
  // sans historique consultable, « nouveauté » n'a aucun sens : on ne
  // recommande jamais un mode qui prétendrait savoir ce qui a déjà été tiré.
  const recommendNew = historyKnown && hasHistory && newDates.length > 0;
  const [mode, setMode] = useState<PrintMode>(recommendNew ? 'new' : 'all');
  const [pageNumbers, setPageNumbers] = useState(savedPrefs?.pageNumbers ?? true);
  const [colorContent, setColorContent] = useState(savedPrefs?.colorContent ?? false);
  const [headerMode, setHeaderMode] = useState<PrintHeaderMode>(savedPrefs?.headerMode ?? 'first');
  const [textSize, setTextSize] = useState<PrintTextSize>(savedPrefs?.textSize ?? 'm');
  const [lineSpacing, setLineSpacing] = useState<PrintLineSpacing>(savedPrefs?.lineSpacing ?? 'normal');
  // sélection à la séance : par défaut, les nouveautés (ou tout si aucune nouveauté)
  const [selectedDates, setSelectedDates] = useState<Set<string>>(
    () => new Set(newDates.length > 0 ? newDates : allDates)
  );
  const printedSet = React.useMemo(() => new Set(printedDates), [printedDates]);
  const openedClass = React.useRef<string | null>(null);

  // à chaque ouverture : resynchronise le mode recommandé, la sélection de
  // séances et les préférences de mise en page mémorisées pour cette classe.
  React.useEffect(() => {
    if (!isOpen) { openedClass.current = null; return; }
    if (openedClass.current === classId) return;
    openedClass.current = classId;
    setMode(recommendNew ? 'new' : 'all');
    setSelectedDates(new Set(newDates.length > 0 ? newDates : allDates));
    if (savedPrefs) {
      setPageNumbers(savedPrefs.pageNumbers);
      setColorContent(savedPrefs.colorContent ?? false);
      setHeaderMode(savedPrefs.headerMode ?? 'first');
      setTextSize(savedPrefs.textSize);
      setLineSpacing(savedPrefs.lineSpacing);
    } else {
      // Évite de réutiliser silencieusement les préférences d'une autre
      // classe lorsque celle-ci n'a encore aucune préférence enregistrée.
      setPageNumbers(true);
      setColorContent(false);
      setHeaderMode('first');
      setTextSize('m');
      setLineSpacing('normal');
    }
  }, [classId, allDates, isOpen, newDates, recommendNew, savedPrefs]);

  React.useEffect(() => {
    if (!isOpen) return;
    const available = new Set(allDates);
    setSelectedDates(previous => {
      const valid = new Set([...previous].filter(date => available.has(date)));
      return valid.size === previous.size ? previous : valid;
    });
    if (newDates.length === 0) setMode(previous => previous === 'new' ? 'all' : previous);
  }, [allDates, isOpen, newDates.length]);

  const printModes: Array<{
    value: PrintMode;
    label: string;
    title: string;
    subtitle: string;
    badge?: string;
    disabled?: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    // Le mode « nouveautés » n'a de sens que si l'historique est consultable.
    ...(historyKnown ? [{
      value: 'new' as PrintMode,
      label: t('print.modeNew'),
      title: t('print.newOnly'),
      subtitle: newDates.length > 0
        ? t(newDates.length === 1 ? 'print.newSubtitleOne' : 'print.newSubtitleMany', { count: number.format(newDates.length) })
        : t(totalDates === 0 ? 'print.noDates' : 'print.noNew'),
      badge: recommendNew ? t('print.recommended') : undefined,
      disabled: newDates.length === 0,
      icon: CalendarCheck,
    }] : []),
    {
      value: 'all',
      label: t('print.modeAll'),
      title: t('print.fullDocument'),
      subtitle: t('print.fullSubtitle'),
      icon: FileText,
    },
    {
      value: 'custom',
      label: t('print.modeCustom'),
      title: t('print.customTitle'),
      subtitle: t('print.customSubtitle'),
      disabled: allDates.length === 0,
      icon: CalendarDays,
    },
  ];
  const activeMode = printModes.find(item => item.value === mode) ?? printModes[historyKnown ? 1 : 0];
  const selectionCount = mode === 'new' ? newDates.length : mode === 'custom' ? selectedDates.size : null;
  const amountLabel = selectionCount === null ? t('print.complete') : sessionCountLabel(selectionCount);
  const cannotPrint = isPrinting || (mode === 'custom' && selectedDates.size === 0) || (mode === 'new' && newDates.length === 0);
  // Une seule phrase utile au pied : ce que le moteur fera pour CE choix.
  const engineNote = mode === 'all'
    ? t('print.engineFull')
    : pageNumbers ? t('print.engineContinuous') : t('print.balanceHint');
  const lastPrintedDay = lastPrintedAt ? formatDateDDMMYYYY(lastPrintedAt.slice(0, 10)) : null;
  const lastPrintedLabel = !historyKnown ? null
    : lastPrintedDay ? t('print.lastPrinted', { date: lastPrintedDay }) : t('print.neverPrinted');

  return (
    <Modal
      isOpen={isOpen}
      blockDismiss={isPrinting}
      onClose={onClose}
      title={
        <div className="print-modal-title">
          <span className="print-modal-icon"><Printer className="h-4 w-4" /></span>
          <span className="min-w-0">
            <span className="block text-sm sm:text-base font-semibold tracking-tight text-foreground">{t('print.title')}</span>
            {lastPrintedLabel && <span className="print-modal-subtitle">{lastPrintedLabel}</span>}
          </span>
        </div>
      }
      maxWidth="2xl"
      className="print-settings-modal sm:max-w-xl sm:rounded-2xl"
      headerClassName="border-b border-border/40 bg-background px-4 py-3 sm:px-5"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="border-t border-border/40 bg-background px-4 py-3 sm:px-5"
      footer={
        <div className="print-footer-actions">
          <p className="print-engine-note">{engineNote}</p>
          <Button
            type="button"
            disabled={cannotPrint}
            onClick={() => onPrint(mode, { pageNumbers, colorContent, headerMode, textSize, lineSpacing }, mode === 'custom' ? Array.from(selectedDates) : undefined)}
            className="print-cta"
          >
            <Printer aria-hidden="true" />
            <span>{isPrinting ? t('print.preparing') : <>{t('print.print')} · {amountLabel}</>}</span>
          </Button>
        </div>
      }
    >
      <fieldset disabled={isPrinting} aria-label={t('print.title')} aria-busy={isPrinting} className="min-w-0">
        {isPrinting && <PrintProgress label={amountLabel} />}

        {!historyKnown && <p className="print-history-note">{t('print.historyUnavailable')}</p>}

        <PrintGroup label={t('print.groupContent')}>
          <Segmented<PrintMode>
            value={mode}
            onChange={setMode}
            ariaLabel={t('print.typeAria')}
            className={`print-mode-segments grid w-full ${historyKnown ? 'grid-cols-3' : 'grid-cols-2'}`}
            options={printModes.map(item => ({
              value: item.value,
              disabled: item.disabled || isPrinting,
              label: <span className="flex min-w-0 items-center justify-center gap-1.5"><item.icon className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden /><span className="truncate">{item.label}</span></span>,
            }))}
          />
          <div className="print-mode-summary" aria-live="polite">
            <p className="print-mode-title">
              {activeMode.title}
              {activeMode.badge && <span className="print-recommended">{activeMode.badge}</span>}
            </p>
            <p className="print-mode-subtitle">{activeMode.subtitle}</p>
          </div>
          {mode === 'new' && newDates.length > 0 && <NewDatesPreview dates={newDates} format={number.format} />}
          {mode === 'custom' && allDates.length > 0 && (
            <PrintSessionPicker
              allDates={allDates}
              newDates={newDates}
              selected={selectedDates}
              printedSet={printedSet}
              historyKnown={historyKnown}
              format={number.format}
              onChange={setSelectedDates}
            />
          )}
        </PrintGroup>

        <PrintGroup label={t('print.groupLayout')}>
          <div className="print-settings-list">
            <PrintSettingRow label={t('print.textSize')} control={
              <Segmented<PrintTextSize> value={textSize} ariaLabel={t('print.textSize')} onChange={setTextSize} options={[
                { value: 's', label: t('print.small') },
                { value: 'm', label: t('print.normal') },
                { value: 'l', label: t('print.large') },
              ]} />
            } />
            <PrintSettingRow label={t('print.lineSpacing')} hint={t('print.spacingHint')} control={
              <Segmented<PrintLineSpacing> value={lineSpacing} ariaLabel={t('print.lineSpacing')} onChange={setLineSpacing} options={[
                { value: 'compact', label: t('print.compact') },
                { value: 'normal', label: t('print.normal') },
                { value: 'aere', label: t('print.airy') },
              ]} />
            } />
            <PrintSettingRow label={t('print.header')} control={
              <Segmented<PrintHeaderMode> value={headerMode} ariaLabel={t('print.header')} onChange={setHeaderMode} options={[
                { value: 'first', label: t('print.firstPage') },
                { value: 'all', label: t('print.allPages') },
                { value: 'none', label: t('print.noHeader') },
              ]} />
            } />
            <DescriptionVisibilityControl
              context="print"
              inline
              mode={config.printDescriptionMode ?? 'all'}
              types={config.printDescriptionTypes ?? []}
              onChange={next => onConfigChange({ printDescriptionMode: next.mode, printDescriptionTypes: next.types })}
              className="print-setting-block"
            />
            <PrintSettingRow as="label" label={t('print.pageNumbers')} hint={t('print.pageNumbersHint')} control={
              <Switch checked={pageNumbers} disabled={isPrinting} aria-label={t('print.pageNumbers')} onCheckedChange={setPageNumbers} className="print-option-switch" />
            } />
            <PrintSettingRow as="label" label={t('print.colorContent')} hint={t('print.colorContentHint')} control={
              <Switch checked={colorContent} disabled={isPrinting} aria-label={t('print.colorContent')} onCheckedChange={setColorContent} className="print-option-switch" />
            } />
          </div>
        </PrintGroup>
      </fieldset>
    </Modal>
  );
};
