/**
 * Petit intitulé au-dessus du titre du robot. Il n'apporte rien quand il
 * répète le titre (« تثبيت التطبيق » au-dessus de « تثبيت التطبيق ») : on ne
 * l'affiche que s'il ajoute une information distincte.
 */
const fold = (value: string) => value
  .normalize('NFKD')
  .replace(/[̀-ًͯ-ٰٟ]/gu, '')
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[’'`]/gu, "'")
  .replace(/\s+/gu, ' ')
  .trim();

export function companionEyebrow(context: string | undefined, title: string): string | null {
  const label = context?.trim();
  if (!label) return null;
  const folded = fold(label);
  const heading = fold(title);
  if (!folded || folded === heading || heading.includes(folded)) return null;
  return label;
}
