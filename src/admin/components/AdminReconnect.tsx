import React, { useEffect, useState } from 'react';
import { Modal } from '../../components/ui/modal';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { adminLogin, onAdminSessionExpired } from '../api';

/** Session terminée pendant un travail : on se reconnecte ici, l'écran et sa saisie restent en place. */
export const AdminReconnect: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => onAdminSessionExpired(() => setIsOpen(true)), []);

    const close = () => { setIsOpen(false); setCode(''); setError(''); };
    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try { await adminLogin(code); close(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Connexion impossible. Réessayez.'); }
        finally { setBusy(false); }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={close}
            title="Reconnectez-vous pour continuer"
            description="Votre session a pris fin. Votre travail en cours reste à l’écran : entrez le code, puis recommencez la dernière action."
            maxWidth="md"
            footer={(
                <div className="modal-actions">
                    <Button type="submit" form="admin-reconnect" size="modal" disabled={busy || !code} className="modal-actions__primary">
                        {busy ? 'Vérification…' : 'Se reconnecter'}
                    </Button>
                </div>
            )}
        >
            <form id="admin-reconnect" onSubmit={submit} className="space-y-3">
                <label className="block space-y-1.5 text-sm font-semibold text-foreground">
                    Code d’accès administratif
                    <Input type="password" autoComplete="current-password" autoFocus value={code} onChange={event => setCode(event.target.value)}
                        aria-invalid={Boolean(error)} aria-describedby={error ? 'admin-reconnect-error' : undefined} className="h-12 text-base font-normal" />
                </label>
                {error && <p id="admin-reconnect-error" role="alert" className="text-sm font-medium text-destructive">{error}</p>}
            </form>
        </Modal>
    );
};
