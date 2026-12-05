/** Hauteur utile d'une page A4 : 297 mm − 10 mm haut − 12 mm bas, en px CSS. */
const PRINT_PAGE_HEIGHT_PX = 275 * 96 / 25.4;

// Simulation fidèle de la fragmentation A4 et justification verticale.

interface FlowRow {
  height: number;
  avoid: boolean;
  keepWithNext?: boolean;
  itemGaps?: number;
  breaks?: readonly number[];
  /** Saut de page imposé avant la ligne (elle accompagne les signatures). */
  breakBefore?: boolean;
}

export interface FlowInput {
  pageHeight: number;
  leadHeight: number;
  headHeight: number;
  rows: readonly FlowRow[];
  trailerHeight: number;
}

interface FlowPage {
  rows: number[];
  split: number[];
  used: number;
  hasLead: boolean;
  hasTrailer: boolean;
}

export interface FlowResult {
  pages: FlowPage[];
  pageCount: number;
  lastRatio: number;
}
const MIN_FRAGMENT_PX = 36;

const keptHeight = (next: FlowRow, capacity: number): number =>
  next.avoid && next.height <= capacity ? next.height : Math.min(next.height, next.breaks?.[0] ?? MIN_FRAGMENT_PX * 2);

export function simulateFlow(input: FlowInput): FlowResult {
  const { pageHeight, headHeight, rows } = input;
  const pages: FlowPage[] = [];
  const freshCapacity = pageHeight - headHeight;
  let page: FlowPage = { rows: [], split: [], used: input.leadHeight + headHeight, hasLead: input.leadHeight > 0, hasTrailer: false };
  const newPage = (withHead = true) => {
    pages.push(page);
    page = { rows: [], split: [], used: withHead ? headHeight : 0, hasLead: false, hasTrailer: false };
  };
  const isEmpty = () => page.rows.length === 0 && page.split.length === 0;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const next = rows[index + 1];
    let remaining = Math.max(0, row.height);
    let consumed = 0;
    if (row.breakBefore && !isEmpty()) newPage();

    while (remaining > 0) {
      const room = pageHeight - page.used;
      // Un titre (`break-after: avoid`) part avec le début réel de la ligne
      // suivante : une séance insécable entière, sinon son premier élément.
      const tail = row.keepWithNext && next && consumed === 0 ? keptHeight(next, freshCapacity - row.height) : 0;
      if (remaining + tail <= room) {
        (consumed > 0 ? page.split : page.rows).push(index);
        page.used += remaining;
        break;
      }

      const splittable = !row.avoid || remaining > freshCapacity;
      let cut = 0;
      if (splittable && !(row.keepWithNext && !isEmpty())) {
        if (row.breaks) {
          for (const at of row.breaks) {
            const local = at - consumed;
            if (local > 0 && local < remaining && local <= room) cut = local;
          }
        } else if (room >= MIN_FRAGMENT_PX) {
          cut = room;
        }
        if (cut === 0 && isEmpty()) cut = Math.min(room, remaining);
      }

      if (cut > 0) {
        page.split.push(index);
        page.used += cut;
        consumed += cut;
        remaining -= cut;
      }
      else if (isEmpty()) {
        page.rows.push(index);
        page.used += remaining;
        break;
      }
      newPage();
    }
  }

  if (input.trailerHeight > 0) {
    if (page.used + input.trailerHeight > pageHeight && !isEmpty()) newPage(false);
    page.hasTrailer = true;
    page.used += input.trailerHeight;
  }
  pages.push(page);
  const last = pages[pages.length - 1];
  return { pages, pageCount: pages.length, lastRatio: Math.min(1, last.used / pageHeight) };
}

export interface SplitChoice {
  rows: FlowRow[];
  allowed: number[];
  flow: FlowResult;
}
export function chooseSessionSplits(input: FlowInput, maxVoidRatio = 0.16): SplitChoice {
  const rows = input.rows.map(row => ({ ...row }));
  const allowed: number[] = [];
  let flow = simulateFlow({ ...input, rows });

  for (let guard = 0; guard < rows.length; guard += 1) {
    let changed = false;
    for (let pageIndex = 0; pageIndex < flow.pages.length - 1; pageIndex += 1) {
      const slack = input.pageHeight - flow.pages[pageIndex].used;
      if (slack <= maxVoidRatio * input.pageHeight) continue;
      const nextPage = flow.pages[pageIndex + 1];
      const first = nextPage.split[0] ?? nextPage.rows[0];
      if (first === undefined) continue;
      const row = rows[first];
      if (!row.avoid || row.keepWithNext || !row.breaks?.length) continue;
      if (row.breaks[0] > slack) continue;
      row.avoid = false;
      allowed.push(first);
      changed = true;
      break;
    }
    if (!changed) break;
    flow = simulateFlow({ ...input, rows });
  }
  return { rows, allowed, flow };
}

