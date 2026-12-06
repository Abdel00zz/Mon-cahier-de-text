import React from 'react';
import { Modal } from '../../components/ui/modal';
import { Button } from '../../components/ui/button';
import { useLocale } from '../../i18n/LocaleProvider';
import { renderDescriptionWithBold } from '../../components/ui/typography/textFormat';
import { DocumentPrintButton } from '../../features/editor/documents/DocumentPrintButton';
import { DocumentSheetHeader } from '../../features/editor/documents/DocumentSheetHeader';
import { detectDocumentContentDirection, parseDocumentSheet } from '../../domain/evaluations/documentSheet';
import { resolveDocumentDirection, textDirectionAttribute } from '../../lib/text/textDirection';

/*
 * Relecture d'un document du professeur par la direction.
 *
 * La page est composée par le MÊME moteur que celle du professeur
 * (`renderDescriptionWithBold`) dans la même feuille (`.devoir-document`) :
 * ce que la direction relit ici est exactement ce que le professeur voit et
 * imprime — jamais un rendu parallèle qui dériverait.
 *
 * Lecture seule, par conception : la source appartient au professeur, la
 * direction la consulte, l'imprime au besoin (via le navigateur) et ne la
 * modifie pas.
 */

interface AdminDocumentPreviewProps {
    isOpen: boolean;
    onClose: () => void;
    /** Titre du document : « Devoir surveillé n°2 », « Olympiade »… */
    title: string;
    /** Contexte : classe et professeur. */
    subtitle?: string;
    /** Titre porté en en-tête de la feuille (sans la classe). */
    heading?: string;
    /** Classe, portée à l'autre bord de l'en-tête. */
    classLabel?: string;
    /** Source rédigée par le professeur, quand elle existe. */
    source?: string | null;
    /** « mise à jour le … », déjà mis en forme par l'appelant. */
    updatedLabel?: string;
    /** Ce qui manque, dit sans reproche quand aucun document n'existe. */
    emptyLabel?: string;
}

export const AdminDocumentPreview: React.FC<AdminDocumentPreviewProps> = ({
    isOpen,
    onClose,
    source,
    heading,
    classLabel,
    emptyLabel = 'Le professeur n’a pas encore rédigé ce document.',
}) => {
    const { t, isRtl } = useLocale();
    const hasDocument = Boolean(source && source.trim());
    const sheet = React.useMemo(
        () => parseDocumentSheet(source, heading, classLabel),
        [source, heading, classLabel],
    );
    // Le sens suit le document (première lettre hors formules), comme sur la feuille du professeur.
    const sheetDir = detectDocumentContentDirection(source)
        ?? textDirectionAttribute(source)
        ?? resolveDocumentDirection(source, sheet.title ?? heading, isRtl ? 'rtl' : 'ltr');
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            maxWidth="3xl"
            className="document-modal-frame"
            headerClassName="border-b border-border/70"
            title={t('documentPreview.heading')}
        >
            <div className="space-y-3">
                <div className="document-preview-paper max-h-[60vh] overflow-y-auto border border-border/80 bg-card p-5 sm:p-7">
                    {hasDocument ? (
                        <div dir={sheetDir}>
                            <DocumentSheetHeader title={sheet.title} classLabel={sheet.classLabel} dir={sheetDir} />
                            <div className="devoir-document mx-auto max-w-[56rem]" dir={sheetDir}>
                                {renderDescriptionWithBold(sheet.body)}
                            </div>
                        </div>
                    ) : (
                        <p className="py-10 text-center text-xs text-muted-foreground">{emptyLabel}</p>
                    )}
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
                    <DocumentPrintButton source={source} title={sheet.title ?? heading} classLabel={sheet.classLabel ?? classLabel} showLabel />
                    <Button type="button" variant="outline" onClick={onClose} className="rounded-xl px-5 h-11 text-xs font-semibold">
                        {t('common.close')}
                    </Button>
                </div>
            </div>
        </Modal>
    );
};
