import type { AppLocale } from '../../types';
import type { ContentSuggestion } from '../../domain/assistant/contentSuggestion';
import { companionClassName } from './companionClassName';
import type { CompanionMessage } from './companionCopy';

type ContentSituation = 'empty' | 'personal' | 'predefined' | 'imported' | 'assigned' | 'unknown';
type Phrase = (name: string) => string;
// Des affirmations, jamais des questions ; ni prix ni nom de messagerie : le bouton dit où l'échange a lieu.
const phrases: Record<AppLocale, Record<ContentSituation, readonly Phrase[]>> = {
  fr: {
    empty: [
      n => `Le cahier de ${n} attend ses premiers cours. L’équipe peut le préparer avec vous, à partir du programme officiel ou de vos propres supports.`,
      n => `Pour démarrer avec ${n}, l’équipe peut vous proposer des séances prêtes à l’emploi, ajustées à votre façon d’enseigner.`,
    ],
    personal: [
      n => `Vos cours de ${n} vous ressemblent. L’équipe peut les compléter par des exercices et des fiches préparés dans le même esprit.`,
      n => `Pour ${n}, l’équipe peut préparer des évaluations et des activités alignées sur votre approche.`,
    ],
    predefined: [
      n => `Le programme de ${n} est en place. L’équipe peut en adapter les leçons et les exercices à votre rythme.`,
      n => `Pour ${n}, l’équipe peut préparer des cours adaptés et des activités sur mesure, à partir de ce dont vous avez besoin.`,
    ],
    imported: [
      n => `Vos supports importés pour ${n} peuvent devenir des séances structurées, enrichies d’exercices. L’équipe s’en charge avec vous.`,
      n => `L’équipe peut adapter vos supports importés au rythme de ${n}, séance par séance.`,
    ],
    assigned: [
      n => `Pour les prochaines séances avec ${n}, l’équipe peut préparer des devoirs et des exercices adaptés à votre progression.`,
      n => `Les prochains chapitres de ${n} peuvent s’accompagner d’activités préparées sur mesure par l’équipe.`,
    ],
    unknown: [
      n => `L’équipe peut préparer des cours, des fiches ou des exercices adaptés à ${n}.`,
      n => `Pour adapter ou enrichir les contenus de ${n}, l’équipe est à votre disposition.`,
    ],
  },
  ar: {
    empty: [
      n => `دفتر قسم ${n} ينتظر أولى دروسه. يمكن للفريق إعداده معك انطلاقاً من البرنامج الرسمي أو من وثائقك الخاصة.`,
      n => `لبداية موفّقة مع قسم ${n}، يمكن للفريق أن يقترح عليك حصصاً جاهزة تناسب طريقتك في التدريس.`,
    ],
    personal: [
      n => `دروسك لقسم ${n} تحمل بصمتك. يمكن للفريق إكمالها بتمارين وملخصات بالروح نفسها.`,
      n => `لقسم ${n}، يمكن للفريق إعداد فروض وأنشطة تنسجم مع مقاربتك.`,
    ],
    predefined: [
      n => `برنامج قسم ${n} جاهز. يمكن للفريق تكييف دروسه وتمارينه مع إيقاعك.`,
      n => `لقسم ${n}، يمكن للفريق إعداد دروس مكيّفة وأنشطة على المقاس حسب ما تحتاجه.`,
    ],
    imported: [
      n => `وثائقك المستوردة لقسم ${n} يمكن أن تصبح حصصاً منظّمة غنية بالتمارين. يتكفّل الفريق بذلك معك.`,
      n => `يمكن للفريق تكييف وثائقك المستوردة مع إيقاع قسم ${n}، حصة بعد حصة.`,
    ],
    assigned: [
      n => `للحصص القادمة مع قسم ${n}، يمكن للفريق إعداد فروض وتمارين تناسب تدرّجك.`,
      n => `الفصول القادمة لقسم ${n} يمكن أن ترافقها أنشطة يعدّها الفريق على المقاس.`,
    ],
    unknown: [
      n => `يمكن للفريق إعداد دروس أو ملخصات أو تمارين مكيّفة لقسم ${n}.`,
      n => `لتكييف محتوى قسم ${n} أو إثرائه، الفريق رهن إشارتك.`,
    ],
  },
  en: {
    empty: [
      n => `The notebook for ${n} is waiting for its first lessons. The team can prepare it with you, from the official curriculum or your own materials.`,
      n => `To get started with ${n}, the team can suggest ready-to-use lessons suited to the way you teach.`,
    ],
    personal: [
      n => `Your lessons for ${n} reflect your style. The team can complement them with exercises and worksheets in the same spirit.`,
      n => `For ${n}, the team can prepare assessments and activities aligned with your approach.`,
    ],
    predefined: [
      n => `The curriculum for ${n} is in place. The team can adapt its lessons and exercises to your pace.`,
      n => `For ${n}, the team can prepare adapted lessons and custom activities, based on what you need.`,
    ],
    imported: [
      n => `Your imported materials for ${n} can become structured lessons with exercises. The team handles it with you.`,
      n => `The team can adapt your imported materials to the pace of ${n}, lesson by lesson.`,
    ],
    assigned: [
      n => `For your next lessons with ${n}, the team can prepare homework and exercises suited to your progress.`,
      n => `The next chapters of ${n} can come with activities prepared to measure by the team.`,
    ],
    unknown: [
      n => `The team can prepare lessons, worksheets or exercises tailored to ${n}.`,
      n => `To adapt or enrich the content of ${n}, the team is at your disposal.`,
    ],
  },
};

/** Variants stay stable throughout a day; renders and cloud updates never shuffle the text. */
export function contentSuggestionMessage(suggestion: ContentSuggestion, locale: AppLocale, day: string): CompanionMessage {
  const name = companionClassName(suggestion.target.name, locale);
  const situation: ContentSituation = suggestion.evidence.empty ? 'empty'
    : suggestion.origin !== 'unknown' ? suggestion.origin
    : suggestion.evidence.assignedCount > 0 ? 'assigned' : 'unknown';
  const variants = phrases[locale][situation];
  let hash = 0;
  for (const char of `${suggestion.target.id}:${situation}:${day}`) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return {
    id: `content:${suggestion.target.id}:${situation}`,
    title: locale === 'ar' ? 'محتوى مخصص لقسمك' : locale === 'en' ? 'Tailored class content' : 'Un contenu adapté à votre classe',
    detail: variants[hash % variants.length](name), detailEmphasis: name,
    context: name,
  };
}