export interface JustifyOptions {
  safety?: number;
  maxRowExtra?: number;
  maxItemExtra?: number;
  maxLeadExtra?: number;
  singlePageMinRatio?: number;
}

export interface JustifyPlan {
  rowExtra: number[];
  itemExtra: number[];
  leadExtra: number;
  trailerExtra: number;
}
export function justifyFlow(input: FlowInput, flow: FlowResult, options: JustifyOptions = {}): JustifyPlan {
  const safety = options.safety ?? 8;
  const maxRowExtra = options.maxRowExtra ?? 14;
  const maxItemExtra = options.maxItemExtra ?? 6;
  const maxLeadExtra = options.maxLeadExtra ?? 24;
  const singlePageMinRatio = options.singlePageMinRatio ?? 0.55;
  const rowExtra = input.rows.map(() => 0);
  const itemExtra = input.rows.map(() => 0);
  let leadExtra = 0;
  let trailerExtra = 0;
  const spread = (page: FlowPage, budget: number): number => {
    let slack = budget;
    if (slack <= 0) return 0;
    if (page.hasLead) {
      leadExtra = Math.min(maxLeadExtra, slack * 0.16);
      slack -= leadExtra;
    }
    if (page.rows.length > 0) {
      const each = Math.floor(Math.min(maxRowExtra, slack / page.rows.length) * 10) / 10;
      if (each > 0) {
        for (const index of page.rows) rowExtra[index] = each;
        slack -= each * page.rows.length;
      }
      const totalGaps = page.rows.reduce((sum, idx) => sum + (input.rows[idx]?.itemGaps ?? 0), 0);
      const perGap = slack > 1 && totalGaps > 0 ? Math.floor(Math.min(maxItemExtra, slack / totalGaps) * 10) / 10 : 0;
      if (perGap > 0) {
        for (const index of page.rows) if (input.rows[index]?.itemGaps) itemExtra[index] = perGap;
        slack -= perGap * totalGaps;
      }
    }
    return slack;
  };

  const last = flow.pages[flow.pages.length - 1];
  const residuals: number[] = [];
  for (const page of flow.pages.slice(0, -1)) {
    residuals.push(Math.max(0, spread(page, input.pageHeight - page.used - safety)));
  }

  const shortSingle = flow.pageCount === 1 && flow.lastRatio < singlePageMinRatio;
  const onlyTrailer = last.rows.length === 0 && last.split.length === 0;
  const budget = input.pageHeight - last.used - safety;
  if (!shortSingle && !onlyTrailer) {
    const sorted = [...residuals].sort((a, b) => a - b);
    const targetVoid = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
    // Les lignes de la dernière feuille gardent l'air des autres ; tout le
    // reste va au-dessus des signatures, qui se posent en bas de la page.
    const lastBudget = Math.max(0, budget - targetVoid);
    const consumed = lastBudget - spread(last, lastBudget);
    if (last.hasTrailer) trailerExtra = Math.max(0, Math.floor(budget - consumed));
  } else if (last.hasTrailer) {
    trailerExtra = Math.max(0, Math.floor(budget));
  }

  return { rowExtra, itemExtra, leadExtra: Math.floor(leadExtra), trailerExtra };
}

const trailerAlone = (flow: FlowResult): boolean => {
  const last = flow.pages[flow.pages.length - 1];
  return flow.pageCount > 1 && last.hasTrailer && last.rows.length === 0 && last.split.length === 0;
};

/** Marque la ligne qui doit accompagner les signatures ; null si rien ne s'y prête. */
export function trailerCompanion(flow: FlowResult, rows: readonly FlowRow[]): number | null {
  if (!trailerAlone(flow)) return null;
  const previous = flow.pages[flow.pages.length - 2];
  // Une ligne commencée sur une feuille antérieure ne peut pas être déplacée entière.
  let index = previous.rows.at(-1);
  if (index === undefined || previous.split.includes(index)) return null;
  while (index > 0 && rows[index - 1]?.keepWithNext && previous.rows.includes(index - 1)) index -= 1;
  // La feuille d'avant ne doit pas se vider : sinon le problème se déplace.
  return previous.rows.some(row => row < index!) || previous.split.length > 0 ? index : null;
}

