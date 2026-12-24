import { normalizeGuideSearch } from '../../constants/guide/searchText';

/** Mots comparables entre une question et un texte : sans accents, chiffres unifiés, article arabe retiré. */
export const queryWords = (value: string): string[] => (normalizeGuideSearch(value)
  .replace(/[٠-٩]/g, char => String(char.charCodeAt(0) - 0x660)).match(/[\p{L}\p{N}]+/gu) ?? [])
  .map(word => word.replace(/^ال(?=\p{L}{3})/u, ''));

export const plainText = (value: string): string => queryWords(value).join(' ');
