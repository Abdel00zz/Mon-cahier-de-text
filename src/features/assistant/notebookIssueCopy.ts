import type { AppLocale } from '../../types';
import type { ClassGuidance } from '../../domain/assistant/classGuidance';
import { bidiIsolate } from '../../lib/text/textDirection';
import type { CompanionMessage } from './companionMessage';
import { companionClassName } from './companionClassName';
import { companionDay } from './companionDay';

type Issue = Extract<ClassGuidance, { step: 'notebook-issue' }>;
interface Facts { title: string; date: string; previous: string }
/** `located` nomme l'endroit et le geste ; `general` sert quand la ligne n'a pas pu être retrouvée. */
interface IssueText { title: string; general: string; located: (facts: Facts) => string }

const COPY: Record<AppLocale, Record<Issue['issueCode'], IssueText> & { show: string; check: string; more: (n: string) => string }> = {
  fr: {
    show: 'Montrer la ligne', check: 'Ouvrir le cahier', more: n => `Autres passages concernés : ${n}.`,
    unclosedFormula: { title: 'Formule non fermée', general: 'une formule est ouverte par $ mais jamais refermée.',
      located: f => `dans ${f.title}, une formule est ouverte par $ mais jamais refermée. Ajoutez le $ manquant.` },
    outOfOrderSessions: { title: 'Dates dans le désordre', general: 'des dates ne suivent pas l’ordre du cours.',
      located: f => `${f.title} est daté du ${f.date}, mais le contenu qui le précède du ${f.previous}. Corrigez la date inexacte.` },
    duplicateBlocks: { title: 'Bloc en double', general: 'un bloc apparaît deux fois à l’identique.',
      located: f => `${f.title} apparaît deux fois à l’identique. Supprimez la copie si elle n’est pas voulue.` },
    emptyStructure: { title: 'Titre sans contenu', general: 'des titres attendent leur contenu. Complétez-les à votre rythme.',
      located: f => `${f.title} n’a pas encore de contenu. Complétez-le à votre rythme, ou retirez-le.` },
    controlCharacters: { title: 'Caractères invisibles', general: 'le texte collé contient des caractères invisibles.',
      located: f => `${f.title} contient des caractères invisibles, souvent dus à un copier-coller. Retapez ce passage.` },
  },
  ar: {
    show: 'إظهار السطر', check: 'فتح الدفتر', more: n => `مواضع أخرى معنية: ${n}.`,
    unclosedFormula: { title: 'صيغة غير مغلقة', general: 'توجد صيغة مفتوحة بعلامة $ دون إغلاق.',
      located: f => `في ${f.title} صيغة مفتوحة بعلامة $ دون إغلاق. أضف علامة $ الناقصة.` },
    outOfOrderSessions: { title: 'تواريخ غير مرتبة', general: 'توجد تواريخ لا تتبع ترتيب الدرس.',
      located: f => `تاريخ ${f.title} هو ${f.date}، بينما المحتوى السابق مؤرخ في ${f.previous}. صحّح التاريخ الخاطئ.` },
    duplicateBlocks: { title: 'عنصر مكرر', general: 'يوجد عنصر مكرر مرتين.',
      located: f => `${f.title} مكرر مرتين بالمحتوى نفسه. احذف النسخة إن لم تكن مقصودة.` },
    emptyStructure: { title: 'عنوان بلا محتوى', general: 'توجد عناوين تنتظر محتواها. أكملها حسب وتيرتك.',
      located: f => `${f.title} ما زال دون محتوى. أكمله حسب وتيرتك أو احذفه.` },
    controlCharacters: { title: 'رموز غير مرئية', general: 'يحتوي النص الملصق على رموز غير مرئية.',
      located: f => `يحتوي ${f.title} على رموز غير مرئية، غالباً بسبب النسخ واللصق. أعد كتابة هذا المقطع.` },
  },
  en: {
    show: 'Show the line', check: 'Open notebook', more: n => `Other passages affected: ${n}.`,
    unclosedFormula: { title: 'Unclosed formula', general: 'a formula is opened with $ but never closed.',
      located: f => `in ${f.title}, a formula is opened with $ but never closed. Add the missing $.` },
    outOfOrderSessions: { title: 'Dates out of order', general: 'some dates do not follow the order of the lesson.',
      located: f => `${f.title} is dated ${f.date}, but the item before it is dated ${f.previous}. Correct the wrong date.` },
    duplicateBlocks: { title: 'Repeated block', general: 'a block appears twice, word for word.',
      located: f => `${f.title} appears twice, word for word. Delete the copy unless you want it.` },
    emptyStructure: { title: 'Heading without content', general: 'some headings are waiting for content. Fill them in at your own pace.',
      located: f => `${f.title} has no content yet. Fill it in at your own pace, or remove it.` },
    controlCharacters: { title: 'Invisible characters', general: 'pasted text contains invisible characters.',
      located: f => `${f.title} contains invisible characters, often from pasting. Retype this passage.` },
  },
};
const quote = (title: string, locale: AppLocale) => locale === 'fr' ? `« ${bidiIsolate(title)} »` : locale === 'ar' ? `«${bidiIsolate(title)}»` : `“${bidiIsolate(title)}”`;

/** Ce qui ne va pas, où, et quoi faire : les trois à la fois, sans jamais accuser. */
export function notebookIssueMessage(guidance: Issue, locale: AppLocale): CompanionMessage {
  const copy = COPY[locale];
  const text = copy[guidance.issueCode];
  const { at, count } = guidance;
  const name = companionClassName(guidance.className, locale);
  const dated = guidance.issueCode !== 'outOfOrderSessions' || (at?.date && at.previousDate);
  const body = at?.title && dated ? text.located({ title: quote(at.title, locale),
    date: at.date ? companionDay(at.date, locale, 'long') : '', previous: at.previousDate ? companionDay(at.previousDate, locale, 'long') : '' }) : text.general;
  return { id: 'notebook-issue', title: text.title, detailEmphasis: name,
    detail: `${name} : ${body}${count > 1 ? ` ${copy.more(new Intl.NumberFormat(locale).format(count - 1))}` : ''}`,
    ...(at?.title ? { place: at.title } : {}),
    action: at ? copy.show : copy.check };
}
