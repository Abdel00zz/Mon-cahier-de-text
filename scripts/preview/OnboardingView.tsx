import { useState } from 'react';
import { OnboardingPage } from '@/features/dashboard/OnboardingPage';
import { RegistrationOnboarding, type RegistrationOnboardingDraft } from '@/features/auth/RegistrationOnboarding';
import { AnimatedSubmitButton } from '@/components/ui/animated-submit-button';
import { ClassroomWelcomeIllustration, CurriculumImportIllustration, LessonSearchIllustration, ProudTeacherIllustration, SchedulePlanningIllustration, SereneStudyIllustration, SubjectsLibraryIllustration, TeachingCyclesIllustration } from '@/components/ui/DynamicIllustration';
import type { AppConfig, AppLocale, ClassInfo } from '@/types';

const ARTWORK = [
  { label: 'Choisir ses cycles', ar: 'اختيار الأسلاك', Component: TeachingCyclesIllustration },
  { label: 'Choisir ses matières', ar: 'اختيار المواد', Component: SubjectsLibraryIllustration },
  { label: 'Créer sa classe', ar: 'إنشاء القسم', Component: ClassroomWelcomeIllustration },
  { label: 'Organiser sa semaine', ar: 'تنظيم الأسبوع', Component: SchedulePlanningIllustration },
  { label: 'Écrire sa première séance', ar: 'كتابة الحصة الأولى', Component: ProudTeacherIllustration },
  { label: 'Importer son programme', ar: 'استيراد البرنامج', Component: CurriculumImportIllustration },
  { label: 'Tout est à jour', ar: 'كل شيء محيّن', Component: SereneStudyIllustration },
  { label: 'Ajuster sa recherche', ar: 'تعديل البحث', Component: LessonSearchIllustration },
];

export function OnboardingView({ locale, mode: initialMode }: { locale: AppLocale; mode: string | null }) {
  const [mode, setMode] = useState<'configuration' | 'registration' | 'illustrations'>(
    initialMode === 'registration' ? 'registration' : initialMode === 'illustrations' ? 'illustrations' : 'configuration',
  );
  const [config, setConfig] = useState<AppConfig>({
    establishmentName: '', defaultTeacherName: '', printShowDescriptions: true,
    applicationLocale: locale, selectedCycles: [], selectedSubjects: [], theme: 'light',
  });
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [draft, setDraft] = useState<RegistrationOnboardingDraft>({ theme: 'light', selectedCycles: [], selectedSubjects: [], classes: [] });
  const ar = locale === 'ar';

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <nav aria-label="Mode aperçu" className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-xs">
        <button className="min-h-10 rounded-lg border px-3" onClick={() => setMode('configuration')}>Configuration</button>
        <button className="min-h-10 rounded-lg border px-3" onClick={() => setMode('registration')}>Inscription</button>
        <button className="min-h-10 rounded-lg border px-3" onClick={() => setMode('illustrations')}>Illustrations</button>
      </nav>
      {mode === 'registration' && (
        <RegistrationOnboarding locale={locale === 'ar' ? 'ar' : 'fr'} draft={draft} onChange={setDraft} onComplete={() => setMode('illustrations')} />
      )}
      {mode === 'configuration' && (
        <OnboardingPage
          config={config}
          classes={classes}
          onConfigChange={patch => setConfig(c => ({ ...c, ...patch }))}
          onCreateClass={details => {
            const item: ClassInfo = { ...details, id: `preview-${classes.length}`, teacherName: '', color: 'indigo', createdAt: new Date().toISOString() };
            setClasses(current => [...current, item]);
            return item;
          }}
          onDeleteClass={id => setClasses(current => current.filter(item => item.id !== id))}
          onComplete={() => setMode('illustrations')}
          onSkip={() => setMode('illustrations')}
        />
      )}
      {mode === 'illustrations' && (
        <main className="mx-auto max-w-5xl px-4 py-8" dir={ar ? 'rtl' : 'ltr'}>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {ARTWORK.map(({ label, ar: arLabel, Component }) => (
              <figure key={label} className="flex flex-col items-center rounded-2xl border border-border bg-card p-4 text-center">
                <Component size={144} />
                <figcaption className="mt-3 text-sm font-semibold">{ar ? arLabel : label}</figcaption>
              </figure>
            ))}
          </section>
          <div className="mt-6 flex items-center justify-between rounded-2xl border border-border bg-card p-5">
            <span className="text-sm font-medium">{ar ? 'تأكيد الحفظ' : 'Confirmation immédiate'}</span>
            <AnimatedSubmitButton label={ar ? 'حفظ' : 'Enregistrer'} loadingLabel={ar ? 'جارٍ الحفظ…' : 'Enregistrement…'} successLabel={ar ? 'تم الحفظ' : 'Enregistré !'} onAction={() => new Promise<void>(resolve => setTimeout(resolve, 600))} />
          </div>
        </main>
      )}
    </div>
  );
}
