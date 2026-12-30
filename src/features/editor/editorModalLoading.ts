/**
 * Un chargeur par fenêtre de l'éditeur : `lazy` l'appelle à l'ouverture, le
 * préchargement au repos (app/prefetch) l'appelle avant. L'import est mis en
 * cache : le module n'est demandé qu'une fois.
 */
export const editorModals = {
  dataTransfer: () => import('./modals/DataTransferModal'),
  manageLessons: () => import('./modals/ManageLessonsModal'),
  guide: () => import('@/features/guide/GuideModal'),
  assignDate: () => import('./modals/AssignDateModal'),
  content: () => import('./modals/ContentModal'),
  evaluations: () => import('@/features/evaluations/ClassEvaluationsSheet'),
};

/** Les fenêtres du quotidien : dater, ajouter, gérer, échanger. Les autres ont déjà leur écran. */
export const preloadEditorModals = () => Promise.all([
  editorModals.assignDate(), editorModals.content(), editorModals.manageLessons(), editorModals.dataTransfer(),
]);
