// Traductions fr — dateWarning.
export const messages: Record<string, string> = {
  'dateWarning.invalid': 'Cette date n’existe pas dans le calendrier.',
  'dateWarning.weeklyRest': 'Cette date tombe un dimanche (repos hebdomadaire). Confirmez s’il s’agit d’une séance exceptionnelle.',
  'dateWarning.notScheduled': 'Selon votre emploi du temps, vous n’enseignez pas « {className} » le {weekday}.',
  'dateWarning.holiday': 'Cette date correspond à un jour férié : {name}{estimate}.',
  'dateWarning.estimated': ' (date estimée)',
  'dateWarning.vacation': 'Cette date tombe pendant « {name} ».',
  'dateWarning.absence': 'Vous étiez absent à cette date{reason}.',
  'dateWarning.outOfYear': 'Cette date est en dehors de l’année scolaire {year}.',
  'dateWarning.outOfKnownYears': 'Cette date est hors des années scolaires couvertes par le calendrier.',
  'dateWarning.studyEnded': 'Les cours de cette classe se terminent le {date} selon le bulletin officiel.',
  'dateWarning.officialExam': 'Un examen officiel est prévu ce jour pour cette classe.',
  'dateWarning.beforePrevious': 'Cette date précède la séance du {date}. Préservez l’ordre chronologique.',
  'dateWarning.afterFollowing': 'Cette date suit la séance du {date}. Préservez l’ordre chronologique.',
};
