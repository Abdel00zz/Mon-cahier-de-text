import React from 'react';
import { Button } from '@/components/ui/button';
import { AwardIcon, Book, CalendarCheck, CheckCheck, CircleAlert, Clock, FileSignature, FileText, GraduationCap, GripHorizontal, Home, ListChecks, ListTree, Network, Users } from '@/components/ui/icons';
import { ClipboardCheck, Presentation } from 'lucide-react';

type IconType = React.ComponentType<{ className?: string }>;

interface CategoryCardProps {
  icon: IconType;
  label: string;
  description?: string;
  onClick: () => void;
  disabled?: boolean;
  tooltip?: string;
}

const CategoryCard: React.FC<CategoryCardProps> = ({
  icon: Icon,
  label,
  description,
  onClick,
  disabled = false,
  tooltip,
}) => {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      className="content-category group h-auto w-full justify-start text-start"
      data-layout="tile"
      title={disabled ? tooltip : undefined}
    >
      <span className="content-category__icon" aria-hidden="true">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="content-category__text">
        <span className="content-category__label">{label}</span>
        {description && <span className="content-category__hint">{description}</span>}
        {disabled && tooltip && (
          <span className="content-category__hint content-category__hint--locked">
            <CircleAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{tooltip}</span>
          </span>
        )}
      </span>
    </Button>
  );
};

export interface ContentTypePickerProps {
  t: (key: string) => string;
  tc: (key: string) => string;
  typeName: (type: string) => string;
  offered: (type: string) => boolean;
  canAddSection: boolean;
  canAddSubsection: boolean;
  canAddSubsubsection: boolean;
  canAddItem: boolean;
  onSelect: (type: string) => void;
}

export const ContentTypePicker: React.FC<ContentTypePickerProps> = ({
  t, tc, typeName, offered, canAddSection, canAddSubsection, canAddSubsubsection, canAddItem, onSelect,
}) => (
        <div className="content-category-menu">
          {/* Group 1: Cours & Structures */}
          <div className="space-y-1.5">
            <h3 className="content-category-group">
              {t('addContent.groupStructures')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <CategoryCard
                icon={Book}
                label={tc('manageLessons.type.chapter')}
                onClick={() => onSelect('chapter')}
              />
              <CategoryCard
                icon={Network}
                label={t('addContent.section')}
                onClick={() => onSelect('section')}
                disabled={!canAddSection}
                tooltip={t('addContent.sectionTooltip')}
              />
              <CategoryCard
                icon={Network}
                label={t('addContent.subsection')}
                onClick={() => onSelect('subsection')}
                disabled={!canAddSubsection}
                tooltip={t('addContent.subsectionTooltip')}
              />
              <CategoryCard
                icon={Network}
                label={t('addContent.subsubsection')}
                onClick={() => onSelect('subsubsection')}
                disabled={!canAddSubsubsection}
                tooltip={t('addContent.subsubsectionTooltip')}
              />
              <CategoryCard
                icon={ListTree}
                label={t('addContent.item')}
                onClick={() => onSelect('item')}
                disabled={!canAddItem}
                tooltip={t('addContent.itemTooltip')}
              />
            </div>
          </div>

          {/* Group 2: Rédaction libre — un contenu hors plan, jamais un niveau de structure */}
          <div className="space-y-1.5">
            <h3 className="content-category-group">
              {t('addContent.groupFree')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <CategoryCard icon={GripHorizontal} label={t('addContent.free')} description={t('addContent.freeHelp')} onClick={() => onSelect('free')} />
            </div>
          </div>

          {/*
           * LES ÉPREUVES ET LEURS CORRECTIONS se créent ici : elles traversent
           * l'année et ne dépendent d'AUCUN chapitre — le bloc se pose à sa
           * date, jamais dans un plan de cours. Le tableau les CAPTE et la
           * feuille « Contrôle continu et activités » les reçoit alors : bloc
           * daté pour les épreuves écrites et l'oral, activité pour le
           * diagnostic, date de correction pour le devoir maison — contrat
           * dans docs/architecture/workflow-evaluations.md.
           * Le devoir à la maison, lui, ne se crée pas ici : il s'énonce dans
           * la REMARQUE de sa séance d'attribution, et la feuille le reçoit.
           */}

          {/* Group 3: Évaluations & Devoirs */}
          <div className="space-y-1.5">
            <h3 className="content-category-group">
              {t('addContent.groupAssessments')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <CategoryCard
                icon={ListChecks}
                label={tc('manageLessons.type.evaluation_diagnostic')}
                onClick={() => onSelect('evaluation_diagnostic')}
              />
              <CategoryCard
                icon={CalendarCheck}
                label={tc('manageLessons.type.controle_continu')}
                onClick={() => onSelect('controle_continu')}
              />
              <CategoryCard
                icon={Clock}
                label={tc('manageLessons.type.controle_court')}
                onClick={() => onSelect('controle_court')}
              />
              <CategoryCard
                icon={FileText}
                label={tc('manageLessons.type.controle_global')}
                onClick={() => onSelect('controle_global')}
              />
              <CategoryCard
                icon={Home}
                label={typeName('devoir_maison')}
                description={t('addContent.homeworkHelp')}
                onClick={() => onSelect('devoir_maison')}
              />
              <CategoryCard
                icon={Users}
                label={tc('manageLessons.type.oral')}
                onClick={() => onSelect('oral')}
              />
              {offered('colle') && (
                <CategoryCard
                  icon={Presentation}
                  label={tc('manageLessons.type.colle')}
                  onClick={() => onSelect('colle')}
                />
              )}
              {offered('examen_blanc') && (
                <CategoryCard
                  icon={FileSignature}
                  label={tc('manageLessons.type.examen_blanc')}
                  onClick={() => onSelect('examen_blanc')}
                />
              )}
              {offered('olympiade') && (
                <CategoryCard
                  icon={AwardIcon}
                  label={tc('manageLessons.type.olympiade')}
                  onClick={() => onSelect('olympiade')}
                />
              )}
              <CategoryCard
                icon={GraduationCap}
                label={tc('manageLessons.type.concours')}
                onClick={() => onSelect('concours')}
              />
            </div>
          </div>

          {/* Group 4: Corrections */}
          <div className="space-y-1.5">
            <h3 className="content-category-group">
              {t('addContent.groupCorrections')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <CategoryCard
                icon={CheckCheck}
                label={tc('manageLessons.type.correction_devoir_maison')}
                onClick={() => onSelect('correction_devoir_maison')}
              />
              <CategoryCard
                icon={ClipboardCheck}
                label={tc('manageLessons.type.correction_controle_continu')}
                onClick={() => onSelect('correction_controle_continu')}
              />
            </div>
          </div>
        </div>
);
