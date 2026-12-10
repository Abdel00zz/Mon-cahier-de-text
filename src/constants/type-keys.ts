/* ── Mappings de types de contenu (sans dépendance React) ───────────────────
 * Ces maps sont volontairement « pures » : elles n'importent ni React ni
 * icônes, afin d'être consommables aussi bien par le front (badges, listes)
 * que par le pipeline d'import JSON (côté navigateur ET fonctions cloud).
 */

export const TYPE_MAP: { [key: string]: string } = {
  'definition': 'définition', 'définition': 'définition', 'def': 'définition', 'déf': 'définition',
  'theorem': 'théorème', 'théorème': 'théorème', 'theoreme': 'théorème', 'th': 'théorème',
  'proposition': 'proposition', 'prop': 'proposition',
  'lemma': 'lemme', 'lemme': 'lemme', 'lem': 'lemme',
  'corollary': 'corollaire', 'corollaire': 'corollaire', 'corol': 'corollaire', 'cor': 'corollaire',
  'consequence': 'conséquence', 'conséquence': 'conséquence', 'cons': 'conséquence',
  'rule': 'règle', 'regle': 'règle', 'règle': 'règle',
  'remark': 'remarque', 'remarque': 'remarque', 'rem': 'remarque',
  'proof': 'preuve', 'preuve': 'preuve', 'prv': 'preuve', 'dem': 'preuve', 'dém': 'preuve', 'demonstration': 'preuve', 'démonstration': 'preuve',
  'example': 'exemple', 'exemple': 'exemple', 'ex': 'exemple',
  'exercise': 'exercice', 'exercice': 'exercice', 'exo': 'exercice',
  'activity': 'activité', 'activité': 'activité', 'activite': 'activité', 'act': 'activité',
  'application': 'application', 'app': 'application', 'appli': 'application',
  // SVT & Physique (communs)
  'observation': 'observation', 'obs': 'observation',
  'comparaison': 'comparaison', 'comparison': 'comparaison', 'comp': 'comparaison',
  'experience': 'expérience', 'expérience': 'expérience', 'exp': 'expérience',
  'interpretation': 'interprétation', 'interprétation': 'interprétation', 'interp': 'interprétation',
  'conclusion': 'conclusion', 'concl': 'conclusion',
  'methode': 'méthode', 'méthode': 'méthode', 'method': 'méthode', 'meth': 'méthode', 'méth': 'méthode',
  // SVT
  'introduction': 'introduction', 'intro': 'introduction',
  'classification': 'classification', 'classif': 'classification',
  'structure': 'structure', 'struct': 'structure',
  'fonction': 'fonction', 'function': 'fonction', 'fonc': 'fonction',
  'mecanisme': 'mécanisme', 'mécanisme': 'mécanisme', 'mechanism': 'mécanisme', 'mec': 'mécanisme', 'méc': 'mécanisme',
  'processus': 'processus', 'process': 'processus', 'proc': 'processus',
  // Physique
  'propriete': 'propriété', 'propriété': 'propriété', 'property': 'propriété', 'propr': 'propriété', 'proprio': 'propriété',
  'grandeur': 'grandeur', 'quantity': 'grandeur', 'grand': 'grandeur',
  'relation': 'relation', 'rel': 'relation',
  'loi': 'loi', 'law': 'loi',
  'principe': 'principe', 'principle': 'principe', 'princ': 'principe',
  'protocole': 'protocole', 'protocol': 'protocole', 'proto': 'protocole',
  'modele': 'modèle', 'modèle': 'modèle', 'model': 'modèle', 'mod': 'modèle',
  'securite': 'sécurité', 'sécurité': 'sécurité', 'safety': 'sécurité', 'sec': 'sécurité', 'séc': 'sécurité'
};

/**
 * Sigle affiché dans la pastille. Trois à quatre lettres, sans point final
 * (invisible à 7 px, mais encombrant), sans ambiguïté entre voisins :
 * EX = exemple, EXO = exercice. Le nom complet reste dans l'info-bulle,
 * et la couleur de famille distingue déjà notions / résultats / pratique.
 */
