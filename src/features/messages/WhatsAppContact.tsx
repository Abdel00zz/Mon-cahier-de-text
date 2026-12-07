import { useEffect, useRef, useState } from 'react';
import type { AppLocale, ClassInfo } from '../../types';
import { useTeacherMessaging } from '../../contexts/TeacherMessagingContext';
import { SupportWhatsAppBlock, SupportWhatsAppButton } from '../../components/support/SupportWhatsAppBlock';
import { conversationCopy } from './conversationCopy';
import { translateLocaleMessage } from '../../i18n/messages';
import type { SupportContext } from '../../constants/support';

/** Opening WhatsApp stays synchronous; recording the click never blocks the external app. */
export function WhatsAppContact({ locale, target, hint, label, intent, onOpened }: {
    locale: AppLocale; target?: Pick<ClassInfo, 'id' | 'name'>; hint?: string; label?: string;
    intent?: SupportContext['intent']; onOpened?: () => void;
}) {
    const inbox = useTeacherMessaging();
    const copy = conversationCopy(locale);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const requestId = useRef<string | undefined>(undefined);
    const scope = useRef<object>({});
    useEffect(() => {
        scope.current = {}; requestId.current = undefined; pending.current = false;
        setFailed(false); setBusy(false);
        return () => { scope.current = {}; };
    }, [inbox?.owner, target?.id]);
    const record = async () => {
        if (!inbox?.enabled || pending.current) return;
        const active = scope.current;
        pending.current = true; setBusy(true); setFailed(false);
        try {
            requestId.current ??= `teacher-${crypto.randomUUID()}`;
            await inbox.recordWhatsAppContact(requestId.current, target?.id);
        } catch {
            if (scope.current === active) setFailed(true);
        } finally {
            if (scope.current === active) { pending.current = false; setBusy(false); }
        }
    };
    const props = { locale, label: label ?? translateLocaleMessage(locale, 'support.serviceWhatsApp'), context: { teacherName: inbox?.teacherName, className: target?.name, intent }, onContact: () => { void record(); onOpened?.(); } };
    return <div>
        {hint ? <SupportWhatsAppBlock {...props} hint={hint} /> : <SupportWhatsAppButton {...props} className="w-full" />}
        {(failed || busy) && <div role="status" className="mt-2 text-xs text-muted-foreground">
            {busy ? copy.recording : <>{copy.contactUnrecorded} <button type="button" className="min-h-11 px-2 underline" onClick={() => void record()}>{copy.retry}</button></>}
        </div>}
    </div>;
}
