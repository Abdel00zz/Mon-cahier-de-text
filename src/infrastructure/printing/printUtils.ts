import { hasMathSyntax } from '../../lib/text/math';
import { activeContentTypography, contentFontRequests } from '../../constants/contentTypography';
import { balancePrintLayout } from './pagination';

export type PrintOutcome = 'completed' | 'confirmation-required' | 'cancelled' | 'failed';

/** Le navigateur ne dit pas si l'impression a eu lieu : l'enseignant confirme ensuite. */
export const printDocument = async (): Promise<PrintOutcome> => {
  try {
    if (typeof window.print !== 'function') return 'failed';
    window.print();
    return 'confirmation-required';
  } catch {
    return 'failed';
  }
};

/** Prepare the measurable A4 document; never silently send raw TeX to paper. */
export const preparePrintContent = async (root: HTMLElement, timeoutMs = 12000): Promise<void> => {
  let timer: number | undefined;
  try {
    const prepare = (async () => {
      if (!root.isConnected || root.getBoundingClientRect().width === 0) throw new Error('Print surface is not measurable');
      // This also loads ordinary text fonts when the document contains no formula.
      // Faces du style typographique choisi : la pagination mesure le texte réel.
      if (document.fonts?.load) {
        await Promise.all(contentFontRequests(activeContentTypography(), '10pt', { print: true })
          // Hors ligne, une instance statique jamais mise en cache retombe sur
          // la face variable de l'écran : l'impression ne s'arrête pas pour autant.
          .map(({ descriptor, sample }) => document.fonts.load(descriptor, sample).catch(() => [])));
      }
      await document.fonts?.ready;
      // KaTeX has already composed the formula during React's render. There is
      // no global typesetPromise to wait for. Ignore its MathML TeX annotations
      // while checking that no unrendered formula would be sent to paper.
      if (root.querySelector('.katex-error')) throw new Error('Invalid print formula');
      const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */);
      let plainText = '';
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.parentElement?.closest('.katex')) plainText += node.textContent ?? '';
      }
      if (hasMathSyntax(plainText)) throw new Error('Unrendered print formula');
      await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.decode()));
      if (!root.isConnected) throw new Error('Print surface detached');
      // A session taller than an A4 body must fragment; ordinary sessions stay together.
      const pageBodyHeight = 275 * 96 / 25.4;
      const headerHeight = root.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      for (const row of root.querySelectorAll<HTMLElement>('.print-session-row')) {
        row.dataset.printOversized = String(row.getBoundingClientRect().height > pageBodyHeight - headerHeight - 2);
      }
      balancePrintLayout(root);
    })();
    await Promise.race([
      prepare,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Print preparation timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
};
