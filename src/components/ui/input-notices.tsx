import { toast } from 'sonner';
import { useLocale } from '@/i18n/LocaleProvider';
import { Button } from './button';
import { StatusNotice } from './status-notice';

/** Après une coupure : la saisie est revenue, et l'on peut quand même repartir de l'enregistré. */
export function ResumedInputNotice({ onStartOver, fresh = false }: { onStartOver: () => void; fresh?: boolean }) {
  const { t } = useLocale();
  return <StatusNotice tone="success" title={t('saving.resumed')} announce className="mb-4">
    <Button type="button" variant="outline" size="touch" className="h-auto min-h-11 whitespace-normal" onClick={onStartOver}>
      {t(fresh ? 'saving.startFresh' : 'saving.startOver')}
    </Button>
  </StatusNotice>;
}

/** La ligne n'existe plus telle quelle : le texte reste à l'écran et peut être emporté. */
export function MovedRowNotice({ text }: { text: string }) {
  const { t } = useLocale();
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success(t('saving.copied')); }
    catch { toast.error(t('common.error')); }
  };
  return <StatusNotice tone="warning" title={t('saving.moved')} announce className="mb-4">
    {text.trim() && <Button type="button" variant="outline" size="touch" className="h-auto min-h-11 whitespace-normal" onClick={() => void copy()}>
      {t('saving.copy')}
    </Button>}
  </StatusNotice>;
}
