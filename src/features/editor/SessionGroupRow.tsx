import React from 'react';
import { uniq } from 'es-toolkit';
import type { Indices } from '@/types';
import type { ContentDateOrder } from '@/domain/calendar/dateOrder';
import { getMergeableDate, getMergeableRemark, type FlatDataItem } from '@/domain/notebook/tableRows';
import type { NotebookDocumentPreview } from '@/domain/evaluations/assessmentSync';
import { useLocale } from '@/i18n/LocaleProvider';
import { hasHomeworkMention, splitRemarkContent } from '@/domain/evaluations/homeworkNumbering';
import { TableRow } from './TableRow';
import { DateCard, MultiDateCard, dateCellLabel } from './tableRowCells';
import { RemarkEntries } from './RemarkEntries';
import { SessionDocuments } from './SessionDocuments';
import { sortAttributes } from './tableSortAttributes';
import { TABLE_GRID_CLASS } from './editorConstants';

const NO_DESCRIPTION_TYPES: string[] = [];

interface SessionGroupRowProps {
    getSortId: (data: object) => string;
    items: FlatDataItem[];
    selectedKeys: ReadonlySet<string>;
    newlyAddedIds: string[];
    editingKey?: string;
    focusKey?: string | null;
    onToggleSelect: (indices: Indices) => void;
    onToggleSelectGroup?: (indices: Indices[]) => void;
    onDoubleClickEdit?: (indices: Indices) => void;
    onOpenDateModal?: (indices: Indices, currentDate?: string) => void;
    onOpenRemark?: (indices: Indices) => void;
    showDescriptions?: boolean;
    descriptionTypes?: string[];
    searchQuery?: string;
    getDateWarnings?: (date: string) => { type: string; message: string }[];
    getDateOrder?: (indices: Indices) => ContentDateOrder | undefined;
    /** numéro de série du contenu : « définition 1 », « exemple 2 »… */
    getContentNumber?: (indices: Indices) => string | undefined;
    /**
     * Annotation de la séance (contrôle des cahiers), par date : elle se lit
     * SOUS la remarque écrite, dans la même cellule — la date de l'activité
     * décide de la séance annotée, pas un identifiant de devoir.
     */
    getSessionAnnotation?: (date?: string) => string | undefined;
    /** sujet écrit par le professeur, par ligne du cahier */
    getDocumentPreview?: (rowKey: string) => NotebookDocumentPreview | undefined;
    getSessionDocuments?: (date: string) => readonly NotebookDocumentPreview[] | undefined;
    onOpenDocumentPreview?: (preview: NotebookDocumentPreview) => void;
    sortable?: boolean;
}

