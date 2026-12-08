import { lazy, Suspense, useState } from 'react';
import { BookOpen, ClipboardCheck, FileText, MessageCircle, Send } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { useTeacherMessaging } from '@/contexts/TeacherMessagingContext';
import { WhatsAppContact } from '@/features/messages/WhatsAppContact';
import { TeacherTeamIllustration } from '@/components/ui/DynamicIllustration';
import { shareApp } from '@/platform/shareApp';
import { SettingsPanel, settingsButtonClass } from './SettingsPrimitives';
import './services.css';

const TeacherConversation = lazy(() => import('@/features/messages/TeacherConversation').then(module => ({ default: module.TeacherConversation })));
const POINTS = [
  { key: 'settings.services.pointNotebook', Icon: FileText },
  { key: 'settings.services.pointCurriculum', Icon: BookOpen },
  { key: 'settings.services.pointAssessments', Icon: ClipboardCheck },
] as const;

/**
 * Services de l'équipe, en trois temps : la promesse (bandeau illustré), ce
 * que l'équipe prépare (trois tuiles) et l'action (WhatsApp, puis message
 * dans l'application). La recommandation vit dans une carte à part. Jamais de
 * prix ici : le tarif se discute dans l'échange, selon le besoin réel.
 */
export function ServicesSection() {
  const { t, locale } = useLocale();
  const messaging = useTeacherMessaging();
  const [conversation, setConversation] = useState({ started: false, open: false });
  const [shared, setShared] = useState(false);

  return (
    <SettingsPanel title={t('settings.item.services')}>
      <section className="services-card services-offer" aria-labelledby="services-offer-title">
        <div className="services-hero">
          <div className="services-hero__text">
            <h3 id="services-offer-title" className="services-hero__title">{t('settings.services.title')}</h3>
            <p className="services-hero__lead">{t('settings.services.lead')}</p>
          </div>
          <TeacherTeamIllustration size={112} className="services-hero__art" />
        </div>

        <ul className="services-points" aria-label={t('settings.services.title')}>
          {POINTS.map(({ key, Icon }) => (
            <li key={key} className="services-point">
              <span className="services-point__icon" aria-hidden="true"><Icon /></span>
              <span className="services-point__text">{t(key)}</span>
            </li>
          ))}
        </ul>

        <div className="services-actions">
          <WhatsAppContact locale={locale} label={t('support.serviceWhatsApp')} intent="create" />
          {messaging?.enabled && (
            <button type="button" className={settingsButtonClass} onClick={() => setConversation({ started: true, open: true })}>
              <MessageCircle className="h-[18px] w-[18px] stroke-[1.5]" />
              <span>{t('settings.services.contactInApp')}</span>
            </button>
          )}
        </div>
      </section>

      <section className="services-card services-share" aria-labelledby="services-share-title">
        <span className="services-share__icon" aria-hidden="true"><Send /></span>
        <div className="services-share__text">
          <h3 id="services-share-title" className="services-share__title">{t('settings.services.shareTitle')}</h3>
          <p className="services-share__hint" role={shared ? 'status' : undefined}>
            {shared ? t('settings.services.shareThanks') : t('settings.services.shareHint')}
          </p>
        </div>
        <button type="button" className={`${settingsButtonClass} services-share__action`}
          onClick={() => { void shareApp(locale).then(outcome => { if (outcome !== 'cancelled') setShared(true); }); }}>
          <Send className="h-[18px] w-[18px] stroke-[1.5]" />
          <span>{t('settings.services.shareAction')}</span>
        </button>
      </section>

      {conversation.started && (
        <Suspense fallback={null}>
          <TeacherConversation key={messaging?.owner} open={conversation.open} locale={locale}
            onClose={() => setConversation(current => ({ ...current, open: false }))} />
        </Suspense>
      )}
    </SettingsPanel>
  );
}
