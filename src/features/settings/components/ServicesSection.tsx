import { lazy, Suspense, useState } from 'react';
import { Check, MessageCircle, Send } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { useTeacherMessaging } from '@/contexts/TeacherMessagingContext';
import { WhatsAppContact } from '@/features/messages/WhatsAppContact';
import { shareApp } from '@/platform/shareApp';
import { SettingsPanel, SettingsRow, SettingsSection, settingsButtonClass } from './SettingsPrimitives';

const TeacherConversation = lazy(() => import('@/features/messages/TeacherConversation').then(module => ({ default: module.TeacherConversation })));
const POINTS = ['settings.services.pointNotebook', 'settings.services.pointCurriculum', 'settings.services.pointAssessments'] as const;

/**
 * Services de l'équipe : ce qu'elle prépare avec l'enseignant, comment
 * la joindre, et comment recommander l'app. Jamais de prix ici : le tarif se
 * discute dans l'échange, selon le besoin réel.
 */
export function ServicesSection() {
  const { t, locale } = useLocale();
  const messaging = useTeacherMessaging();
  const [conversation, setConversation] = useState({ started: false, open: false });
  const [shared, setShared] = useState(false);

  return (
    <SettingsPanel title={t('settings.item.services')}>
      <SettingsSection title={t('settings.services.title')} hint={t('settings.services.lead')}>
        <ul className="space-y-2.5" aria-label={t('settings.services.title')}>
          {POINTS.map(key => (
            <li key={key} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-muted text-foreground" aria-hidden="true">
                <Check className="size-3 stroke-[2.5]" />
              </span>
              <span>{t(key)}</span>
            </li>
          ))}
        </ul>
        <WhatsAppContact locale={locale} label={t('support.serviceWhatsApp')} intent="create" />
        {messaging?.enabled && (
          <button type="button" className={settingsButtonClass} onClick={() => setConversation({ started: true, open: true })}>
            <MessageCircle className="h-[18px] w-[18px] stroke-[1.5]" />
            <span>{t('settings.services.contactInApp')}</span>
          </button>
        )}
      </SettingsSection>

      <SettingsSection title={t('settings.services.shareTitle')}>
        <SettingsRow colon={false} label={t('settings.services.shareLabel')} hint={shared ? t('settings.services.shareThanks') : t('settings.services.shareHint')}>
          <button type="button" className={settingsButtonClass}
            onClick={() => { void shareApp(locale).then(outcome => { if (outcome !== 'cancelled') setShared(true); }); }}>
            <Send className="h-[18px] w-[18px] stroke-[1.5]" />
            <span>{t('settings.services.shareAction')}</span>
          </button>
        </SettingsRow>
      </SettingsSection>

      {conversation.started && (
        <Suspense fallback={null}>
          <TeacherConversation key={messaging?.owner} open={conversation.open} locale={locale}
            onClose={() => setConversation(current => ({ ...current, open: false }))} />
        </Suspense>
      )}
    </SettingsPanel>
  );
}