export const BADGE_TEXT_MAP: { [key: string]: string } = {
  'définition': 'DÉF',
  'théorème': 'THM',
  'proposition': 'PROP',
  'lemme': 'LEM',
  'corollaire': 'COR',
  'conséquence': 'CONS',
  'règle': 'RÈGLE',
  'remarque': 'REM',
  'preuve': 'DÉM',
  'exemple': 'EX',
  'exercice': 'EXO',
  'activité': 'ACT',
  'application': 'APP',
  'introduction': 'INTRO',
  'observation': 'OBS',
  'comparaison': 'COMP',
  'classification': 'CLASS',
  'structure': 'STRUCT',
  'fonction': 'FONC',
  'mécanisme': 'MÉCA',
  'processus': 'PROC',
  'méthode': 'MÉTH',
  'expérience': 'EXP',
  'interprétation': 'INTERP',
  'conclusion': 'CONCL',
  'propriété': 'PROPR',
  'grandeur': 'GRAND',
  'relation': 'REL',
  'loi': 'LOI',
  'principe': 'PRINC',
  'protocole': 'PROTO',
  'modèle': 'MOD',
  'sécurité': 'SÉC'
};

// Palette artistique, élégante et moderne : teintes subtiles et nobles,
// contrastes de galerie éditoriale avec bordure de précision.
const BADGE_BLUE = 'bg-[#e6f0fa] text-[#24588a] border-[#c9dff4] dark:bg-[#122842] dark:text-[#8fc3ff]';
const BADGE_NEUTRAL = 'bg-[#f4f5f7] text-[#3e444e] dark:bg-[#20252d] dark:text-[#cbd5e1]';
const BADGE_RED = 'bg-[#fbe9e7] text-[#993931] border-[#f2cbc6] dark:bg-[#381614] dark:text-[#fca597]';
const BADGE_PURPLE = 'bg-[#f3ebfa] text-[#573d80] border-[#dfd0f0] dark:bg-[#30243d] dark:text-[#dfc8f4]';
const BADGE_GREEN = 'bg-[#e5f4ec] text-[#236b45] border-[#c4e5d2] dark:bg-[#122b1c] dark:text-[#8de3a6]';
// Joyaux d'écran : turquoise (exemples) et ambre doré (remarques).
const BADGE_TEAL = 'bg-[#e2f3f1] text-[#1d6762] border-[#c2e4e0] dark:bg-[#0f2a28] dark:text-[#7fd8cf]';
const BADGE_AMBER = 'bg-[#fbf0db] text-[#87560f] border-[#f1dcb2] dark:bg-[#33250d] dark:text-[#f2c675]';

/** Interne : les surfaces passent par `contentBadgeClass`, pas par la palette. */
const BADGE_COLOR_MAP: { [key: string]: string } = {
    // Bleu : notions et repères de départ (Déf.)
    'définition': BADGE_BLUE,
    'introduction': BADGE_BLUE,
    // Gris perle : démonstration et annotations neutres (Dém.)
    'preuve': BADGE_NEUTRAL,
    'remarque': BADGE_AMBER,
    'méthode': BADGE_NEUTRAL,
    'protocole': BADGE_NEUTRAL,
    // Rouge rosé : résultats, propriétés et relations
    'théorème': BADGE_RED,
    'proposition': BADGE_RED,
    'lemme': BADGE_RED,
    'corollaire': BADGE_RED,
    'conséquence': BADGE_RED,
    'règle': BADGE_RED,
    'propriété': BADGE_RED,
    'relation': BADGE_RED,
    'loi': BADGE_RED,
    'principe': BADGE_RED,
    'sécurité': BADGE_RED,
    // Vert menthe : exemples, activité et mise en pratique (Act./App.)
    'activité': BADGE_PURPLE,
    'application': BADGE_GREEN,
    'exemple': BADGE_TEAL,
    'exercice': BADGE_GREEN,
    'expérience': BADGE_GREEN,
    'observation': BADGE_GREEN,
    'comparaison': BADGE_GREEN,
    'classification': BADGE_GREEN,
    'interprétation': BADGE_GREEN,
    'conclusion': BADGE_GREEN,
    'structure': BADGE_GREEN,
    'fonction': BADGE_GREEN,
    'mécanisme': BADGE_GREEN,
    'processus': BADGE_GREEN,
    'modèle': BADGE_GREEN,
    'grandeur': BADGE_GREEN,
};

/**
 * Same semantic family on paper, with a light palette independent of the screen theme.
 * The screen-only jewels keep their paper family: teal prints green, amber neutral.
 */
