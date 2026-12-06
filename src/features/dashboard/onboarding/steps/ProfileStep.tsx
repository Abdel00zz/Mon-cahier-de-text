import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BookOpen, Check, GraduationCap, School } from '@/components/ui/icons';
import { ONBOARDING_CYCLES } from '../content';
import type { Cycle } from '@/types';
import type { OnboardingCopy } from '../types';

interface ProfileStepProps {
  teacherName: string;
  establishmentName: string;
  cycles: Cycle[];
  copy: OnboardingCopy;
  onTeacherNameChange: (name: string) => void;
  onEstablishmentChange: (name: string) => void;
  onCyclesChange: (cycles: Cycle[]) => void;
}

export const ProfileStep = memo<ProfileStepProps>(
  ({
    teacherName,
    establishmentName,
    cycles,
    copy,
    onTeacherNameChange,
    onEstablishmentChange,
    onCyclesChange,
  }) => (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))] dark:text-[hsl(var(--muted-foreground))]">
        {copy.cycleSelectionHint}
      </p>
      <div
        className="grid gap-3.5 sm:grid-cols-3"
        role="group"
        aria-label={copy.teachingCycle}
      >
        {ONBOARDING_CYCLES.map(({ key }) => {
          const isSelected = cycles.includes(key);
          const Icon = key === 'college' ? School : key === 'lycee' ? BookOpen : GraduationCap;
          return (
            <Button
              key={key}
              type="button"
              variant={isSelected ? 'secondary' : 'outline'}
              aria-pressed={isSelected}
              onClick={() =>
                onCyclesChange(
                  isSelected
                    ? cycles.filter((c) => c !== key)
                    : [...cycles, key],
                )
              }
              className={`onboarding-cycle-card keep-choice group relative flex h-auto flex-col items-start justify-start gap-2.5 whitespace-normal rounded-2xl border p-4 text-start transition-all duration-200 active:scale-[0.98] motion-reduce:active:scale-100 cursor-pointer ${
                isSelected
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/60'
              }`}
            >
              <span className="onboarding-cycle-symbol inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/50 text-foreground"><Icon size={20} /></span>
              <span className="onboarding-cycle-copy block w-full">
                <span className="block text-sm font-bold text-foreground sm:text-base leading-snug">
                  {copy.cycleLabels[key]}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                  {copy.cycleDescriptions[key]}
                </span>
              </span>
              {isSelected && (
                <span className="onboarding-cycle-check absolute end-3 top-3 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
                  <Check size={14} />
                </span>
              )}
            </Button>
          );
        })}
      </div>
      <details className="keep-surface p-4">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
          {copy.personalDetails}{' '}
          <span className="text-xs font-normal text-[hsl(var(--muted-foreground))] dark:text-[hsl(var(--muted-foreground))]">
            · {copy.optional}
          </span>
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="onboarding-teacher-name"
              className="mb-2 block text-sm"
            >
              {copy.fullName}
            </label>
            <Input
              id="onboarding-teacher-name"
              value={teacherName}
              onChange={(e) => onTeacherNameChange(e.target.value)}
              placeholder={copy.fullNamePlaceholder}
              autoComplete="name"
              className="h-11 rounded-lg bg-transparent text-base"
            />
          </div>
          <div>
            <label
              htmlFor="onboarding-establishment"
              className="mb-2 block text-sm"
            >
              {copy.establishment}
            </label>
            <Input
              id="onboarding-establishment"
              value={establishmentName}
              onChange={(e) => onEstablishmentChange(e.target.value)}
              placeholder={copy.establishmentPlaceholder}
              autoComplete="organization"
              className="h-11 rounded-lg bg-transparent text-base"
            />
          </div>
        </div>
      </details>
    </div>
  ),
);
ProfileStep.displayName = 'ProfileStep';
