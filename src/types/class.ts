import type { Cycle, NotebookContentOrigin } from './base';

export interface ClassInfo {
  id: string;
  name: string; // Formerly className
  teacherName: string;
  subject: string;
  createdAt: string;
  /** Version des paramètres de classe, indépendante du contenu du cahier. */
  metadataUpdatedAt?: string;
  lastOpenedAt?: string;
  color: string;
  cycle?: Cycle; // optional for backward compatibility
  level?: string;   // classe / niveau pédagogique (ex: "3AC", "Tronc Commun", "1er Bac", "2ème Bac")
  branch?: string;  // filière / branche (ex: "Sciences Expérimentales", "Sciences Physiques", "Lettres")
  group?: string;   // numéro ou lettre de groupe (ex: "1", "2")
  /** @deprecated Legacy metadata preserved for old clients; progression only uses chapter title dates. */
  courseStartDate?: string;
  /** How the teacher started/replaced this notebook, not a claim about authorship of every row. */
  notebookContentOrigin?: NotebookContentOrigin;
}

/** Classe en cours de création : le gestionnaire complète l'identifiant, la
    date de création et la couleur. Source unique du contrat `addClass`. */
export type ClassDraft = Omit<ClassInfo, 'id' | 'createdAt' | 'color' | 'metadataUpdatedAt'> & { color?: string };

/** Identité d'une classe saisie par l'assistant de création (professeur comme
    direction). `level`, `branch` et `group` sont transmis en plus du nom
    affiché : les circuits officiels (plans de devoirs, liaisons de progression)
    les lisent sans re-deviner le nom. Voir `domain/classes/classLevelParts.ts`. */
export type ClassIdentityDraft = Pick<ClassInfo, 'name' | 'subject' | 'cycle' | 'level' | 'branch' | 'group'>;

