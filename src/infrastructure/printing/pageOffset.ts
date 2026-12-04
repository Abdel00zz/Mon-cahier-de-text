import { measureDomFlow, simulateFlow, type FlowInput } from './pagination';

/**
 * Numérotation virtuelle des tirages partiels.
 *
 * Quand l'enseignant n'imprime que certaines séances (nouveautés ou sélection),
 * les feuilles rejoignent un classeur déjà commencé : la première page du
 * tirage doit porter le numéro qu'elle aurait dans le cahier complet. On
 * compose donc virtuellement le cahier entier (même gabarit A4, mêmes réglages)
 * et on compte les pages occupées par tout ce qui précède la première séance
 * retenue. Le tirage commence sur une feuille neuve : numéro = pages + 1.
 */

export interface PrintRowMarker {
    /** Dates de séance (AAAA-MM-JJ) portées par la ligne. */
    dates: readonly string[];
    /** Titre de structure non daté (chapitre, section) qui ouvre la séance suivante. */
    structural: boolean;
}

/** Index de la première ligne imprimée du tirage partiel, titres de contexte compris. */
export const firstSelectedRow = (markers: readonly PrintRowMarker[], selected: ReadonlySet<string>): number => {
    let index = markers.findIndex(marker => marker.dates.some(date => selected.has(date)));
    if (index < 0) return -1;
    // Les titres de chapitre/section qui ouvrent la séance sont réimprimés
    // avec elle : ils appartiennent au tirage, pas aux pages précédentes.
    while (index > 0 && markers[index - 1].structural && markers[index - 1].dates.length === 0) index -= 1;
    return index;
};

/** Pages entièrement ou partiellement occupées avant la première ligne retenue. */
export const pagesBeforeSelection = (input: FlowInput, markers: readonly PrintRowMarker[], selected: ReadonlySet<string>): number => {
    const first = firstSelectedRow(markers, selected);
    if (first <= 0) return 0;
    return simulateFlow({ ...input, rows: input.rows.slice(0, first), trailerHeight: 0 }).pageCount;
};

const readMarkers = (root: HTMLElement): PrintRowMarker[] =>
    Array.from(root.querySelector<HTMLTableElement>('table.print-table')?.tBodies[0]?.rows ?? []).map(row => ({
        dates: (row.dataset.printDates ?? '').split(',').filter(Boolean),
        structural: row.dataset.printStructural === 'true',
    }));

/**
 * Premier numéro de page du tirage partiel, mesuré sur la composition virtuelle
 * du cahier complet (`root`). Renvoie 1 lorsque rien ne précède la sélection.
 */
export const measurePageNumberStart = (root: HTMLElement, selectedDates: Iterable<string>): number => {
    const input = measureDomFlow(root);
    if (!input) return 1;
    return pagesBeforeSelection(input, readMarkers(root), new Set(selectedDates)) + 1;
};

/**
 * Prépare la composition virtuelle montée hors écran (`.print-measure`) puis
 * calcule le premier numéro. Jamais bloquant : en cas d'échec, le tirage
 * reprend la numérotation à 1 plutôt que d'empêcher l'impression.
 */
export const resolveVirtualPageStart = async (
    selectedDates: readonly string[],
    prepare: (root: HTMLElement) => Promise<void>,
): Promise<number> => {
    const root = document.querySelector<HTMLElement>('.print-document.print-measure');
    if (!root) return 1;
    try {
        await prepare(root);
        return measurePageNumberStart(root, selectedDates);
    } catch {
        return 1;
    }
};
