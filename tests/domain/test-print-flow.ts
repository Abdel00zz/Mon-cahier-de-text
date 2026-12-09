import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  balancePrintLayout,
  chooseSessionSplits,
  justifyFlow,
  simulateFlow,
  trailerCompanion,
  type FlowInput,
} from '../../src/infrastructure/printing/pagination';
import { formatPrintDate, splitPrintDates } from '../../src/features/editor/printViewModel';

const page = 1000;
const base = (rows: FlowInput['rows'], extra: Partial<FlowInput> = {}): FlowInput => ({
  pageHeight: page, leadHeight: 200, headHeight: 40, rows, trailerHeight: 90, ...extra,
});

test('une séance insécable qui ne tient pas passe entière à la page suivante, en-tête répété', () => {
  const flow = simulateFlow(base([{ height: 500, avoid: true }, { height: 400, avoid: true }]));
  assert.equal(flow.pageCount, 2);
  assert.deepEqual(flow.pages[0].rows, [0]);
  assert.deepEqual(flow.pages[1].rows, [1]);
  assert.equal(flow.pages[1].used, 40 + 400 + 90, 'thead répété + ligne + signatures');
  assert.ok(flow.pages[1].hasTrailer);
});

test('une ligne libre se fragmente au lieu de laisser un trou', () => {
  const flow = simulateFlow(base([{ height: 600, avoid: true }, { height: 400, avoid: false }]));
  assert.deepEqual(flow.pages[0].split, [1]);
  assert.deepEqual(flow.pages[1].split, [1]);
  assert.equal(flow.pages[0].used, page);
});

test('une séance plus haute qu’une page se fragmente, jamais de boucle infinie', () => {
  const flow = simulateFlow(base([{ height: 2500, avoid: true }], { trailerHeight: 0 }));
  assert.ok(flow.pageCount >= 3);
});

test('un titre de chapitre ou de section de contexte ne reste jamais seul en bas de page', () => {
  const flow = simulateFlow(base([
    { height: 700, avoid: true },
    { height: 40, avoid: true, keepWithNext: true },
    { height: 300, avoid: true },
  ]));
  assert.deepEqual(flow.pages[1].rows, [1, 2]);
});

test('les signatures insécables ouvrent une page sans en-tête de tableau', () => {
  const flow = simulateFlow(base([{ height: 740, avoid: true }], { trailerHeight: 100 }));
  assert.equal(flow.pageCount, 2);
  assert.equal(flow.pages[1].used, 100);
});

test('justification : les lignes de la dernière page gardent l’air des autres, les signatures se posent en bas', () => {
  const rows = [
    { height: 690, avoid: true, itemGaps: 2 },
    { height: 860, avoid: true, itemGaps: 3 },
    { height: 500, avoid: true, itemGaps: 1 },
  ];
  const input = base(rows);
  const flow = simulateFlow(input);
  assert.equal(flow.pageCount, 3);
  const plan = justifyFlow(input, flow, { safety: 8 });
  const ends = flow.pages.map(p => p.used
    + p.rows.reduce((sum, row) => sum + plan.rowExtra[row] + plan.itemExtra[row] * (rows[row].itemGaps ?? 0), 0)
    + (p.hasLead ? plan.leadExtra : 0) + (p.hasTrailer ? plan.trailerExtra : 0));
  ends.forEach((end, index) => assert.ok(end <= page - 8 + 0.5, `page ${index + 1} ne déborde pas (${end})`));
  assert.ok(Math.abs(ends[2] - (page - 8)) <= 1, `signatures au pied de la dernière feuille (${ends[2]})`);
  assert.ok(plan.trailerExtra > 0, 'les signatures descendent');
  assert.ok(plan.rowExtra.every(extra => extra <= 14), 'air plafonné : jamais d’aspect étiré');
});

test('un tirage partiel d’une page peu remplie n’est pas étiré, mais le visa reste en bas', () => {
  const input = base([{ height: 120, avoid: true }]);
  const flow = simulateFlow(input);
  const plan = justifyFlow(input, flow);
  assert.deepEqual(plan.rowExtra, [0], 'les séances gardent leur hauteur naturelle');
  assert.equal(plan.trailerExtra, Math.floor(page - flow.pages[0].used - 8), 'signatures au pied de la page');
});

