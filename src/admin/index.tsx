import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { LucideProvider } from 'lucide-react';
import { LocaleProvider } from '../i18n/LocaleProvider';
import { AdminApp } from './AdminApp';
import { GlobalTooltip } from '../components/ui/GlobalTooltip';
import '../styles/index.css';

const rootElement = document.getElementById('admin-root');
if (!rootElement) {
  throw new Error("Élément racine admin introuvable");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <LocaleProvider locale="fr" manageDocument={false}>
      <LucideProvider size={18} strokeWidth={1.5}>
        <Suspense fallback={null}>
          <AdminApp />
          <GlobalTooltip />
        </Suspense>
      </LucideProvider>
    </LocaleProvider>
  </React.StrictMode>
);