export const SessionGroupRow: React.FC<SessionGroupRowProps> = React.memo(({
    getSortId,
    items,
    selectedKeys,
    newlyAddedIds,
    editingKey,
    focusKey,
    onToggleSelect,
    onToggleSelectGroup,
    onDoubleClickEdit,
    onOpenDateModal,
    onOpenRemark,
    showDescriptions,
    descriptionTypes = NO_DESCRIPTION_TYPES,
    searchQuery,
    getDateWarnings,
    getDateOrder,
    getContentNumber,
    getSessionAnnotation,
    getDocumentPreview,
    getSessionDocuments,
    onOpenDocumentPreview,
    sortable,
}) => {
    const { locale, t } = useLocale();
    const mergeContent = items[0].dateMerge?.mergeType === 'content';
    const toggleMerged = () => {
        if (onToggleSelectGroup) {
            onToggleSelectGroup(items.map(item => item.indices));
            return;
        }
        const shouldSelect = !items.every(item => selectedKeys.has(item.key));
        items.forEach(item => {
            if (selectedKeys.has(item.key) !== shouldSelect) onToggleSelect(item.indices);
        });
    };
    const allDates = items.map(it => getMergeableDate(it)).filter(Boolean) as string[];
    const uniqueDates = uniq(allDates);
    const warnings = allDates.flatMap(d => (getDateWarnings ? getDateWarnings(d) : []));
    const hasWarning = warnings.length > 0;
    // Une seule source de vérité : la séance fusionnée porte sa remarque
    // unifiée et centrée pour tout le groupe de contenus.
    const allRemarks = uniq(items.map(getMergeableRemark).filter(Boolean));
    const sharedRemark = items[0].dateMerge?.sharedRemark ?? allRemarks.join('\n');
    const displayRemark = sharedRemark || allRemarks.join('\n');
    const homeworkNote = splitRemarkContent(displayRemark).homeworkLine;
    // Contrôle des cahiers : la trace de l'activité vit dans la cellule
    // « remarque » de la séance du même jour, sans ajouter la moindre ligne au
    // cahier. Elle n'est écrite qu'UNE fois par date — la première ligne datée
    // la porte.
    const annotationsByDate = new Map<string, string>();
    for (const item of items) {
      const date = getMergeableDate(item);
      if (!date || annotationsByDate.has(date)) continue;
      const text = getSessionAnnotation?.(date);
      if (text) annotationsByDate.set(date, text);
    }
    const sessionAnnotations = [...annotationsByDate.values()];
    /*
     * La déduplication se fait sur le SENS, pas sur la chaîne exacte : la
     * ligne d'attribution du cahier (« Devoir maison 1 donné ») et l'annotation
     * projetée peuvent différer d'un numéro, et se répétaient alors à l'écran.
     * Dès que la ligne d'attribution est affichée, aucune annotation qui parle
     * de devoir maison n'est répétée sous elle.
     */
    const visibleAnnotations = sessionAnnotations.filter(annotation =>
      !(displayRemark && displayRemark.includes(annotation))
      && !(homeworkNote && hasHomeworkMention(annotation)));
    const groupIsSelected = items.some(item => selectedKeys.has(item.key));
    // Une grille commune garde les traits de contenu et de remarque sur le
    // même axe, même si une remarque ou une description occupe plusieurs lignes.
    const visualRowCount = mergeContent ? 1 : items.length;
    const firstMerge = items[0].dateMerge;

    const hasAssignedDate = uniqueDates.length > 0;
    // Une seule bordure porte la limite avec la séance suivante.
    const hasTopRule = hasAssignedDate && !!firstMerge?.isDatedSequenceStart;

    const remarkIsEmpty = !displayRemark && visibleAnnotations.length === 0;

    const renderContent = (item: FlatDataItem, merged: boolean) => {
        const isSelected = merged ? groupIsSelected : selectedKeys.has(item.key);
        const isNew = !!((item.data as any)._tempId && newlyAddedIds.includes((item.data as any)._tempId));
        return (
            <TableRow
                data={item.data}
                indices={item.indices}
                elementType={item.elementType}
                dateMerge={item.dateMerge}
                layout="content-only"
                sortable={sortable}
                onToggleSelect={merged ? toggleMerged : onToggleSelect}
                onDoubleClickEdit={onDoubleClickEdit}
                onOpenRemark={onOpenRemark}
                isSelected={isSelected}
                isNew={isNew}
                isEditing={editingKey === item.key}
                showDescriptions={showDescriptions}
                descriptionTypes={descriptionTypes}
                searchQuery={searchQuery}
                getDateWarnings={getDateWarnings}
                getDateOrder={getDateOrder}
                getContentNumber={getContentNumber}
                getDocumentPreview={getDocumentPreview}
                onOpenDocumentPreview={onOpenDocumentPreview}
            />
        );
    };

    return (
        <div
            data-session-group="true"
            className={`group grid ${TABLE_GRID_CLASS}`}
            data-rule-top={hasTopRule || undefined}
            data-rule-bottom={hasAssignedDate || undefined}
            data-warning={hasWarning || undefined}
            // Une remarque plus haute que la séance n'écarte pas ses contenus : la
            // place en trop va tout entière sous le dernier.
            style={{ gridTemplateRows: `${'auto '.repeat(visualRowCount - 1)}1fr` }}
        >
            <button
                type="button"
                data-session-cell="date"
                style={{ gridColumn: 1, gridRow: `1 / span ${visualRowCount}` }}
                onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenDateModal && items[0]) {
                        const selected = items.filter(item => selectedKeys.has(item.key));
                        const cells = e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-session-cell="content"]');
                        const hit = Array.from(cells ?? []).find(cell => {
                            const rect = cell.getBoundingClientRect();
                            return e.clientY >= rect.top && e.clientY <= rect.bottom;
                        })?.dataset.sessionContentKey;
                        const item = selected.length === 1 ? selected[0] : items.find(item => item.key === hit) ?? items[0];
                        onOpenDateModal(item.indices, typeof item.data?.date === 'string' ? item.data.date : undefined);
                    }
                }}
                title={t('selection.chooseDate')}
                aria-label={dateCellLabel(uniqueDates, locale, t('selection.chooseDate'))}
                disabled={!onOpenDateModal}
            >
                <span className="editor-session-date">
                    {uniqueDates.length > 1 ? (
                        <MultiDateCard dates={uniqueDates} hasWarning={hasWarning} />
                    ) : (
                        <DateCard dateStr={uniqueDates[0]} hasWarning={hasWarning} />
                    )}
                </span>
            </button>

            {mergeContent ? (
                <div
                    data-session-cell="content"
                    {...(sortable ? sortAttributes(items[0], `combined-${getSortId(items[0].data)}`) : {})}
                    data-editor-sort-last-key={items[items.length - 1].key}
                    data-focus-key={items.some(item => item.key === focusKey) ? focusKey : undefined}
                    data-session-content-key={items[0].key}
                    className="min-w-0"
                    style={{ gridColumn: 2, gridRow: `1 / span ${visualRowCount}` }}
                >
                    {renderContent(items[0], true)}
                </div>
            ) : items.map((item, index) => (
                <div
                    key={`content-${getSortId(item.data)}`}
                    data-session-cell="content"
                    {...(sortable ? sortAttributes(item, getSortId(item.data)) : {})}
                    data-focus-key={item.key === focusKey ? focusKey : undefined}
                    data-session-content-key={item.key}
                    data-session-row-divider={index < items.length - 1 ? 'true' : undefined}
                    className="min-w-0"
                    style={{ gridColumn: 2, gridRow: index + 1 }}
                >
                    {renderContent(item, false)}
                </div>
            ))}

            {/* Colonne 3 : Remarque unique et fusionnée pour toute la séance */}
            <div
                data-session-cell="remark"
                style={{ gridColumn: 3, gridRow: `1 / span ${visualRowCount}` }}
            >
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onOpenRemark?.(items[0].indices); }}
                    title={t('remark.editTitle')}
                    aria-label={t('remark.editTitle')}
                    data-remark-cell="true"
                    data-add-label={remarkIsEmpty && onOpenRemark ? t('editor.addNote') : undefined}
                >
                    {(() => {
                      const { homeworkLine, otherRemark } = splitRemarkContent(displayRemark);
                      return (
                        <span className="editor-session-remark">
                          <RemarkEntries
                            homeworkLine={homeworkLine}
                            otherRemark={otherRemark}
                            annotations={visibleAnnotations}
                          />
                        </span>
                      );
                    })()}
                </button>
                <SessionDocuments documents={uniqueDates.flatMap(date => getSessionDocuments?.(date) ?? [])} onOpen={onOpenDocumentPreview}/>
            </div>
        </div>
    );
}, (previous, next) => {
    if (previous.items !== next.items || previous.onToggleSelect !== next.onToggleSelect
        || previous.onToggleSelectGroup !== next.onToggleSelectGroup
        || previous.editingKey !== next.editingKey
        || previous.focusKey !== next.focusKey
        || previous.onDoubleClickEdit !== next.onDoubleClickEdit || previous.onOpenDateModal !== next.onOpenDateModal
        || previous.onOpenRemark !== next.onOpenRemark || previous.showDescriptions !== next.showDescriptions
        || previous.sortable !== next.sortable
        || previous.descriptionTypes !== next.descriptionTypes || previous.searchQuery !== next.searchQuery
        || previous.getDateWarnings !== next.getDateWarnings || previous.getDateOrder !== next.getDateOrder
        || previous.getContentNumber !== next.getContentNumber || previous.newlyAddedIds !== next.newlyAddedIds
        || previous.getSessionAnnotation !== next.getSessionAnnotation
        || previous.getDocumentPreview !== next.getDocumentPreview
        || previous.getSessionDocuments !== next.getSessionDocuments
        || previous.onOpenDocumentPreview !== next.onOpenDocumentPreview) return false;
    return previous.items.every(item => previous.selectedKeys.has(item.key) === next.selectedKeys.has(item.key));
});

SessionGroupRow.displayName = 'SessionGroupRow';