test('une séance longue ne se coupe qu’entre deux éléments, comme le navigateur', () => {
  // 600 px libres sous l'en-tête : la coupe tombe sur la dernière frontière ≤ place restante.
  const flow = simulateFlow(base([{ height: 900, avoid: false, breaks: [250, 520, 790] }], { trailerHeight: 0 }));
  assert.equal(flow.pages[0].used, 200 + 40 + 520, 'pas de coupe au pixel au milieu d’un exercice');
  assert.equal(flow.pages[1].used, 40 + 380);
});

test('un titre de chapitre part avec la séance entière qui le suit, pas seulement 72 px', () => {
  const flow = simulateFlow(base([
    { height: 560, avoid: true },
    { height: 40, avoid: true, keepWithNext: true },
    { height: 200, avoid: true },
  ], { trailerHeight: 0 }));
  // 200 + 40 + 560 + 40 = 840 : le titre tiendrait, pas la séance de 200 px.
  assert.deepEqual(flow.pages[1].rows, [1, 2]);
});

test('signatures seules sur une feuille : la dernière séance (et son titre) les rejoint', () => {
  const rows = [{ height: 300, avoid: true }, { height: 30, avoid: true, keepWithNext: true }, { height: 400, avoid: true }];
  const input = base(rows, { trailerHeight: 100 });
  const flow = simulateFlow(input);
  assert.equal(flow.pageCount, 2);
  assert.deepEqual(flow.pages[1].rows, [], 'situation de départ : visa seul');
  const index = trailerCompanion(flow, rows);
  assert.equal(index, 1, 'le titre accompagne sa séance');
  const moved = rows.map((row, i) => (i === index ? { ...row, breakBefore: true } : row));
  const after = simulateFlow({ ...input, rows: moved });
  assert.equal(after.pageCount, 2, 'aucune feuille de plus');
  assert.deepEqual(after.pages[1].rows, [1, 2]);
  assert.ok(after.pages[1].hasTrailer);
  // Une seule séance sur la feuille d'avant : la déplacer viderait cette feuille.
  const single = [{ height: 800, avoid: true }];
  assert.equal(trailerCompanion(simulateFlow(base(single, { trailerHeight: 100 })), single), null);
});

test('coupe intelligente : autorise une coupe aux frontières d’éléments uniquement si le trou dépasse le seuil', () => {
  const input = base([
    { height: 550, avoid: true },
    { height: 350, avoid: true, breaks: [100, 200, 300] },
  ]);
  const split = chooseSessionSplits(input, 0.16);
  assert.deepEqual(split.allowed, [1]);
  assert.equal(split.flow.pages[0].used, 990);
});

test('cellule date multi-séances : découpe proprement deux ou plusieurs dates en FR et AR', () => {
  assert.deepEqual(splitPrintDates(formatPrintDate('Du 2026-09-14 au 2026-09-21', false)), ['14/09/2026', '21/09/2026']);
  assert.deepEqual(splitPrintDates(formatPrintDate('2026-09-14 et 2026-09-21', false)), ['14/09/2026', '21/09/2026']);
  assert.deepEqual(splitPrintDates(formatPrintDate('14/09/2026 و 21/09/2026', true)), ['14/09/2026', '21/09/2026']);
  assert.deepEqual(splitPrintDates(formatPrintDate('2026-09-14', false)), ['14/09/2026']);
});

