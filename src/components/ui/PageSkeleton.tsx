import React from 'react';
import { range } from 'es-toolkit';
import { useLocale } from '@/i18n/LocaleProvider';
import { Skeleton } from './skeleton';
import { LoadingSpinner } from './LoadingSpinner';
import { LoadingHint } from './LoadingHint';
import type { BootstrapProgress, BootstrapStep } from '@/domain/sync/bootstrapProgress';
import './page-loading.css';

/**
 * Indicateur de navigation : le spinner, puis un mot d'attente discret qui n'apparaît qu'après un court délai ;
 * les lecteurs d'écran reçoivent un état « Chargement… » unique.
 */
export const PageTransitionLoader: React.FC<{ overlay?: boolean }> = ({ overlay = false }) => {
  const { isRtl, t } = useLocale();
  return <div
    role="status"
    aria-live="polite"
    dir={isRtl ? 'rtl' : 'ltr'}
    className={`page-transition-loader bg-background text-foreground${overlay ? ' page-transition-loader--overlay' : ''}`}
  >
    <div className="page-transition-loader__content">
      <LoadingSpinner />
      <LoadingHint />
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  </div>;
};

interface AppBootSkeletonProps {
  /** Progression réelle du premier chargement depuis le cloud. */
  progress?: BootstrapProgress;
}

/** Libellés des étapes : clés littérales, jamais construites par concaténation. */
const STEP_LABELS: Record<BootstrapStep, string> = {
  timetable: 'boot.progress.timetable',
  classes: 'boot.progress.classes',
};

/**
 * Écran d'ouverture : affiché uniquement pendant la résolution initiale de
 * session ou la reconstruction cloud d'un espace local encore vide.
 */
export const AppBootSkeleton: React.FC<AppBootSkeletonProps> = ({ progress }) => {
  const { isRtl, t } = useLocale();

  const showsProgress = progress !== undefined;
  const stepLabel = progress && !progress.complete ? t(STEP_LABELS[progress.steps[progress.index]]) : '';

  return (
    <div
      className="app-boot-skeleton relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-6 py-[max(2rem,env(safe-area-inset-top))] text-foreground"
      role="status"
      aria-live="polite"
      aria-label={t('boot.teacher.ariaLabel')}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <section className="relative w-full max-w-xs text-center sm:max-w-sm">
        <div className="mx-auto flex h-20 w-20 items-center justify-center">
          <LoadingSpinner />
        </div>
        <p className="app-boot-skeleton__title mt-4 text-sm font-semibold leading-relaxed text-foreground">
          {t('boot.workspace.title')}
        </p>
        <LoadingHint />
        {showsProgress && (
          <span className="sr-only">
            {t('boot.progress.ariaLabel', { percent: progress.percent })}
            {' · '}
            {progress.complete ? t('boot.progress.done') : stepLabel}
          </span>
        )}
      </section>
    </div>
  );
};

export const EditorSkeleton: React.FC<{ className?: string }> = ({ className }) => {
  const { t } = useLocale();
  return (
    <div className="min-h-dvh bg-background px-3 py-3 sm:px-5 lg:px-8" role="status" aria-live="polite" aria-label={t('boot.teacher.notebooks')}>
      <div className="mx-auto flex min-h-[calc(100dvh-1.5rem)] max-w-screen-2xl flex-col">
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-1.5 h-3 w-32" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20 rounded-md" />
            <Skeleton className="h-8 w-8 rounded-md" />
          </div>
        </div>
        <div className="flex-1 overflow-hidden border border-border/70 bg-card">
          <div className="hidden border-b border-border/70 bg-muted/30 md:flex">
            <Skeleton className="m-3 h-3.5 w-[13%]" />
            <Skeleton className="m-3 h-3.5 flex-1" />
            <Skeleton className="m-3 h-3.5 w-[18%]" />
          </div>
          {range(8).map(index => (
            <div key={index} className="flex border-b border-border/40 last:border-b-0">
              <div className="w-[17%] border-r border-border/40 px-2 py-3 sm:w-[13%]">
                <Skeleton className="mx-auto h-6 w-14" />
              </div>
              <div className="flex-1 border-r border-border/40 px-4 py-3">
                <Skeleton className={`h-4 ${index % 3 === 0 ? 'w-1/2' : 'w-4/5'}`} />
                {index % 3 === 1 && <Skeleton className="mt-2 h-3.5 w-2/3" />}
              </div>
              <div className="hidden w-[18%] px-3 py-3 md:block">
                <Skeleton className="h-3.5 w-3/4" />
              </div>
            </div>
          ))}
        </div>
        {className && <span className="sr-only">{className}</span>}
      </div>
    </div>
  );
};
