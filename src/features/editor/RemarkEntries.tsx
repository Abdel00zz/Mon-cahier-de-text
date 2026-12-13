import React from 'react';
import { textDirectionAttribute } from '@/lib/text/textDirection';
import { renderDescriptionWithBold } from '@/components/typography/textFormat';

const STRUCTURED_LIST_RE = /\\begin\{(?:itemize|enumerate|description)\}/;
const EXPLICIT_MARKER_RE = /^(?:[•·▪▫◦‣⁃\-–—*]|\d+[.)]|[a-zA-Z][.)])\s+/;

const splitRemarkLines = (text?: string | null): string[] => {
  if (!text || !text.trim()) return [];
  if (STRUCTURED_LIST_RE.test(text)) return [text.trim()];
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
};

interface RemarkEntriesProps {
  homeworkLine?: string | null;
  otherRemark?: string | null;
  annotations?: readonly string[];
  showMain?: boolean;
}

/**
 * Affiche les remarques d'une séance en texte libre (sans boîte ni cadre) :
 * - 1 remarque : texte simple, sans puce ;
 * - 2 remarques ou plus (lignes multiples, devoir + note ou annotations) :
 *   liste à puces sobre avec retrait aligné en LTR comme en RTL.
 */
export const RemarkEntries: React.FC<RemarkEntriesProps> = React.memo(({
  homeworkLine,
  otherRemark,
  annotations = [],
  showMain = true,
}) => {
  const hw = showMain && homeworkLine?.trim() ? homeworkLine.trim() : undefined;
  const remarkLines = showMain ? splitRemarkLines(otherRemark) : [];
  const cleanAnnotations = annotations
    .flatMap(entry => entry.split(/\r?\n/).map(line => line.trim()))
    .filter(Boolean);
  const totalCount = (hw ? 1 : 0) + remarkLines.length + cleanAnnotations.length;
  const bulleted = totalCount >= 2;
  const bulletFor = (line: string): 'true' | undefined =>
    bulleted && !STRUCTURED_LIST_RE.test(line) && !EXPLICIT_MARKER_RE.test(line) ? 'true' : undefined;

  if (totalCount === 0) return null;

  return (
    <>
      {hw && (
        <span
          data-session-homework="true"
          data-remark-bullet={bulletFor(hw)}
          dir={textDirectionAttribute(hw)}
          className="editor-session-note block w-full whitespace-pre-line break-words text-start text-[11px] font-semibold leading-snug text-muted-foreground"
        >
          {hw}
        </span>
      )}
      {remarkLines.map((line, index) => (
        <div
          key={`remark-${index}-${line.slice(0, 24)}`}
          data-remark-bullet={bulletFor(line)}
          dir={textDirectionAttribute(line)}
          className="editor-type-remark w-full whitespace-pre-wrap break-words text-start font-semibold leading-snug text-foreground/80 text-xs sm:text-sm"
        >
          {renderDescriptionWithBold(line)}
        </div>
      ))}
      {cleanAnnotations.map((annotation, index) => (
        <span
          key={`ann-${index}-${annotation.slice(0, 24)}`}
          data-session-annotation="true"
          data-remark-bullet={bulletFor(annotation)}
          dir={textDirectionAttribute(annotation)}
          className="editor-session-note mt-0.5 block w-full whitespace-pre-line break-words text-start text-[11px] font-semibold leading-snug text-muted-foreground"
        >
          {annotation}
        </span>
      ))}
    </>
  );
});

RemarkEntries.displayName = 'RemarkEntries';