test('balancePrintLayout : compacte une 2e page presque vide (mode nouvelles séances / sélection)', () => {
  let fill = 1;
  const baseHeights = [220, 220, 220, 160];
  const makeRow = (baseH: number) => {
    const props = new Map<string, string>();
    return {
      className: 'print-session-row new-date-row',
      dataset: {} as Record<string, string>,
      style: {
        setProperty: (k: string, v: string) => { props.set(k, v); },
        removeProperty: (k: string) => { props.delete(k); },
        getPropertyValue: (k: string) => props.get(k) ?? '',
      },
      // Deux éléments par séance : une frontière de coupe à mi-hauteur.
      querySelectorAll: () => [{ getBoundingClientRect: () => ({ top: 0 }) }, { getBoundingClientRect: () => ({ top: baseH * fill / 2 }) }],
      getBoundingClientRect: () => ({
        top: 0,
        height: baseH * fill + parseFloat(props.get('--print-row-extra') ?? '0') + parseFloat(props.get('--print-item-extra') ?? '0'),
      }),
    };
  };
  const rows = baseHeights.map(makeRow);
  const rootProps = new Map<string, string>();
  const table = {
    tHead: { getBoundingClientRect: () => ({ height: 32 }) },
    tBodies: [{ rows }],
    getBoundingClientRect: () => {
      const lead = 180 * fill + parseFloat(rootProps.get('--print-lead-extra') ?? '0');
      const bodyH = rows.reduce((s, r) => s + r.getBoundingClientRect().height, 0);
      return { top: lead, bottom: lead + 32 + bodyH };
    },
  };
  const root = {
    isConnected: true,
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (k: string, v: string) => {
        rootProps.set(k, v);
        if (k === '--print-fill') fill = parseFloat(v);
      },
      removeProperty: (k: string) => { rootProps.delete(k); },
    },
    getBoundingClientRect: () => {
      const tr = table.getBoundingClientRect();
      const trailer = 72 * fill + parseFloat(rootProps.get('--print-trailer-extra') ?? '0');
      return { width: 718, top: 0, bottom: tr.bottom + trailer };
    },
    querySelector: (sel: string) => sel === 'table.print-table' ? table : null,
  };

  balancePrintLayout(root as unknown as HTMLElement);
  assert.equal(root.dataset.printFillMode, 'compact');
  assert.equal(root.dataset.printPages, '1');
  assert.ok(Number(root.dataset.printFillFactor) < 1 && Number(root.dataset.printFillFactor) >= 0.8);
});

test('finition du papier : filets exacts, barres de fraction de TeX, fontes du style choisi', () => {
  const rules = readFileSync('src/features/editor/printRules.css', 'utf8');
  const base = ['print.css', 'printRows.css'].map(file => readFileSync(`src/features/editor/${file}`, 'utf8')).join('\n');
  // Chrome arrondit une bordure au pixel (0,75 pt) : aucun filet du tableau n'est une bordure.
  assert.doesNotMatch(base, /border-(top|bottom|inline-end):\s*var\(--print-(hair|rule-w|frame-w)\)/);
  assert.doesNotMatch(base, /border: var\(--print-frame-w\)/);
  // Cartouches : la bordure garde sa place, transparente ; le cadre est tracé dedans.
  assert.match(rules, /border-image: linear-gradient\(transparent, transparent\) 1 !important;[^}]*inset 0 0 0 var\(--frame-w/);
  assert.match(rules, /\.print-table :is\(th, td\) \{[^}]*box-shadow:[^}]*inset/);
  assert.match(rules, /tr:has\(\+ tr\.new-date-row\)/, 'un seul filet entre deux séances, jamais doublé sous l’en-tête');
  assert.match(rules, /\[dir='rtl'\] \{ --print-end: 1; \}/, 'colonnes tracées du bon côté en arabe');
  // Barres de fraction : encre du texte, 0,04 em de la formule (règle de TeX).
  assert.match(rules, /@property --print-math-rule \{ syntax: '<length>'; inherits: true;/);
  assert.match(rules, /\.frac-line[^{]*\{[^}]*border-bottom-color: currentColor !important;[^}]*scaleY\(calc\(var\(--print-math-rule\) \/ 1px\)\)/);
  // Texte : encre noire pleine, coupure selon la langue du document.
  assert.match(base, /--print-ink: #000;/);
  assert.match(rules, /hyphens: auto;/);
  assert.match(readFileSync('src/features/editor/PrintView.tsx', 'utf8'), /lang=\{isRtlPrint \? 'ar' : 'fr'\}/);
  // Les rôles de fonte sont redéclarés sur chaque élément orienté : le papier suit
  // le style typographique choisi (titres, corps), les repères sont en chasse fixe.
  assert.match(base, /\.print-document :is\(\[dir\], \[lang\], \[data-content-direction\]\) \{[^}]*--font-display: var\(--content-font-display\);[^}]*--font-feedback:/);
  assert.match(base, /--content-font-latin: var\(--typo-latin-body\), var\(--typo-arabic-body\), sans-serif;/);
  assert.match(base, /--content-font-display: var\(--typo-latin-display\), var\(--typo-arabic-display\), sans-serif;/);
  assert.match(base, /\.print-document \.print-item-kind \{[^}]*font-family: var\(--font-mono\);/, 'sigles DÉF, EXO en chasse fixe');
  assert.match(base, /\.print-document \.editor-type-subsection > bdi \{[^}]*font-family: var\(--font-mono\);/, 'repères 1, 2… en chasse fixe');
  assert.doesNotMatch(base, /Latin Modern/, 'plus de fonte de composition imposée');
});
