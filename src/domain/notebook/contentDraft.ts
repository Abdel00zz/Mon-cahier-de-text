import type { LessonItem, TopLevelItem, Section, SubSection, SubSubSection } from '../../types';
import { FREE_TYPE } from './freeLineType';
import { extractDateRange } from '../evaluations/notebookSyncBridge';

export type EditableContent = LessonItem | TopLevelItem | Section | SubSection | SubSubSection;
export type ContentDraft = Partial<Pick<LessonItem, 'type' | 'number' | 'page' | 'title' | 'description' | 'date'>> & {
  name?: string;
  endDate?: string;
};
export type ContentField = 'type' | 'number' | 'page' | 'title' | 'name' | 'description' | 'date';

/** Un contrat de champs pour créer, réinitialiser et enregistrer, avec prise en charge
 * des dates (notamment les plages 'de XX à YY' pour les évaluations diagnostiques). */
export function contentFields(
  type: string,
  titleOnly = false,
  titleField: 'title' | 'name' = 'title',
  includeDate = false,
): ContentField[] {
  if (titleOnly) return includeDate ? [titleField, 'date'] : [titleField];
  const base = type === FREE_TYPE ? ['type', 'title', 'description'] : ['type', 'number', 'page', 'title', 'description'];
  return includeDate ? ([...base, 'date'] as ContentField[]) : (base as ContentField[]);
}

export function createContentDraft(item: EditableContent, titleOnly = false, titleField: 'title' | 'name' = 'title'): ContentDraft {
  const source = item as unknown as Record<string, unknown>;
  // Renaming must never copy or normalize dates from the selected occurrence.
  if (titleOnly) return { [titleField]: String(source[titleField] ?? '') };
  const hasDate = Boolean(source.date !== undefined || 'date' in source);
  const rawDate = typeof source.date === 'string' ? source.date : undefined;
  const { startDate, endDate } = extractDateRange(rawDate);
  const fields = contentFields(String(source.type ?? ''), titleOnly, titleField, hasDate);
  const draft = Object.fromEntries(fields.map(field => [field, source[field] ?? ''])) as ContentDraft;
  if (startDate !== undefined) draft.date = startDate;
  if (endDate !== undefined) draft.endDate = endDate;
  return draft;
}

export function contentDraftChanged(draft: ContentDraft, original: ContentDraft): boolean {
  const fields = contentFields(
    String(original.type ?? ''),
    'name' in original || !('type' in original),
    'name' in original ? 'name' : 'title',
    true,
  );
  const fieldChanged = fields.some(field => String(draft[field] ?? '') !== String(original[field] ?? ''));
  if (fieldChanged) return true;
  return String(draft.endDate ?? '') !== String(original.endDate ?? '');
}

const INPUT_FIELDS = ['title', 'name', 'description', 'number', 'page', 'date', 'endDate'] as const;
const text = (draft: ContentDraft, field: keyof ContentDraft) => String(draft[field] ?? '');

/** Ce qui a réellement été écrit par rapport au formulaire proposé. Le type choisi, seul, n'est pas une saisie. */
export const contentInput = (draft: ContentDraft, proposed: ContentDraft): ContentDraft =>
  Object.fromEntries(INPUT_FIELDS.filter(field => text(draft, field) !== text(proposed, field)).map(field => [field, draft[field] ?? '']));

/** Changer de type en cours de route : le nouveau formulaire reprend ce qu'il sait montrer, le reste attend. */
export function splitContentInput(typed: ContentDraft, fields: readonly ContentField[]): { shown: ContentDraft; waiting: ContentDraft } {
  const { name, title = name, ...rest } = typed;
  const titleField = fields.includes('name') ? 'name' : 'title';
  const entries = Object.entries({ ...rest, [titleField]: title }).filter(([, value]) => value);
  const visible = (field: string) => fields.includes((field === 'endDate' ? 'date' : field) as ContentField);
  return {
    shown: Object.fromEntries(entries.filter(([field]) => visible(field))),
    waiting: Object.fromEntries(entries.filter(([field]) => !visible(field))),
  };
}

/** Seuls les champs modifiés partent à l'enregistrement : les autres gardent la valeur la plus récente du cahier. */
export function contentChanges(draft: ContentDraft, original: ContentDraft): ContentDraft {
  const datesChanged = text(draft, 'date') !== text(original, 'date') || text(draft, 'endDate') !== text(original, 'endDate');
  return Object.fromEntries(Object.entries(draft).filter(([field, value]) => field === 'date' || field === 'endDate'
    ? datesChanged : String(value ?? '') !== text(original, field as keyof ContentDraft)));
}
