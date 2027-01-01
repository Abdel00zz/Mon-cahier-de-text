import { instantLazy } from '@/lib/instantLazy';

/**
 * Un chargeur par fenêtre de l'éditeur : demandé à l'ouverture, ou avant
 * par le préchargement au repos (app/prefetch). Une fenêtre préparée s'ouvre
 * sans écran d'attente.
 */
export const editorModals = {
  dataTransfer: instantLazy(() => import('./modals/DataTransferModal').then(module => module.DataTransferModal)),
  manageLessons: instantLazy(() => import('./modals/ManageLessonsModal').then(module => module.ManageLessonsModal)),
  guide: instantLazy(() => import('@/features/guide/GuideModal').then(module => module.GuideModal)),
  assignDate: instantLazy(() => import('./modals/AssignDateModal').then(module => module.AssignDateModal)),
  content: instantLazy(() => import('./modals/ContentModal').then(module => module.ContentModal)),
  evaluations: instantLazy(() => import('@/features/evaluations/ClassEvaluationsSheet').then(module => module.ClassEvaluationsSheet)),
};

/** Les fenêtres du quotidien : dater, ajouter, gérer, échanger. Les autres ont déjà leur écran. */
export const preloadEditorModals = () => Promise.all([
  editorModals.assignDate.preload(), editorModals.content.preload(), editorModals.manageLessons.preload(), editorModals.dataTransfer.preload(),
]);
