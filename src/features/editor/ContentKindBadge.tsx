import React from 'react';
import { Badge } from '@/components/ui/badge';
import { textDirectionAttribute } from '@/lib/text/textDirection';

type ContentBadgeRank =
  | 'theorem'
  | 'definition'
  | 'property'
  | 'remark'
  | 'activity'
  | 'practice'
  | 'example'
  | 'method';

const BADGE_RANK_MAP: Record<string, ContentBadgeRank> = {
  'théorème': 'theorem',
  'corollaire': 'theorem',
  'lemme': 'theorem',
  'définition': 'definition',
  'propriété': 'property',
  'proposition': 'property',
  'règle': 'property',
  'loi': 'property',
  'principe': 'property',
  'relation': 'property',
  'conséquence': 'property',
  'sécurité': 'property',
  'introduction': 'property',
  'remarque': 'remark',
  'activité': 'activity',
  'exercice': 'practice',
  'application': 'practice',
  'exemple': 'example',
  'expérience': 'example',
  'observation': 'example',
  'comparaison': 'example',
  'classification': 'example',
  'interprétation': 'example',
  'conclusion': 'example',
  'structure': 'example',
  'fonction': 'example',
  'mécanisme': 'example',
  'processus': 'example',
  'modèle': 'example',
  'grandeur': 'example',
  'preuve': 'method',
  'méthode': 'method',
  'protocole': 'method',
};

export const contentBadgeRank = (normalizedType: string): ContentBadgeRank =>
  BADGE_RANK_MAP[normalizedType] ?? 'method';

interface ContentKindBadgeProps {
  normalizedType: string;
  badgeText: string;
  className: string;
  displayNumber?: string;
  fullTooltip: string;
}

/**
 * Pastille DÉF, THM, EXO… : un aplat net sans contour ni arrondi. Sa couleur
 * vient de la nature du contenu, posée sur la ligne (`data-kind`, tableTokens.css).
 */
export const ContentKindBadge: React.FC<ContentKindBadgeProps> = React.memo(({
  normalizedType,
  badgeText,
  className,
  displayNumber,
  fullTooltip,
}) => {
  const rank = contentBadgeRank(normalizedType);

  return (
    <Badge
      variant="secondary"
      dir={textDirectionAttribute(badgeText) ?? 'ltr'}
      className={className}
      data-content-type={normalizedType}
      data-badge-rank={rank}
      data-content-number={displayNumber ?? ''}
      data-tippy-content={fullTooltip}
    >
      <span>{badgeText}</span>
      {displayNumber ? <bdi dir="ltr">{displayNumber}</bdi> : null}
      {/* Lecteurs d'écran : la nature en toutes lettres, pas seulement l'abréviation. */}
      <span className="sr-only">{fullTooltip}</span>
    </Badge>
  );
});

ContentKindBadge.displayName = 'ContentKindBadge';
