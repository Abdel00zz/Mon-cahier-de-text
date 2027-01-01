import React, { Suspense } from 'react';
import type { AppConfig, ClassInfo, Cycle } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import { instantLazy } from '@/lib/instantLazy';
import { SettingsPanel } from './components/SettingsPrimitives';
import { ProfileTab } from './components/ProfileTab';
import type { SettingsCategory } from './settingsSections';
import type { useSettingsProfile } from './useSettingsProfile';

const ScheduleTab = instantLazy(() => import('./components/ScheduleTab').then(m => m.ScheduleTab));
const AbsencesTab = instantLazy(() => import('./components/AbsencesTab').then(m => m.AbsencesTab));
const AppearanceTab = instantLazy(() => import('./components/AppearanceTab').then(m => m.AppearanceTab));
const NotificationsTab = instantLazy(() => import('./components/NotificationsTab').then(m => m.NotificationsTab));
const AccountDataTab = instantLazy(() => import('./components/AccountDataTab').then(m => m.AccountDataTab));
const ServicesSection = instantLazy(() => import('./components/ServicesSection').then(m => m.ServicesSection));
const sections = { emploi: ScheduleTab, absences: AbsencesTab, apparence: AppearanceTab, notifications: NotificationsTab, compte: AccountDataTab, services: ServicesSection };
export function preloadSettingsSection(category: SettingsCategory) {
  return category === 'profil' ? Promise.resolve() : sections[category].preload().then(() => undefined);
}
interface SettingsContentProps {
  category: SettingsCategory;
  config: AppConfig;
  classes: ClassInfo[];
  profile?: ReturnType<typeof useSettingsProfile>;
  onChange: (patch: Partial<AppConfig>) => void;
  onCreateClass?: (details: { name: string; subject: string; cycle?: Cycle }) => ClassInfo;
  scheduleClassId?: string;
  onExport: () => void;
  onImport: () => void;
}
export const SettingsContent = React.memo(function SettingsContent({ category, config, classes, profile, onChange, onCreateClass, scheduleClassId, onExport, onImport }: SettingsContentProps) {
  const { t } = useLocale();
  let content: React.ReactNode;
  switch (category) {
    case 'profil': content = profile && <ProfileTab config={profile.localConfig} onDraft={profile.change} onToggleSubject={profile.toggleSubject} onToggleCycle={profile.toggleCycle} />; break;
    case 'apparence': content = <AppearanceTab config={config} onConfigChange={onChange} />; break;
    case 'emploi': content = <SettingsPanel title={t('settings.item.schedule')}><ScheduleTab classes={classes} config={config} onChange={onChange} onCreateClass={onCreateClass} suggestedClassId={scheduleClassId} /></SettingsPanel>; break;
    case 'notifications': content = <SettingsPanel title={t('settings.item.notifications')}><NotificationsTab config={config} onChange={onChange} /></SettingsPanel>; break;
    case 'absences': content = <AbsencesTab config={config} onConfigChange={onChange} />; break;
    case 'compte': content = <AccountDataTab config={config} onExport={onExport} onImport={onImport} />; break;
    case 'services': content = <ServicesSection />; break;
  }
  return <Suspense fallback={<div className="settings-section-skeleton skeleton-shimmer" aria-busy="true" />}>{content}</Suspense>;
});
