import { balancePrintLayout } from './pagination';

export type PrintOutcome = 'completed' | 'cancelled' | 'failed' | 'confirmation-required';

export async function preparePrintContent(root: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready.catch(() => undefined),
      new Promise<void>(resolve => window.setTimeout(resolve, 1_500)),
    ]);
  }
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    images.map(image =>
      image.decode
        ? image.decode().catch(() => undefined)
        : Promise.resolve(),
    ),
  );
  if (root.classList.contains('print-document')) {
    balancePrintLayout(root);
  }
}

export async function printDocument(): Promise<PrintOutcome> {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    return 'failed';
  }
  try {
    window.print();
    return 'confirmation-required';
  } catch {
    return 'failed';
  }
}
