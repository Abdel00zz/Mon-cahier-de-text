import React from 'react';
import type { ClassInfo, Indices } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import { NotebookSupport } from '@/features/messages/NotebookSupport';
import { Button } from '@/components/ui/button';
import { ProudTeacherIllustration, CurriculumImportIllustration } from '@/components/ui/DynamicIllustration';

/* État vide avec illustration dynamique et boutons shadcn. */
export const NotebookEmptyState: React.FC<{
  supportClass?: Pick<ClassInfo, 'id' | 'name'> & Partial<Pick<ClassInfo, 'createdAt' | 'subject'>>;
  onOpenAddContentModal: (indices?: Indices) => void;
  predefinedProgramTitle?: string;
  onLoadPredefined?: () => void;
}> = ({ onOpenAddContentModal, predefinedProgramTitle, onLoadPredefined, supportClass }) => {
    const { t, locale } = useLocale();
    const canLoadPredefined = Boolean(predefinedProgramTitle && onLoadPredefined);
    const Illustration = canLoadPredefined ? CurriculumImportIllustration : ProudTeacherIllustration;

    return (
        <section className="flex justify-center py-6 sm:py-10">
            <div className="w-full max-w-[460px]">
                {/* Surface principale */}
                <div className="flex flex-col items-center px-7 pt-7 pb-8 text-center sm:px-9 sm:pt-9 sm:pb-9">
                    {/* Illustration vectorielle vivante avec micro-mouvement de respiration */}
                    <Illustration size={152} className="mb-3" />

                    {/* Titre 21px bold */}
                    <h2 className="mt-2 text-[21px] font-bold tracking-tight text-foreground">
                        {t('emptyNotebook.label')}
                    </h2>

                    {/* Description 14.5px (uniquement si programme officiel disponible) */}
                    {canLoadPredefined && (
                        <p className="mt-2.5 max-w-[380px] text-[14.5px] font-normal leading-[1.65] text-muted-foreground">
                            {t('emptyNotebook.programAvailable')}
                        </p>
                    )}

                    <div className="mt-6 flex w-full flex-col gap-2.5">
                        {canLoadPredefined && (
                            <Button
                                type="button"
                                onClick={onLoadPredefined}
                                className="h-12 w-full rounded-xl px-5 text-[14.5px] font-semibold shadow-xs transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                            >
                                {t('emptyNotebook.importProgram')}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant={canLoadPredefined ? 'outline' : 'default'}
                            onClick={() => onOpenAddContentModal()}
                            className="h-12 w-full rounded-xl text-[14.5px] font-semibold transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                        >
                            {t('emptyNotebook.createChapter')}
                        </Button>
                    </div>
                </div>

                {/* Surface secondaire : assistance WhatsApp */}
                <NotebookSupport
                    target={supportClass}
                    locale={locale}
                    hint={t('support.serviceHint')}
                    label={t('support.serviceWhatsApp')}
                />
            </div>
        </section>
    );
};

