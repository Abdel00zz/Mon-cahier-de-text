import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { PrintView } from '@/features/editor/PrintView';
import { PrintModal, type PrintMode, type PrintOptions } from '@/features/editor/modals/PrintModal';
import { MainTable } from '@/features/editor/MainTable';
import { buildLessonRows } from '@/domain/notebook/lessonRows';
import { collectSessionDates, createPrintSelection } from '@/infrastructure/printing/printMeta';
import { preparePrintContent, printDocument } from '@/infrastructure/printing/printUtils';
import type { AppConfig, AppLocale, ClassInfo, LessonsData } from '@/types';

export function PrintSheetView({ locale, params }: { locale: AppLocale; params: URLSearchParams }) {
  const ar = locale === 'ar' || params.has('ar');
  const count = Number(params.get('n')) || (params.has('long') ? 24 : 2);
  const adminMode = params.has('admin');
  const classInfo: ClassInfo = {
    id: 'print-review',
    name: ar ? 'الثانية بكالوريا علوم فيزيائية 1' : '2ème Bac Sciences Physiques 1',
    subject: ar ? 'الرياضيات' : 'Mathématiques',
    teacherName: ar ? 'أستاذ تجريبي' : 'Enseignant de démonstration',
    color: 'indigo',
    createdAt: '2026-09-01T08:00:00Z',
  };
  const source: LessonsData = useMemo(() => [{
    type: 'chapter',
    title: ar ? 'الدوال العددية — الاستمرارية' : 'Fonctions numériques — Continuité',
    items: [
      { type: 'définition', title: ar ? 'الاستمرارية' : 'Continuité en un point', description: '$\\displaystyle \\lim_{x\\to a} f(x)=f(a)$', date: '2026-09-21' },
      { type: 'free', title: ar ? 'ملاحظة الأستاذ' : 'Note du professeur', description: '$\\int_0^1 x^2\\,dx=\\frac{1}{3}$', date: '2026-09-23', remark: ar ? 'عمل مكتمل' : 'Travail terminé' },
      ...Array.from({ length: count }, (_, i) => ({ type: 'exercice' as const, title: (ar ? 'تطبيق ' : 'Application ') + (i + 1), description: '$f(x)=x^2+2x+1=(x+1)^2$', date: '2026-09-23' })),
    ],
  }], [ar, count]);

  const [config, setConfig] = useState<AppConfig>({
    printDescriptionMode: 'all',
    establishmentName: ar ? 'مؤسسة تجريبية' : 'Établissement de démonstration',
    defaultTeacherName: classInfo.teacherName ?? '',
    printShowDescriptions: true,
    schoolYearStart: '2026-09-07',
  });
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<PrintOptions>({ pageNumbers: true, headerMode: 'first', textSize: 'm', lineSpacing: 'normal' });
  const [selection, setSelection] = useState(source);
  const [status, setStatus] = useState('');
  const allDates = useMemo(() => collectSessionDates(source), [source]);
  const newDates = useMemo(() => allDates.filter(d => d !== '2026-09-21'), [allDates]);

  async function prepare(mode: PrintMode, opts: PrintOptions, dates?: string[]) {
    flushSync(() => {
      setOptions(opts);
      setSelection(mode === 'all' ? source : createPrintSelection(source, mode === 'new' ? newDates : dates ?? []));
      setOpen(false);
      setStatus('Préparation');
    });
    try {
      await preparePrintContent(document.querySelector<HTMLElement>('.print-preview')!);
      setStatus('Prêt — polices et formules vérifiées');
    } catch (error) {
      setStatus(String(error));
    }
  }

  return (
    <>
      <div className="print-hidden mx-auto max-w-5xl p-5 space-y-4">
        <h1 className="text-lg font-semibold">Impression — données de démonstration</h1>
        <nav className="flex flex-wrap gap-3 text-sm">
          <button className="rounded-lg border px-3 py-1.5" onClick={() => setOpen(true)}>Réglages d’impression</button>
          <button className="rounded-lg border px-3 py-1.5" onClick={() => void prepare('all', options)}>Préparer le document</button>
          <button className="rounded-lg border px-3 py-1.5" onClick={() => void printDocument()}>Ouvrir l’impression système</button>
        </nav>
        <p role="status">{status}</p>
        <MainTable lessonsData={source} visibleRows={buildLessonRows(source)} contentDirection={ar ? 'rtl' : 'ltr'} showDescriptions selectedKeys={new Set()} newlyAddedIds={[]} onClearSearch={() => {}} onToggleSelect={() => {}} onOpenContentEditor={() => {}} onOpenAddContentModal={() => {}} />
      </div>
      <div className="mx-auto w-fit max-w-full overflow-auto bg-stone-200 p-5 print:p-0 print:overflow-visible print:bg-white">
        <PrintView preview lessonsData={selection} classInfo={classInfo} config={config} contentDirection={ar ? 'rtl' : 'ltr'} newlyAddedIds={[]} {...options} />
      </div>
      <PrintModal classId={classInfo.id} isOpen={open} onClose={() => setOpen(false)} totalDates={allDates.length} allDates={allDates} newDates={adminMode ? allDates : newDates} printedDates={adminMode ? [] : ['2026-09-21']} lastPrintedAt={adminMode ? null : '2026-09-21T10:00:00Z'} historyKnown={!adminMode} savedPrefs={options} config={config} onConfigChange={patch => setConfig(c => ({ ...c, ...patch }))} onPrint={(mode, opts, dates) => void prepare(mode, opts, dates)} />
    </>
  );
}
