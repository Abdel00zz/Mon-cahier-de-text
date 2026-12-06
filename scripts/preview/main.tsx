/** Point d'entrée unique des aperçus de développement (`?screen=...&lang=fr|ar|en&theme=dark`). */
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { AuthProvider } from '@/app/providers/AuthContext';
import { SyncProvider } from '@/app/providers/SyncContext';
import { initAppViewport } from '@/infrastructure/device/appViewport';
import App from '@/app/App';
import type { AppLocale } from '@/types';
import { GuideScreens } from './GuideScreens';
import { OnboardingView } from './OnboardingView';
import { PrintSheetView } from './PrintSheetView';
import { VisualReviewView } from './VisualReviewView';

const params = new URLSearchParams(location.search);
const screen = params.get('screen') ?? 'gallery';
const locale: AppLocale = params.get('lang') === 'ar' ? 'ar' : params.get('lang') === 'en' ? 'en' : 'fr';
if (params.get('theme') === 'dark' || params.has('dark')) document.documentElement.classList.add('dark');
const tab = params.get('tab');
if (tab) {
  try { sessionStorage.setItem('config_initial_tab_v1', tab); } catch {}
}

function PreviewApp() {
  if (screen === 'application') {
    initAppViewport();
    return <AuthProvider><SyncProvider><App /></SyncProvider></AuthProvider>;
  }
  if (screen === 'visual') return <VisualReviewView />;
  if (screen === 'onboarding') return <LocaleProvider locale={locale}><OnboardingView locale={locale} mode={params.get('mode')} /></LocaleProvider>;
  if (screen === 'print-sheet') return <LocaleProvider locale={locale}><PrintSheetView locale={locale} params={params} /></LocaleProvider>;
  return <LocaleProvider locale={locale}><GuideScreens screen={screen} locale={locale} params={params} /></LocaleProvider>;
}

if (import.meta.env.DEV) {
  const root = createRoot(document.getElementById('root')!);
  root.render(<PreviewApp />);
  import.meta.hot?.dispose(() => root.unmount());
}