function keepTrailerCompany(root: HTMLElement, flow: FlowResult): HTMLTableRowElement | null {
  const input = measureDomFlow(root);
  if (!input) return null;
  const index = trailerCompanion(flow, input.rows);
  const row = index === null ? undefined : bodyRows(root)[index];
  if (!row) return null;
  row.dataset.printBreakBefore = 'page';
  return row;
}

const AVOID_ROW = /\b(print-session-row|print-absence-row|print-chapter-row|print-separator-row)\b/;
const PAGE_SAFETY_PX = 14;
const MAX_EXPAND = 1.12;

const bodyRows = (root: HTMLElement): HTMLTableRowElement[] =>
  Array.from(root.querySelector<HTMLTableElement>('table.print-table')?.tBodies[0]?.rows ?? []);

export function measureDomFlow(root: HTMLElement): FlowInput | null {
  const table = root.querySelector<HTMLTableElement>('table.print-table');
  if (!table || typeof root.getBoundingClientRect !== 'function') return null;
  const rootRect = root.getBoundingClientRect();
  const tableRect = table.getBoundingClientRect();
  if (!rootRect.width || !tableRect) return null;
  const rows = bodyRows(root).map(row => {
    const rect = row.getBoundingClientRect();
    const items = Array.from(row.querySelectorAll<HTMLElement>('.print-session-item'));
    // Une séance ne se coupe qu'ENTRE deux éléments (chacun est insécable) :
    // simuler une coupe au pixel près laissait plus de blanc que prévu en bas
    // de page et repoussait les signatures seules sur une feuille de plus.
    const breaks = items.slice(1).map(item => item.getBoundingClientRect().top - rect.top).filter(at => at > 0 && at < rect.height);
    return {
      height: rect.height,
      avoid: AVOID_ROW.test(row.className) && row.dataset.printOversized !== 'true',
      keepWithNext: /\b(print-chapter-row|print-context-row)\b/.test(row.className),
      itemGaps: Math.max(0, items.length - 1),
      ...(breaks.length > 0 ? { breaks } : {}),
      ...(row.dataset.printBreakBefore === 'page' ? { breakBefore: true } : {}),
    };
  });
  return {
    pageHeight: PRINT_PAGE_HEIGHT_PX - PAGE_SAFETY_PX,
    leadHeight: Math.max(0, tableRect.top - rootRect.top),
    headHeight: table.tHead?.getBoundingClientRect().height ?? 0,
    rows,
    trailerHeight: Math.max(0, rootRect.bottom - tableRect.bottom),
  };
}

export function clearPrintBalance(root: HTMLElement): void {
  for (const row of bodyRows(root)) {
    row.style.removeProperty('--print-row-extra');
    row.style.removeProperty('--print-item-extra');
    delete row.dataset.printBreakBefore;
  }
  root.style.removeProperty('--print-lead-extra');
  root.style.removeProperty('--print-trailer-extra');
}

function applyJustifyPlan(root: HTMLElement, plan: JustifyPlan): void {
  bodyRows(root).forEach((row, index) => {
    const extra = plan.rowExtra[index] ?? 0;
    const item = plan.itemExtra[index] ?? 0;
    if (extra > 0) row.style.setProperty('--print-row-extra', `${extra}px`);
    if (item > 0) row.style.setProperty('--print-item-extra', `${item}px`);
  });
  if (plan.leadExtra !== 0) root.style.setProperty('--print-lead-extra', `${plan.leadExtra}px`);
  if (plan.trailerExtra > 0) root.style.setProperty('--print-trailer-extra', `${plan.trailerExtra}px`);
}
/** Plus grande valeur de [low, high] qui satisfait `ok` (supposé vrai en low), en 7 essais. */
function bisect(low: number, high: number, ok: (value: number) => boolean): number {
  for (let attempt = 0; attempt < 7; attempt += 1) {
    const middle = (low + high) / 2;
    if (ok(middle)) low = middle;
    else high = middle;
  }
  return low;
}

