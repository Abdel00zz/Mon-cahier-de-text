import { useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import type { StudentReviewHandle, StudentReviewSession } from '../hooks/useStudentReview';

/**
 * Shared frame for absences, notebook reviews, oral reviews and participants.
 * Clic dehors, Échap, glissement, croix ou « Terminé » : la dernière saisie est écrite
 * AVANT la fermeture. Si l'écriture échoue, la fenêtre reste ouverte.
 */
export function StudentReviewDialog({ isOpen, onClose, title, context, tracking = false, savedMessage, children }: {
    isOpen: boolean; onClose: () => void; title: string; context?: string; tracking?: boolean;
    savedMessage: (count: number) => string; children: (session: StudentReviewSession) => ReactNode;
}) {
    const { t } = useLocale();
    const handle = useRef<StudentReviewHandle>(null);
    const [failed, setFailed] = useState(false);
    const session = useMemo<StudentReviewSession>(() => ({ handle, onStatus: status => setFailed(status === 'error') }), []);
    const close = (): boolean => {
        if (handle.current?.flush() === false) return false;
        const saved = handle.current?.savedCount() ?? null;
        onClose();
        if (saved !== null) toast.success(savedMessage(saved));
        return true;
    };
    return <Modal isOpen={isOpen} onClose={close} maxWidth={tracking ? '2xl' : 'lg'}
        unsaved={{
            dirty: failed, description: t('saving.failedBody'),
            save: () => { if (!close()) throw new Error('Saisie non enregistrée.'); },
            discard: () => handle.current?.drop(),
        }}
        className={cn('evaluation-modal tracking-dialog sm:rounded-2xl', tracking && 'notebook-tracking-modal')}
        bodyClassName={tracking ? 'notebook-tracking-body' : 'px-6 pb-6 pt-2'}
        headerClassName="border-b-0 bg-background pt-5 px-6 pb-2 sm:pt-6 sm:px-8"
        title={<div className="min-w-0 header-left header-titles">
            <span className="block break-words text-[16px] sm:text-[17px] font-semibold text-foreground font-serif tracking-normal leading-[1.35]">{title}</span>
            {context && <p className="mt-0.5 break-words text-[12.5px] sm:text-[13px] text-muted-foreground leading-normal font-sans">{context}</p>}
        </div>}>
        {children(session)}
    </Modal>;
}
