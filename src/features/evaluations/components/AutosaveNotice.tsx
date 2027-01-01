import { Check, CloudOff } from 'lucide-react';
import type { AutosaveStatus } from '@/hooks/useAutosave';
import { useLocale } from '@/i18n/LocaleProvider';

/** L'état d'une saisie enregistrée en continu. Le texte ne clignote pas à chaque geste. */
export function AutosaveNotice({ status, onRetry }: { status: AutosaveStatus; onRetry: () => void }) {
  const { t } = useLocale();
  const failed = status === 'error';
  return <div className="autosave-notice" data-status={status} role="status">
    {failed ? <CloudOff size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
    <span>{t(failed ? 'saving.failed' : status === 'idle' ? 'saving.auto' : 'saving.saved')}</span>
    {failed && <button type="button" onClick={onRetry}>{t('saving.retry')}</button>}
  </div>;
}
