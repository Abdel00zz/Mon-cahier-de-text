import { conversationCopy } from './conversationCopy';
import React, { useState } from 'react';
import type { AdminMessage } from '../../types';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/ui/modal';
import { ShieldCheck } from '@/components/ui/icons';
import { useLocale } from '@/i18n/LocaleProvider';

interface AdminMessageModalProps {
    message: AdminMessage;
    onAcknowledge: (messageId: string) => Promise<void>;
    onReply?: () => void;
}

/** Message direction obligatoire : il n'est fermé qu'après accusé explicite. */
export const AdminMessageModal: React.FC<AdminMessageModalProps> = ({ message, onAcknowledge, onReply }) => {
    const { t, locale } = useLocale();
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const acknowledge = async (reply = false) => {
        if (isSending) return;
        setIsSending(true);
        setError(null);
        try {
            await onAcknowledge(message.id);
            if (reply) onReply?.();
        } catch {
            setError(t('adminMessage.acknowledgeError'));
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Modal
            isOpen
            hideClose
            blockDismiss
            maxWidth="lg"
            className="sm:max-w-xl sm:rounded-2xl"
            headerClassName="border-b-0 bg-background/60"
            bodyClassName="px-5 py-4 sm:px-6"
            footerClassName="border-t-0 bg-background/60"
            title={
                <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                        <ShieldCheck className="h-4 w-4" />
                    </span>
                    <span className="text-[0.9375rem] font-semibold text-foreground">
                        {t('adminMessage.title')}
                    </span>
                </div>
            }
            footer={(
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {onReply && <Button type="button" variant="outline" disabled={isSending} onClick={() => void acknowledge(true)} className="min-h-11 rounded-xl px-4 text-[0.8125rem] font-medium">{conversationCopy(locale).answer}</Button>}
                    <Button
                        type="button"
                        onClick={() => void acknowledge()}
                        disabled={isSending}
                        className="min-h-11 rounded-xl bg-primary px-5 text-[0.8125rem] font-medium text-primary-foreground hover:brightness-110 active:brightness-90"
                    >
                        {isSending ? t('adminMessage.confirming') : t('adminMessage.acknowledge')}
                    </Button>
                </div>
            )}
        >
            <article className="space-y-3" dir="auto">
                <div className="rounded-2xl border border-border/70 bg-card p-4">
                    <h2 className="text-sm font-semibold text-foreground">{message.title}</h2>
                    <p className="mt-2 whitespace-pre-wrap text-[0.8125rem] leading-relaxed text-foreground/80">{message.body}</p>
                </div>
                {error && <p role="alert" className="rounded-xl bg-destructive/[0.08] px-3 py-2 text-xs font-medium text-destructive">{error}</p>}
                <p className="text-[0.6875rem] text-muted-foreground">{t('adminMessage.confirmationHint')}</p>
            </article>
        </Modal>
    );
};