export function balancePrintLayout(root: HTMLElement): void {
  if (!root.isConnected || typeof root.querySelector !== 'function') return;
  const table = root.querySelector<HTMLTableElement>('table.print-table');
  if (!table) return;

  clearPrintBalance(root);
  const applyFactor = (factor: number) => root.style.setProperty('--print-fill', factor.toFixed(4));
  const flowAt = (factor: number) => {
    applyFactor(factor);
    const input = measureDomFlow(root);
    return input ? { input, flow: simulateFlow(input) } : null;
  };

  const base = flowAt(1);
  if (!base || base.input.rows.length === 0) return;

  const freshCapacity = base.input.pageHeight - base.input.headHeight - 2;
  bodyRows(root).forEach((row, index) => {
    if (/\bprint-session-row\b/.test(row.className)) {
      row.dataset.printOversized = String(base.input.rows[index].height > freshCapacity);
    }
  });

  let factor = 1;
  let mode: 'compact' | 'expand' | 'justify' = 'justify';
  const { pageCount, lastRatio } = base.flow;
  const compactThreshold = pageCount <= 3 ? 0.55 : 0.45;
  const minCompact = pageCount === 2 ? 0.80 : 0.84;

  // 1. Compactage : absorbe une dernière feuille peu remplie sur les précédentes.
  if (pageCount > 1 && lastRatio < compactThreshold) {
    root.style.setProperty('--print-lead-extra', '-6px');
    const floor = flowAt(minCompact);
    const fits = (trial: ReturnType<typeof flowAt>) => !!trial && trial.flow.pageCount < pageCount && trial.flow.lastRatio <= 0.96;
    if (fits(floor)) {
      factor = bisect(minCompact, 1, middle => fits(flowAt(middle)));
      mode = 'compact';
    } else {
      root.style.removeProperty('--print-lead-extra');
    }
  }

  // 2. Expansion : si le nombre de pages reste fixe et la dernière feuille
  //    manque de matière, on dilate légèrement pour y faire descendre 1–2 lignes.
  const canExpandMulti = mode !== 'compact' && pageCount > 1 && lastRatio < 0.86;
  const canExpandSingle = pageCount === 1 && lastRatio >= 0.55 && lastRatio < 0.88;
  if (canExpandMulti || canExpandSingle) {
    const best = bisect(1, MAX_EXPAND, middle => {
      const trial = flowAt(middle);
      return !!trial && trial.flow.pageCount === pageCount && trial.flow.lastRatio <= 0.95;
    });
    if (best > 1.005) {
      factor = best;
      mode = 'expand';
    }
  }

  let settled = flowAt(factor);
  if (!settled) return;
  // Signatures seules sur la dernière feuille : la dernière séance entière
  // (avec le titre qui la précède) les rejoint, jamais une page de visa vide.
  const pulled = keepTrailerCompany(root, settled.flow);
  if (pulled) {
    const retry = flowAt(factor);
    if (retry && !trailerAlone(retry.flow)) settled = retry;
    else { delete pulled.dataset.printBreakBefore; settled = flowAt(factor) ?? settled; }
  }
  const plan = justifyFlow(settled.input, settled.flow);
  if (mode === 'compact' && plan.leadExtra === 0) plan.leadExtra = -6;
  applyJustifyPlan(root, plan);

  // Contrôle final : la justification ne doit jamais créer de page
  // supplémentaire. À défaut, on renonce à l'air ajouté entre les lignes,
  // jamais à l'ancrage des signatures en bas de la dernière feuille.
  const grew = () => {
    const check = measureDomFlow(root);
    return !!check && simulateFlow(check).pageCount > settled.flow.pageCount;
  };
  if (grew()) {
    const breakRows = bodyRows(root).filter(row => row.dataset.printBreakBefore === 'page');
    clearPrintBalance(root);
    breakRows.forEach(row => { row.dataset.printBreakBefore = 'page'; });
    const anchorOnly = justifyFlow(settled.input, settled.flow, { maxRowExtra: 0, maxItemExtra: 0, maxLeadExtra: 0 });
    if (mode === 'compact') anchorOnly.leadExtra = -6;
    applyJustifyPlan(root, anchorOnly);
    if (grew()) clearPrintBalance(root);
  }

  root.dataset.printFillMode = mode;
  root.dataset.printFillFactor = factor.toFixed(3);
  root.dataset.printPages = String(settled.flow.pageCount);
}
