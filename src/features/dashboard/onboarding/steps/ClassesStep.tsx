import { memo, useMemo, useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatLocalizedClassDisplayName, CLASS_LEVELS_BY_CYCLE, classLevelGroupsForCycle, formatClassLevelGroupLabel, type ClassLevelGroupKey } from '@/domain/classes/levels/class-levels';
import { formatLocalizedSubjectDisplayName, SUBJECTS } from '@/lib/constants/subjects';
import {
  classNameForLevelAndGroup,
  normalizeGroupNumber,
  sanitizeGroupNumberInput,
} from '@/domain/classes/classGroup';
import { classCyclePolicy } from '../../modals/classCreationFlow';
import type { Cycle } from '@/types';
import { getShortBranchLabel, shortBadgeFor, type ClassesStepProps } from './classesStepModel';
import { defaultSelectionForCycle } from '../../modals/classCreationFlow';





export const ClassesStep = memo<ClassesStepProps>(
  ({
    classes: _classes,
    lang,
    copy,
    teacherCycles = [],
    teacherSubjects = [],
    onCreateClass,
    onRemove: _onRemove,
    onAdvance,
    onBack,
    onSkip,
  }) => {
    const isAr = lang === 'ar';
    // 1. Détermination du cycle sélectionné
    const cyclePolicy = useMemo(() => classCyclePolicy(teacherCycles), [teacherCycles]);
    const availableCyclesList = cyclePolicy.options;
    const [selectedCycle, setSelectedCycle] = useState<Cycle>(
      availableCyclesList[0] || 'lycee'
    );
    useEffect(() => {
      if (availableCyclesList.length > 0 && !availableCyclesList.includes(selectedCycle)) {
        setSelectedCycle(availableCyclesList[0]);
      }
    }, [availableCyclesList, selectedCycle]);
    // 2. Groupes de niveaux & sous-groupes pour le cycle
    const levelGroups = useMemo(
      () => classLevelGroupsForCycle(selectedCycle),
      [selectedCycle]
    );
    const [selectedGroupKey, setSelectedGroupKey] = useState<ClassLevelGroupKey>('common');
    const [selectedLevel, setSelectedLevel] = useState<string>('');
    // Synchronisation intelligente des sélections par défaut selon le cycle
    useEffect(() => {
      const selection = defaultSelectionForCycle(selectedCycle);
      setSelectedGroupKey(selection.groupKey);
      setSelectedLevel(selection.level);
    }, [selectedCycle]);
    // Changement de palier (Tronc commun / 1re Bac / 2e Bac)
    const handleSelectPalier = (key: ClassLevelGroupKey) => {
      setSelectedGroupKey(key);
      const group = levelGroups.find((g) => g.key === key);
      if (group && group.levels.length > 0) {
        setSelectedLevel(group.levels[0]);
      }
    };
    // 3. Groupe (numéro de groupe)
    const [groupInput, setGroupInput] = useState<string>('1');
    // 4. Matière
    const subjectsList = useMemo(() => {
      const filtered = teacherSubjects.filter((s) => s.trim());
      return filtered.length > 0 ? filtered : [SUBJECTS[0]];
    }, [teacherSubjects]);
    const [selectedSubject, setSelectedSubject] = useState<string>(subjectsList[0]);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // Validation du formulaire
    const isFormValid = useMemo(() => {
      return selectedLevel.trim().length > 0 && Boolean(normalizeGroupNumber(groupInput));
    }, [selectedLevel, groupInput]);

    // Nom final en aperçu
    const previewClassName = useMemo(() => {
      const groupNumber = normalizeGroupNumber(groupInput) || '1';
      return classNameForLevelAndGroup(
        formatLocalizedClassDisplayName(selectedLevel, lang),
        groupNumber
      );
    }, [selectedLevel, groupInput, lang]);

    // Création & Avance automatique
    const handleCreateClass = async () => {
      if (!isFormValid || isSubmitting) return;

      setIsSubmitting(true);
      try {
        const groupNumber = normalizeGroupNumber(groupInput) || '1';
        const finalName = classNameForLevelAndGroup(selectedLevel, groupNumber);
        const finalSubject = selectedSubject;
        const finalCycle: Cycle = selectedCycle;

        await onCreateClass({
          name: finalName,
          subject: finalSubject,
          cycle: finalCycle,
        });

        toast.success(copy.classAdded);

        // Transition automatique immédiate vers l'étape suivante (Emploi du temps)
        if (onAdvance) {
          onAdvance();
        }
      } catch {
        toast.error(isAr ? 'حدث خطأ أثناء إضافة القسم' : 'Erreur lors de l’ajout de la classe');
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <div className="w-full space-y-4">
        {/* Première classe, selon les cycles et matières sélectionnés. */}
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-card p-4 shadow-xs transition-all dark:border-[hsl(var(--border))] dark:bg-card sm:p-7 md:p-8">
          {/* Barre supérieure : Titre épuré sans bouton 'تسمية حرة' */}
          <div className="mb-4 flex items-center gap-2.5 sm:mb-6">
            <span className="flex h-2.5 w-2.5 rounded-full bg-[var(--workspace-active-ink)]" />
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 sm:text-base">
              {isAr ? 'تحديد قسمك الأول (نموذج للبدء)' : 'Votre première classe (modèle de départ)'}
            </h2>
          </div>

          {/* Mode sélecteur direct et intuitif inspiré de la première page */}
          <div className="space-y-4 sm:space-y-5">
            {/* 1. Commutateur de cycles (si plusieurs cycles) */}
            {availableCyclesList.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 sm:text-sm">
                  {isAr ? 'السلك:' : 'Cycle :'}
                </span>
                <div className="flex rounded-md bg-muted p-1">
                  {availableCyclesList.map((cycle) => (
                    <Button
                      key={cycle}
                      type="button"
                      variant={selectedCycle === cycle ? 'default' : 'ghost'}
                      size="sm"
                      aria-pressed={selectedCycle === cycle}
                      onClick={() => setSelectedCycle(cycle)}
                    >
                      {copy.cycleLabels[cycle]}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* 2. Sélection du niveau / palier - Grille spacieuse et tactile */}
            {selectedCycle === 'college' ? (
              /* Collège : 1AC, 2AC, 3AC directement sous forme de cartes */
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-muted-foreground sm:text-sm">
                  {isAr ? 'المستوى الدراسي:' : 'Niveau :'}
                </label>
                <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
                  {CLASS_LEVELS_BY_CYCLE.college.map((level) => {
                    const isSelected = selectedLevel === level;
                    return (
                      <Button
                        key={level}
                        type="button"
                        variant={isSelected ? 'default' : 'outline'}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedLevel(level)}
                        className="h-auto min-h-[58px] sm:min-h-[76px] flex-col gap-0.5 p-2 sm:p-3.5"
                      >
                        <span className="text-sm font-bold sm:text-base">{level}</span>
                        <span className="text-[10.5px] opacity-80 sm:text-xs">
                          {formatLocalizedClassDisplayName(level, lang)}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                <div>
                  <label className="mb-2 block text-xs font-semibold text-muted-foreground sm:text-sm">
                    {isAr ? 'المستوى:' : 'Niveau :'}
                  </label>
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    {levelGroups.map((group) => {
                      const isSelected = selectedGroupKey === group.key;
                      const shortBadge = shortBadgeFor(group.key);
                      return (
                        <Button
                          key={group.key}
                          type="button"
                          variant={isSelected ? 'default' : 'outline'}
                          aria-pressed={isSelected}
                          onClick={() => handleSelectPalier(group.key)}
                          className="h-auto min-h-[58px] sm:min-h-[76px] flex-col gap-0.5 p-2 sm:p-3.5"
                        >
                          <span className="text-[11px] font-semibold tracking-wider opacity-75 sm:text-xs">
                            {shortBadge}
                          </span>
                          <span className="text-xs font-bold leading-tight sm:text-sm md:text-base">
                            {formatClassLevelGroupLabel(group.key, isAr ? 'ar' : 'fr')}
                          </span>
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-muted-foreground sm:text-sm">
                    {isAr ? 'الشعبة / المسلك:' : 'Filière :'}
                  </label>
                  <div className="flex flex-wrap gap-2 sm:gap-2.5">
                    {levelGroups
                      .find((g) => g.key === selectedGroupKey)
                      ?.levels.map((level) => {
                        const isSelected = selectedLevel === level;
                        return (
                          <Button
                            key={level}
                            type="button"
                            variant={isSelected ? 'default' : 'outline'}
                            aria-pressed={isSelected}
                            onClick={() => setSelectedLevel(level)}
                            className="text-xs sm:text-sm"
                          >
                            {getShortBranchLabel(level, isAr)}
                          </Button>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <span className="text-xs font-semibold text-muted-foreground sm:text-sm">
                {isAr ? 'رقم الفوج:' : 'Groupe :'}
              </span>
              <div className="flex items-center gap-2">
                {['1', '2', '3', '4'].map((num) => {
                  const isSelected = groupInput === num;
                  return (
                    <Button
                      key={num}
                      type="button"
                      variant={isSelected ? 'default' : 'outline'}
                      size="icon"
                      aria-pressed={isSelected}
                      onClick={() => setGroupInput(num)}
                      className="font-bold"
                    >
                      {num}
                    </Button>
                  );
                })}
                <Input
                  type="text"
                  inputMode="numeric"
                  value={groupInput}
                  onChange={(e) => setGroupInput(sanitizeGroupNumberInput(e.target.value))}
                  aria-label={isAr ? 'رقم مخصص' : 'Numéro libre'}
                  className="h-11 w-14 px-1 text-center text-sm font-bold"
                />
              </div>
            </div>

            {subjectsList.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
                <span className="text-xs font-semibold text-muted-foreground sm:text-sm">
                  {isAr ? 'المادة:' : 'Matière :'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {subjectsList.map((subject) => {
                    const isSelected = selectedSubject === subject;
                    return (
                      <Button
                        key={subject}
                        type="button"
                        variant={isSelected ? 'default' : 'outline'}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedSubject(subject)}
                        className="text-xs sm:text-sm"
                      >
                        {formatLocalizedSubjectDisplayName(subject, lang)}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Aperçu instantané Style Néo-Éditorial */}
          <div className="mt-5 text-center sm:mt-6">
            <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--workspace-active-ink)]/30 bg-[var(--workspace-active-fill)] px-4 py-2 text-xs font-bold text-[var(--workspace-active-ink)]  sm:rounded-2xl sm:px-6 sm:py-2.5 sm:text-sm shadow-2xs">
              <span className="truncate">{previewClassName}</span>
              <span className="text-neutral-400 dark:text-neutral-500">•</span>
              <span className="font-semibold text-foreground/80 truncate">
                {formatLocalizedSubjectDisplayName(selectedSubject, lang)}
              </span>
            </div>
          </div>
        </div>

        {/* Barre de navigation directe avec boutons tactiles ergonomiques */}
        <div className="onboarding-navigation onboarding-class-navigation">
          {onBack ? (
            <Button type="button" variant="outline" size="lg" onClick={onBack} disabled={isSubmitting} aria-label={copy.back} className="w-full sm:w-auto">
              <span className="onboarding-back-label">{copy.back}</span>
            </Button>
          ) : (
            <div />
          )}

          <div className="onboarding-class-next flex min-w-0 items-center gap-2.5 w-full sm:w-auto">
            {onSkip && (
              <Button type="button" variant="ghost" size="lg" onClick={onSkip} disabled={isSubmitting} className="flex-1 sm:flex-initial">
                <span>{isAr ? 'تخطي' : 'Passer'}</span>
              </Button>
            )}

            <Button type="button" size="lg" disabled={!isFormValid || isSubmitting} onClick={handleCreateClass} className="flex-1 sm:flex-initial">
              <span>{isSubmitting ? copy.addingClass : isAr ? 'إنشاء قسمي' : 'Créer ma classe'}</span>
            </Button>
          </div>
        </div>

        {/* Note informative discrète en bas sans émoji */}
        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400 pt-1">
          {isAr
            ? 'يمكنك إضافة باقي أقسامك وتعديلها بسهولة في أي وقت لاحقاً من لوحة التحكم.'
            : 'Vous pourrez ajouter et personnaliser l’ensemble de vos classes plus tard depuis le tableau de bord.'}
        </p>
      </div>
    );
  }
);

ClassesStep.displayName = 'ClassesStep';
