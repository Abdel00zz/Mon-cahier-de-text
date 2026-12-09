import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LocaleProvider } from '../../../src/i18n/LocaleProvider';
import { PrintView } from '../../../src/features/editor/PrintView';
import { PrintModal, type PrintOptions, type PrintMode } from '../../../src/features/editor/modals/PrintModal';
import { MainTable } from '../../../src/features/editor/MainTable';
import { buildLessonRows } from '../../../src/domain/notebook/lessonRows';
import { collectSessionDates, createPrintSelection } from '../../../src/infrastructure/printing/printMeta';
import { preparePrintContent, printDocument } from '../../../src/infrastructure/printing/printUtils';
import type { AppConfig, ClassInfo, LessonsData } from '../../../src/types';
import '../../../src/styles/index.css';
const ar = new URLSearchParams(location.search).has('ar');
const long = new URLSearchParams(location.search).has('long');
// `?n=12` : nombre d'applications du dernier jour, pour éprouver chaque remplissage de page.
const count = Number(new URLSearchParams(location.search).get('n')) || (long ? 24 : 2);
// `?d=15` : autant de séances datées distinctes, comme un vrai trimestre.
const sessions = Number(new URLSearchParams(location.search).get('d')) || 0;
const day = (index: number) => new Date(Date.UTC(2026, 9, 1 + index)).toISOString().slice(0, 10);
// Variante « direction » : l'historique d'impression n'est pas consultable.
const adminMode = new URLSearchParams(location.search).has('admin');
const classInfo = { id: 'print-review', name: ar ? 'الثانية بكالوريا علوم فيزيائية 1' : '2ème Bac Sciences Physiques 1', subject: ar ? 'الرياضيات' : 'Mathématiques', teacherName: ar ? 'أستاذ تجريبي' : 'Enseignant de démonstration' } as ClassInfo;
const listDescription = ar ? String.raw`دراسة الاستمرارية باستعمال النهايات.
\begin{enumerate}
\item شرط أول مع صيغة طويلة $f(x)=\frac{x^5+3x^4+2x^3+4x^2+6x+1}{x^4+7x^3+5x^2+8x+9}+\frac{x^3+2x^2+5x+7}{x^2+4x+3}$ ثم تكملة السطر.
تتمة شرح البند الأول في سطر جديد.
\item شرط ثانٍ مع صيغة مستقلة $$\sum_{k=1}^{n}\frac{(k+1)^2}{k^2+1}+\sum_{k=1}^{n}\frac{(k+2)^2}{k^2+2}+\sum_{k=1}^{n}\frac{(k+3)^2}{k^2+3}$$
\item $$\int_0^1\frac{x^2+1}{x+1}\,dx$$
\end{enumerate}
1. بند مكتوب يدويًا مع الصيغة $a+b+c+d+e+f+g+h+i+j+k+l+m+n$
2. البند الثاني للمقارنة.` : String.raw`Étude de la continuité à partir des limites.
\begin{enumerate}
\item Première condition et formule longue $f(x)=\frac{x^5+3x^4+2x^3+4x^2+6x+1}{x^4+7x^3+5x^2+8x+9}+\frac{x^3+2x^2+5x+7}{x^2+4x+3}$ puis la suite du texte.
Continuation de la première condition sur une autre ligne.
\item Seconde condition avec une formule isolée $$\sum_{k=1}^{n}\frac{(k+1)^2}{k^2+1}+\sum_{k=1}^{n}\frac{(k+2)^2}{k^2+2}+\sum_{k=1}^{n}\frac{(k+3)^2}{k^2+3}$$
\item $$\int_0^1\frac{x^2+1}{x+1}\,dx$$
\end{enumerate}
1. Item saisi au clavier avec la formule $a+b+c+d+e+f+g+h+i+j+k+l+m+n$
2. Deuxième item pour comparer.`;
const source: LessonsData = [{ type: 'chapter', title: ar ? 'الدوال العددية — الاستمرارية' : 'Fonctions numériques — Continuité', items: [
 { type: 'définition', title: ar ? 'الاستمرارية' : 'Continuité en un point', description: '$\\displaystyle \\lim_{x\\to a} f(x)=f(a)$', date: '2026-09-21' },
 { type: 'définition', title: ar ? 'الدوال المتصلة' : 'Fonctions continues', description: listDescription, date: '2026-09-22' },
 { type: 'free', title: ar ? 'ملاحظة الأستاذ' : 'Note du professeur', description: '$\\int_0^1 x^2\\,dx=\\frac{1}{3}$', date: '2026-09-23', remark: ar ? 'عمل مكتمل' : 'Travail terminé' },
 ...Array.from({length:count},(_,i)=>({type:'exercice' as const,title:(ar?'تطبيق ':'Application ')+(i+1),description:'$f(x)=x^2+2x+1=(x+1)^2$',date:'2026-09-23'})),
]}, ...(sessions ? [{ type: 'chapter' as const, title: ar ? 'المتتاليات العددية' : 'Suites numériques', items: Array.from({ length: sessions }, (_, i) => [
 { type: 'activité' as const, title: (ar ? 'نشاط ' : 'Activité ') + (i + 1), description: '$u_{n+1}=\\frac{1}{2}u_n+3$ ; ' + (ar ? 'دراسة الرتابة والتقارب.' : 'étude de la monotonie et de la convergence.'), date: day(i) },
 { type: 'exercice' as const, title: (ar ? 'تمرين ' : 'Exercice ') + (i + 1), description: '$\\lim_{n\\to+\\infty} u_n = 6$', date: day(i), ...(i % 3 === 0 ? { remark: ar ? 'تصحيح جماعي' : 'Correction collective' } : {}) },
]).flat() }] : [])];
function Preview() {
 const [data]=useState(source);
 const [config,setConfig]=useState({printDescriptionMode:'all',establishmentName:ar?'مؤسسة تجريبية':'Établissement de démonstration',schoolYearStart:'2026-09-07'} as AppConfig);
 const [open,setOpen]=useState(false);
 const [options,setOptions]=useState<PrintOptions>({pageNumbers:true,headerMode:'first',textSize:'m',lineSpacing:'normal'});
 const [selection,setSelection]=useState(data);
 const [status,setStatus]=useState('');
 const allDates=useMemo(()=>collectSessionDates(data),[data]);
 const newDates=useMemo(()=>allDates.filter(d=>d!=='2026-09-21'),[allDates]);
 async function prepare(mode:PrintMode,opts:PrintOptions,dates?:string[]) {
  flushSync(()=>{setOptions(opts);setSelection(mode==='all'?data:createPrintSelection(data,mode==='new'?newDates:dates??[]));setOpen(false);setStatus('Préparation');});
  try { await preparePrintContent(document.querySelector<HTMLElement>('.print-preview')!); setStatus('Prêt — polices et formules vérifiées'); } catch(e) {setStatus(String(e));}
 }
 return <LocaleProvider locale={ar?'ar':'fr'}>
  <div className="print-hidden mx-auto max-w-5xl p-5 space-y-4"><h1>Impression — données de démonstration</h1>
   <nav className="flex flex-wrap gap-4"><a href="?">Français</a><a href="?ar">العربية</a><a href="?long">Séance longue</a><a href="?admin">Vue direction</a><a href="?admin&ar">Direction · arabe</a><button onClick={()=>setOpen(true)}>Réglages d’impression</button><button onClick={()=>void prepare('all',options)}>Préparer le document</button><button onClick={()=>void printDocument()}>Ouvrir l’impression système</button></nav><p role="status">{status}</p>
   <MainTable lessonsData={data} visibleRows={buildLessonRows(data)} contentDirection={ar?'rtl':'ltr'} showDescriptions selectedKeys={new Set()} newlyAddedIds={[]} onClearSearch={()=>{}} onToggleSelect={()=>{}} onOpenContentEditor={()=>{}} onOpenAddContentModal={()=>{}}/>
  </div>
  <div className="mx-auto w-fit max-w-full overflow-auto bg-stone-200 p-5 print:p-0 print:overflow-visible print:bg-white"><PrintView preview lessonsData={selection} classInfo={classInfo} config={config} contentDirection={ar?'rtl':'ltr'} newlyAddedIds={[]} {...options}/></div>
  <PrintModal classId={classInfo.id} isOpen={open} onClose={()=>setOpen(false)} totalDates={allDates.length} allDates={allDates} newDates={adminMode?allDates:newDates} printedDates={adminMode?[]:['2026-09-21']} lastPrintedAt={adminMode?null:'2026-09-21T10:00:00Z'} historyKnown={!adminMode} savedPrefs={options} config={config} onConfigChange={patch=>setConfig(c=>({...c,...patch}))} onPrint={(mode,opts,dates)=>void prepare(mode,opts,dates)}/>
 </LocaleProvider>;
}
if (import.meta.env.DEV) {
 const root = createRoot(document.getElementById('root')!);
 root.render(<Preview />);
 import.meta.hot?.dispose(() => root.unmount());
}