export const contentBadgeTone = (type: string): 'blue' | 'red' | 'green' | 'purple' | 'neutral' => {
  const color = BADGE_COLOR_MAP[type];
  return color === BADGE_PURPLE ? 'purple' : color === BADGE_BLUE ? 'blue' : color === BADGE_RED ? 'red' : (color === BADGE_GREEN || color === BADGE_TEAL) ? 'green' : 'neutral';
};

/**
 * Forme commune des pastilles de type (Déf., Th., Ex.…).
 *
 * La géométrie (corps 10 px, rembourrage 6 px en ligne, 34 px de largeur au
 * minimum) vit dans la classe `.content-badge` d'`index.css`, partagée par
 * l'éditeur, la modale de séance et les réglages. Un lavis de couleur seul,
 * sans liseré ni anneau.
 */
export const contentBadgeClass = (type?: string): string =>
  `content-badge inline-flex items-center justify-center rounded-none border-0 font-bold uppercase shadow-none ${(type && BADGE_COLOR_MAP[type]) || 'bg-muted text-muted-foreground'}`;

export const BADGE_TOOLTIP_MAP: { [key: string]: string } = {
  'activité': 'Activité (recherche / découverte)',
  'définition': 'Définition',
  'théorème': 'Théorème',
  'proposition': 'Proposition',
  'lemme': 'Lemme',
  'corollaire': 'Corollaire',
  'conséquence': 'Conséquence',
  'règle': 'Règle',
  'remarque': 'Remarque',
  'preuve': 'Démonstration / Preuve',
  'exemple': 'Exemple',
  'exercice': 'Exercice',
  'application': "Exercice d'application",
  'introduction': 'Introduction',
  'observation': 'Observation',
  'comparaison': 'Comparaison',
  'classification': 'Classification',
  'structure': 'Structure',
  'fonction': 'Fonction',
  'mécanisme': 'Mécanisme',
  'processus': 'Processus',
  'méthode': 'Méthode',
  'expérience': 'Expérience',
  'interprétation': 'Interprétation',
  'conclusion': 'Conclusion',
  'propriété': 'Propriété',
  'grandeur': 'Grandeur',
  'relation': 'Relation',
  'loi': 'Loi',
  'principe': 'Principe',
  'protocole': 'Protocole',
  'modèle': 'Modèle',
  'sécurité': 'Consigne de sécurité',
};

/**
 * Code de matière affiché dans la SECONDE ligne d'une cellule d'emploi du temps.
 * Le nom complet reste dans l'info-bulle du créneau et dans le menu déroulant ;
 * ici, seule la lisibilité de la case compte (largeur mobile très contrainte).
 */
export const SUBJECT_ABBREV_MAP: Record<string, string> = {
  'Mathématiques': 'Maths',
  'Physique': 'PC',
  'Physique-Chimie': 'PC',
  'Chimie': 'Chimie',
  'SVT': 'SVT',
  'Sciences de la Vie': 'SVT',
  'Sciences de la Vie et de la Terre': 'SVT',
  'Sciences de l’Ingénieur': 'SI',
  'Économie': 'SEG',
  'Sciences Économiques et Gestion': 'SEG',
  'Informatique': 'Info',
  'Français': 'FR',
  'Arabe': 'AR',
  'Anglais': 'EN',
  'Espagnol': 'ES',
  'Allemand': 'DE',
  'Italien': 'IT',
  'Philosophie': 'Philo',
  'Histoire-Géographie': 'HG',
  'Éducation Islamique': 'Islam',
  'Éducation Physique et Sportive': 'EPS',
  'Traduction': 'Trad.',
  'Langue Amazighe': 'Amazighe',
  'Arts Appliqués': 'Arts app.',
  'Éducation Artistique': 'Arts vis.',
  'Éducation Musicale': 'Musique',
  'Sciences Agronomiques': 'Agro',
  'Sciences et Technologies Électriques': 'STE',
  'Sciences et Technologies Mécaniques': 'STM',
  'Droit': 'Droit',
  'Comptabilité et Mathématiques Financières': 'Compta',
};

/** Normalise un type importé (alias FR/EN, accents) vers la clé canonique. */
export const normalizeContentType = (type: string): string =>
  TYPE_MAP[(type || '').toLowerCase()] || type;
