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

const contentBadgeRank = (normalizedType: string): ContentBadgeRank =>
  BADGE_RANK_MAP[normalizedType] ?? 'method';

interface ContentKindBadgeProps {
  normalizedType: string;
  badgeText: string;
  className: string;
  displayNumber?: string;
  fullTooltip: string;
}

/**
 * Cartouche typographique haute DPI tracé en SVG à cadre unique, sans arrondi
 * ni double bordure (DÉF, THM, PROPR, REM, ACT, EXO, EX, APP, DÉM…).
 * Le `<svg>` fonctionne en pixels CSS 1:1 (sans viewBox) : filet net à 1 px
 * sur 1x et 1 pixel physique Retina sur 2x+ sans aucune déformation.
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
      <svg className="editor-badge-frame print:hidden" aria-hidden="true" focusable="false">
        <rect
          className="editor-badge-rect"
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="var(--badge-bg)"
          stroke="var(--badge-stroke)"
          shapeRendering="crispEdges"
        />
      </svg>
      <span className="editor-badge-code">{badgeText}</span>
      {displayNumber ? <bdi dir="ltr" className="editor-badge-num ms-px font-bold lg:ms-0.5">{displayNumber}</bdi> : null}
      {/* Lecteurs d'écran : la nature en toutes lettres, pas seulement l'abréviation. */}
      <span className="sr-only">{fullTooltip}</span>
    </Badge>
  );
});

ContentKindBadge.displayName = 'ContentKindBadge';
