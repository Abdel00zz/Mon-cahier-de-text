import { useCallback, useEffect, useId } from 'react';
import { create } from 'zustand';
import { MoreVertical, Pencil, CalendarCheck } from 'lucide-react';
import { Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useLocale } from '@/i18n/LocaleProvider';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import type { ClassEvaluationEntry } from '@/types';
import type { DepartmentPalette } from './departmentPalette';
import './classActionsSheet.css';

/** Registre global Zustand assurant qu'un seul menu de classe ne peut être ouvert à la fois */
const useActiveClassMenuStore = create<{
    activeMenuId: string | null;
    setActiveMenu: (id: string | null) => void;
}>((set) => ({
    activeMenuId: null,
    setActiveMenu: (id) => set({ activeMenuId: id }),
}));

export function ClassActionsMenu({
    name,
    triggerClassName,
    onConfigure,
    onDelete,
    onOpenEvaluations,
}: {
    name: string;
    triggerClassName: string;
    onConfigure: () => void;
    onDelete?: () => void;
    onOpenEvaluations?: (entry: ClassEvaluationEntry) => void;
    tier?: string | null;
    subject?: string | null;
    color?: string | null;
    palette?: DepartmentPalette;
}) {
    const { t, locale, isRtl } = useLocale();
    const { impact } = useHapticFeedback();
    const generatedId = useId();
    const menuId = `${name}-${generatedId}`;
    const isOpen = useActiveClassMenuStore(state => state.activeMenuId === menuId);
    const setActiveMenu = useActiveClassMenuStore(state => state.setActiveMenu);

    useEffect(() => {
        return () => {
            if (useActiveClassMenuStore.getState().activeMenuId === menuId) {
                setActiveMenu(null);
            }
        };
    }, [menuId, setActiveMenu]);

    const closeMenu = useCallback(() => {
        if (useActiveClassMenuStore.getState().activeMenuId === menuId) {
            setActiveMenu(null);
        }
    }, [menuId, setActiveMenu]);

    const openEvaluations = (entry: ClassEvaluationEntry) => {
        impact('light');
        setActiveMenu(null);
        onOpenEvaluations?.(entry);
    };

    const editLabel = locale === 'ar' ? 'تعديل' : t('dashboard.classSettings');
    const deleteLabel = locale === 'ar' ? 'حذف' : t('dashboard.delete');
    const title = locale === 'ar' ? 'إجراءات القسم' : locale === 'en' ? 'Class actions' : 'Actions de la classe';

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                data-state={isOpen ? 'open' : 'closed'}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                onClick={event => {
                    event.stopPropagation();
                    impact('light');
                    setActiveMenu(isOpen ? null : menuId);
                }}
                className={triggerClassName}
                title={t('dashboard.classActions', { className: name })}
                aria-label={t('dashboard.classActions', { className: name })}
            >
                <MoreVertical className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </Button>

            {isOpen && (
                <Modal
                    isOpen={isOpen}
                    onClose={closeMenu}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    title={(
                        <span className="class-quick-sheet__title">
                            <span>{title}</span>
                            <span className="class-quick-sheet__class" dir="auto">{name}</span>
                        </span>
                    )}
                    dragHandle
                    swipeToDismiss
                    swipeFromBody
                    mobilePresentation="sheet"
                    mobileMaxHeight={0.56}
                    maxWidth="sm"
                    className="class-quick-sheet"
                    headerClassName="class-quick-sheet__header"
                    bodyClassName="class-quick-sheet__body"
                >
                    <div className="class-quick-sheet__actions flex flex-col gap-1.5">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                impact('light');
                                setActiveMenu(null);
                                onConfigure();
                            }}
                            className="class-quick-sheet__action h-auto w-full justify-start gap-3 px-3 py-2.5"
                        >
                            <span className="class-quick-sheet__icon" data-tone="violet" aria-hidden="true"><Pencil className="h-4 w-4" /></span>
                            <span className="class-quick-sheet__label">{editLabel}</span>
                        </Button>

                        {onOpenEvaluations && (
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => openEvaluations('all')}
                                className="class-quick-sheet__action h-auto w-full justify-start gap-3 px-3 py-2.5"
                            >
                                <span className="class-quick-sheet__icon" data-tone="blue" aria-hidden="true"><CalendarCheck className="h-4 w-4" /></span>
                                <span className="class-quick-sheet__label">{t('dashboard.openEvaluations')}</span>
                            </Button>
                        )}

                        {onDelete && (
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                    impact('medium');
                                    setActiveMenu(null);
                                    onDelete();
                                }}
                                className="class-quick-sheet__action h-auto w-full justify-start gap-3 px-3 py-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                data-danger="true"
                            >
                                <span className="class-quick-sheet__icon" data-tone="rose" aria-hidden="true"><Trash2 className="h-4 w-4" /></span>
                                <span className="class-quick-sheet__label">{deleteLabel}</span>
                            </Button>
                        )}
                    </div>
                </Modal>
            )}
        </>
    );
}
