import { normalizeGuideSearch } from '../../constants/guide/searchText';

/** Texte comparable : sans accents, en minuscules, chiffres unifiés. */
export const plainQuery = (value: string): string => normalizeGuideSearch(value)
  .replace(/[٠-٩]/g, char => String(char.charCodeAt(0) - 0x660));

/** L'article arabe ne distingue pas deux mots : « الفروض » et « فروض » se répondent. */
export const bareWord = (word: string): string => word.replace(/^ال(?=\p{L}{3})/u, '');

/** Mots comparables entre une question et un texte : sans accents, chiffres unifiés, article arabe retiré. */
export const queryWords = (value: string): string[] => (plainQuery(value).match(/[\p{L}\p{N}]+/gu) ?? []).map(bareWord);

export const plainText = (value: string): string => queryWords(value).join(' ');
