import { useLocale } from '@/i18n/LocaleProvider';
import { ConfirmDialog } from './confirm-dialog';

export interface UnsavedInput {
  /** La fenêtre contient une saisie qui n'est enregistrée nulle part. */
  dirty: boolean;
  /**
   * Absent quand la saisie est incomplète : enregistrer n'est alors pas proposé. Le formulaire se
   * ferme lui-même une fois enregistré ; `true` demande à la fenêtre de le faire.
   */
  save?: () => void | boolean | Promise<void | boolean>;
  saveLabel?: string;
  /** Nettoyage avant fermeture (brouillon, écriture en attente). */
  discard?: () => void;
  description?: string;
}

/** Une seule question pour toutes les fenêtres : garder, continuer ou abandonner. */
export function UnsavedInputDialog({ open, onOpenChange, input, onClose }: {
  open: boolean; onOpenChange: (open: boolean) => void; input: UnsavedInput; onClose: () => void;
}) {
  const { t } = useLocale();
  const { save } = input;
  const onDiscard = () => { input.discard?.(); onClose(); };
  const common = {
    open, onOpenChange, title: t('saving.guardTitle'), description: input.description ?? t('saving.guardBody'),
    cancelLabel: t('saving.keepEditing'),
  };
  return save
    ? <ConfirmDialog {...common} variant="default" confirmLabel={input.saveLabel ?? t('saving.saveAndClose')}
        onConfirm={async () => { if (await save() === true) onClose(); }}
        discard={{ label: t('saving.discard'), onDiscard }} />
    : <ConfirmDialog {...common} confirmLabel={t('saving.discard')} onConfirm={onDiscard} />;
}
