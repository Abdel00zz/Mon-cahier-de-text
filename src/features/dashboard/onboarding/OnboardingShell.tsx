import { useEffect, useRef, type ReactNode } from 'react';
import { Check, Loader2, Sun, Moon, Laptop } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ThemeMode } from '@/types';
import type { ModalLang, OnboardingCopy, OnboardingStep } from './types';
import { ONBOARDING_TOTAL_STEPS } from './types';
import { ClassroomWelcomeIllustration, SubjectsLibraryIllustration, TeachingCyclesIllustration, SchedulePlanningIllustration } from '@/components/ui/DynamicIllustration';
import '../../auth/authMotion.css';

const STEP_ILLUSTRATIONS = [TeachingCyclesIllustration, SubjectsLibraryIllustration, ClassroomWelcomeIllustration, SchedulePlanningIllustration];

interface OnboardingShellProps {
  lang: ModalLang;
  step: OnboardingStep;
  title: string;
  copy: OnboardingCopy;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  onLanguageChange: (lang: ModalLang) => void;
  canContinue: boolean;
  finishing: boolean;
  primaryLabel: string;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  children: ReactNode;
}

/** Same surfaces, type scale and quiet states as the class dashboard. */
export function OnboardingShell({
  lang,
  step,
  title,
  copy,
  theme,
  onThemeChange,
  onLanguageChange,
  canContinue,
  finishing,
  primaryLabel,
  onBack,
  onNext,
  onSkip,
  children,
}: OnboardingShellProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rtl = lang === 'ar';
  const StepIllustration = STEP_ILLUSTRATIONS[step - 1];
  const stepLabels = rtl
    ? ['السلك', 'المواد', 'الأقسام', 'الحصص']
    : ['Cycles', 'Matières', 'Classes', 'Horaires'];
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'nearest' });
  }, [step]);

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      className="onboarding-keep onboarding-artisan-shell onboarding-studio flex min-h-dvh flex-col bg-background text-foreground"
    >
      <header className="onboarding-artisan-header sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <img
              src="/icons/icon-192.png"
              width="36"
              height="36"
              alt=""
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-contain shadow-2xs"
            />
            <span className="text-sm font-bold tracking-tight truncate">{copy.brand}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div
              className="flex items-center rounded-md bg-muted p-1"
              role="radiogroup"
              aria-label={copy.sectionLanguage}
            >
              {(['fr', 'ar'] as const).map((value) => {
                const active = value === lang;
                return (
                  <Button
                    key={value}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    role="radio"
                    aria-checked={active}
                    lang={value}
                    disabled={finishing}
                    onClick={() => onLanguageChange(value)}
                    className={cn(
                      'relative z-10',
                      active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                    )}
                  >
                    {value === 'fr' ? 'FR' : 'العربية'}
                  </Button>
                );
              })}
            </div>

            <div
              className="flex items-center rounded-md bg-muted p-1"
              role="radiogroup"
              aria-label={rtl ? 'المظهر' : 'Thème'}
            >
              {(['light', 'dark', 'system'] as const).map((mode) => {
                const active = theme === mode;
                const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Laptop;
                const label = mode === 'light' ? (rtl ? 'فاتح' : 'Clair') : mode === 'dark' ? (rtl ? 'داكن' : 'Sombre') : (rtl ? 'النظام' : 'Système');
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    role="radio"
                    aria-checked={active}
                    disabled={finishing}
                    onClick={() => onThemeChange(mode)}
                    title={label}
                    aria-label={label}
                    className={cn(
                      active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                    )}
                  >
                    <Icon size={15} />
                    <span className="hidden md:inline">{label}</span>
                  </Button>
                );
              })}
            </div>
          </div>
        </div>
      </header>
      <main
        className={
          'onboarding-layout mx-auto flex w-full flex-1 gap-8 px-3 py-3.5 sm:px-6 sm:py-8 ' +
          (step === 4 ? 'max-w-6xl' : 'max-w-5xl')
        }
      >
        <aside className="onboarding-rail hidden lg:flex" aria-label={rtl ? 'ملخص الإعداد' : 'Résumé de la configuration'}>
          <div className="onboarding-rail-inner">
            <span className="onboarding-rail-kicker">{rtl ? 'مساحة هادئة للبدء' : 'Un départ sans friction'}</span>
            <h2>{rtl ? 'نرتّب مساحتك التعليمية معاً.' : 'On organise votre espace pédagogique, ensemble.'}</h2>
            <p>{rtl ? 'كل اختيار هنا يبقى قابلاً للتعديل لاحقاً.' : 'Chaque choix reste modifiable plus tard, sans rien perdre.'}</p>
            <div className="onboarding-rail-list" aria-label={rtl ? 'مزايا الإعداد' : 'Bénéfices de la configuration'}>
              <span><b>01</b>{rtl ? 'إعداد واضح' : 'Un cadre clair'}</span>
              <span><b>02</b>{rtl ? 'أقسام جاهزة' : 'Des classes prêtes'}</span>
              <span><b>03</b>{rtl ? 'مزامنة آمنة' : 'Une synchronisation sûre'}</span>
            </div>
          </div>
        </aside>
        <section className="onboarding-workspace min-w-0 flex-1">
        <div className="onboarding-progress-caption flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span className="font-medium">{copy.step(step, ONBOARDING_TOTAL_STEPS)}</span>
          <Button type="button" variant="link" size="sm" disabled={finishing} onClick={onSkip} className="text-xs sm:text-sm text-muted-foreground">
            {rtl ? 'الإعداد لاحقاً' : 'Configurer plus tard'}
          </Button>
        </div>
        <ol
          aria-label={copy.step(step, ONBOARDING_TOTAL_STEPS)}
          className="onboarding-stepper grid grid-cols-4 gap-2"
        >
          {stepLabels.map((label, index) => (
            <li
              key={index}
              aria-current={index + 1 === step ? 'step' : undefined}
              data-complete={index + 1 < step || undefined}
              className="onboarding-step"
            >
              <span className="onboarding-step-mark" aria-hidden="true">
                {index + 1 < step ? <Check className="h-4 w-4" /> : (
                  <>
                    <svg className="onboarding-progress-ring" viewBox="0 0 24 24" fill="none">
                      <circle className="onboarding-progress-ring-track" cx="12" cy="12" r="10" />
                      <circle cx="12" cy="12" r="10" pathLength="1" strokeDasharray="1 1"
                        strokeDashoffset={index + 1 === step ? 1 - step / ONBOARDING_TOTAL_STEPS : 1}
                        transform="rotate(-90 12 12)" />
                    </svg>
                    <span className="onboarding-step-number">{index + 1}</span>
                  </>
                )}
              </span>
              <span>{label}</span>
              {index + 1 < step && <span className="sr-only">{rtl ? 'مكتمل' : 'Terminé'}</span>}
            </li>
          ))}
        </ol>
        <div className="onboarding-heading flex items-center justify-between gap-3">
        <div className="min-w-0">
        <p className="onboarding-eyebrow">{rtl ? 'مساحتك التعليمية' : 'Votre espace pédagogique'}</p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 font-serif text-2xl font-bold leading-tight tracking-tight text-foreground outline-none sm:text-3xl lg:text-4xl"
        >
          {title}
        </h1>
        </div>
        <StepIllustration key={step} size={144} className="onboarding-heading-illustration" />
        </div>
        {step === 4 && (
          <p className="mb-5 text-sm leading-relaxed text-[hsl(var(--muted-foreground))] dark:text-[hsl(var(--muted-foreground))]">
            {copy.scheduleOptional}
          </p>
        )}
        <fieldset
          disabled={finishing}
          aria-busy={finishing}
          className="onboarding-step-content min-w-0 w-full"
        >
          {children}
        </fieldset>
        {step !== 3 && (
          <footer className="onboarding-navigation" data-first-step={step === 1 || undefined}>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={step === 1 || finishing}
              onClick={onBack}
              aria-label={copy.back}
              className="w-full sm:w-auto disabled:invisible"
            >
              <span className="onboarding-back-label">{copy.back}</span>
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={!canContinue || finishing}
              onClick={onNext}
              className="w-full sm:w-auto"
            >
              {finishing && (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span>{finishing ? copy.finishing : primaryLabel}</span>
            </Button>
          </footer>
        )}
        </section>
      </main>
    </div>
  );
}
