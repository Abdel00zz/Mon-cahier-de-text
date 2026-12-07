import React, { useState } from 'react';
import type { PrintMode, PrintOptions } from './printModalTypes';

const DEFAULT_OPTIONS: Required<PrintOptions> = {
  pageNumbers: true,
  colorContent: false,
  headerMode: 'first',
  textSize: 'm',
  lineSpacing: 'normal',
};

interface PrintModalStateInput {
  classId: string;
  isOpen: boolean;
  newDates: string[];
  allDates: string[];
  savedPrefs?: PrintOptions | null;
  /** « nouveautés » n'est recommandé que si l'historique est consultable. */
  recommendNew: boolean;
}

/**
 * État de la modale d'impression : mode, séances cochées et mise en page.
 * À chaque ouverture pour une classe, tout est resynchronisé : mode
 * recommandé, nouveautés cochées et préférences mémorisées de CETTE classe
 * (jamais celles d'une autre).
 */
export function usePrintModalState({ classId, isOpen, newDates, allDates, savedPrefs, recommendNew }: PrintModalStateInput) {
  const [mode, setMode] = useState<PrintMode>(recommendNew ? 'new' : 'all');
  const [options, setOptions] = useState<Required<PrintOptions>>({ ...DEFAULT_OPTIONS, ...savedPrefs });
  const [selectedDates, setSelectedDates] = useState<Set<string>>(() => new Set(newDates.length > 0 ? newDates : allDates));
  const openedClass = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) { openedClass.current = null; return; }
    if (openedClass.current === classId) return;
    openedClass.current = classId;
    setMode(recommendNew ? 'new' : 'all');
    setSelectedDates(new Set(newDates.length > 0 ? newDates : allDates));
    setOptions({ ...DEFAULT_OPTIONS, ...savedPrefs, colorContent: savedPrefs?.colorContent ?? false, headerMode: savedPrefs?.headerMode ?? 'first' });
  }, [classId, allDates, isOpen, newDates, recommendNew, savedPrefs]);

  // Le cahier change pendant que la modale est ouverte : on retire les
  // séances disparues et on quitte « nouveautés » s'il n'en reste plus.
  React.useEffect(() => {
    if (!isOpen) return;
    const available = new Set(allDates);
    setSelectedDates(previous => {
      const valid = new Set([...previous].filter(date => available.has(date)));
      return valid.size === previous.size ? previous : valid;
    });
    if (newDates.length === 0) setMode(previous => previous === 'new' ? 'all' : previous);
  }, [allDates, isOpen, newDates.length]);

  const setOption = <K extends keyof PrintOptions>(key: K, value: Required<PrintOptions>[K]) =>
    setOptions(current => ({ ...current, [key]: value }));

  return { mode, setMode, options, setOption, selectedDates, setSelectedDates };
}
