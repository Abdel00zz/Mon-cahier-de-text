import { assessmentAbsencesByDate } from '@/domain/evaluations/assessmentAbsences';
import { hasOnlyPristineStarterDiagnostic } from '@/domain/notebook/starterDiagnostic';
import { buildAbsenceSessions, withAbsenceRows, absenceRemarkGroups } from '@/domain/notebook/absenceSessions';
import { normalizeDateForMerge } from '@/domain/notebook/classSessionDates';
import React, { useMemo, useRef } from 'react';
import './print.css';
import './printRows.css';
import { printLayoutStyle } from '@/infrastructure/printing/printLayout';
import { usePrintFill } from './hooks/usePrintFill';
import { collectSessionDates } from '@/infrastructure/printing/printMeta';
import { visibleNotebookRows } from '@/domain/evaluations/homeworkPlacement';
import { ContentRenderer } from './ContentRenderer';
import { buildContentNumbers } from '@/domain/notebook/contentNumbering';
import { indicesKey } from '@/domain/notebook/lessonRows';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { buildSessionActivityRemarks, remarksForSessionDates } from '@/domain/evaluations/sessionActivityRemarks';
import { translateLocaleMessage } from '@/i18n/messages';
import { getAcademyById } from '@/domain/classes/moroccoEducation';
import { isArabicText, renderDescriptionWithBold } from '@/components/typography/textFormat';
import { textDirectionAttribute } from '@/lib/text/textDirection';
import { formatLocalizedClassDisplayName } from '@/constants';
import { appendUniqueActivityAnnotations, isPrintContext, isPrintHidden, printPageRule, printRowDates, STRUCTURAL_TYPES, formatPrintDate, splitPrintDates, getSchoolYearLabel, type FlatDataItem, type PrintRow, type PrintViewProps } from './printViewModel';

// Props interfaces

// Main component
export const PrintView: React.FC<PrintViewProps> = React.memo(({ lessonsData: sourceLessons, annotationLessons, sessionAnnotations, absenceSessions: suppliedAbsences, classInfo, config, contentDirection, newlyAddedIds, pageNumbers = true, colorContent = false, headerMode = 'first', textSize = 'm', lineSpacing = 'normal', preview = false, measure = false, pageNumberStart = 1 }) => {
    const lessonsData = useMemo(() => hasOnlyPristineStarterDiagnostic(sourceLessons) ? [] : sourceLessons, [sourceLessons]);
    const printRootRef = useRef<HTMLDivElement>(null);
    usePrintFill(printRootRef, [lessonsData, config, textSize, lineSpacing, headerMode, colorContent, preview]);
    const containsArabic = (text: string): boolean => /[\u0600-\u06FF]/.test(text || '');
    const isArabicClassName = containsArabic(classInfo.name);

    // Titres déjà présents dans le classeur (tirage partiel) : ni ligne ni place.
    const flatData = useMemo(() => visibleNotebookRows(lessonsData).filter(row => !isPrintHidden(row)), [lessonsData]);

    const absenceSessions = useMemo(() => suppliedAbsences ?? buildAbsenceSessions(config, classInfo.id, lessonsData),
        [suppliedAbsences, config.absences, config.timetable, config.timetableClock, classInfo.id, lessonsData]);
    const coursePrintRows = useMemo<PrintRow[]>(() => {
        const rows: PrintRow[] = [];
        let sessionDate: string | null = null;
        let sessionNormalizedDate: string | null = null;
        let sessionItems: FlatDataItem[] = [];

        const flushSession = () => {
            if (sessionDate && sessionItems.length > 0) {
                rows.push({ kind: 'session', date: sessionDate, items: sessionItems });
            }
            sessionDate = null;
            sessionNormalizedDate = null;
            sessionItems = [];
        };

        flatData.forEach((item) => {
            const itemDate = item.data.date;
            const normalized = normalizeDateForMerge(itemDate);
            if (!itemDate || !normalized) {
                flushSession();
                rows.push({ kind: 'single', item });
                return;
            }

            if (sessionNormalizedDate && sessionNormalizedDate !== normalized) {
                flushSession();
            }

            sessionNormalizedDate = normalized;
            sessionDate = itemDate;
            sessionItems.push(item);
        });

        flushSession();
        return rows;
    }, [flatData]);

    const printRows = useMemo(() => withAbsenceRows(coursePrintRows, absenceSessions,
        row => row.kind === 'session' ? [row.date] : row.item.data.date ? [row.item.data.date] : []), [coursePrintRows, absenceSessions]);
    const printDates = useMemo(() => collectSessionDates(lessonsData, absenceSessions), [lessonsData, absenceSessions]);
    const firstPrintDate = printDates[0];
    const lastPrintDate = printDates[printDates.length - 1];
    const isRtlPrint = contentDirection === 'rtl' || isArabicClassName;
    const academy = getAcademyById(config.academyRegion);
    const province = academy?.provinces.find(item => item.id === config.educationProvince);

    const academyLine = isRtlPrint
        ? (academy ? `الأكاديمية الجهوية للتربية والتكوين · ${academy.arabicLabel}` : 'الأكاديمية الجهوية للتربية والتكوين')
        : (academy ? `Académie Régionale d’Éducation et de Formation · ${academy.label}` : 'Académie Régionale d’Éducation et de Formation');

    const provinceLine = isRtlPrint
        ? (province ? `المديرية الإقليمية: ${province.arabicLabel}` : 'المديرية الإقليمية')
        : (province ? `Direction provinciale de ${province.label}` : 'Direction provinciale');

    const periodLabel = firstPrintDate && lastPrintDate
        ? `${formatDateDDMMYYYY(firstPrintDate)} – ${formatDateDDMMYYYY(lastPrintDate)}`
        : (isRtlPrint ? 'لا توجد حصص مؤرخة' : 'Aucune séance datée');
    const schoolYearLabel = getSchoolYearLabel(config.schoolYearStart, firstPrintDate);

    const isNewItem = (item: FlatDataItem): boolean =>
        !!(item.data._tempId && newlyAddedIds.includes(item.data._tempId));

    // Le papier porte la même numérotation que l'écran.
    const contentNumbers = React.useMemo(
        () => buildContentNumbers(lessonsData, config.contentNumbering ?? true),
        [lessonsData, config.contentNumbering],
    );

    const renderPrintContent = (item: FlatDataItem) => (
            <ContentRenderer
                data={item.data}
                indices={item.indices}
                elementType={item.elementType}
                isPrint={true}
                // Un titre repris pour situer une séance choisie ne réimprime
                // pas son propre contenu : seul le titre sert de repère.
                showDescriptions={isPrintContext(item) ? false : config.printDescriptionMode === 'all' ? true : config.printDescriptionMode === 'none' ? false : undefined}
                descriptionTypes={config.printDescriptionTypes}
                contentNumber={contentNumbers.get(indicesKey(item.indices))}
            />

    );

    const absencesLookup = useMemo(() => assessmentAbsencesByDate(config, classInfo.id, annotationLessons ?? sourceLessons),
        [config.assessmentAbsences, config.assessmentDates, config.manualAssessments, config.removedAssessments, classInfo.id, annotationLessons, sourceLessons]);

    /*
     * Contrôle des cahiers, remédiation et oral : les activités se lisent dans la REMARQUE de la
     * séance du même jour, jamais comme un contenu ajouté au cahier. Même règle
     * que sur l'écran (module de domaine partagé), et la langue du papier suit la
     * direction du contenu imprimé — comme les autres libellés de cette feuille.
     */
    const sessionActivities = useMemo(() => {
        const printLocale = isRtlPrint ? 'ar' : 'fr';
        const separator = isRtlPrint ? '، ' : ', ';
        return sessionAnnotations ?? buildSessionActivityRemarks(config, classInfo.id,
            (key, values) => translateLocaleMessage(printLocale, key, values), separator, annotationLessons ?? lessonsData);
    }, [sessionAnnotations, config, classInfo.id, isRtlPrint, lessonsData, annotationLessons]);

    const collectSessionRemarks = (items: FlatDataItem[], sessionDate?: string): string[] => {        const seen = new Set<string>();
        const remarks: string[] = [];

        items.forEach((item) => {
            const remark = typeof item.data.remark === 'string' ? item.data.remark.trim() : '';
            if (remark && !seen.has(remark)) {
                seen.add(remark);
                remarks.push(remark);
            }
        });

        // Report automatique des absents selon la Note 255
        if (sessionDate && absencesLookup.has(sessionDate)) {
            const names = absencesLookup.get(sessionDate)!;
            if (names.length > 0) {
                const prefix = isRtlPrint ? 'الغياب: ' : 'Absents : ';
                const sep = isRtlPrint ? '، ' : ', ';
                const absenceRemark = `${prefix}${names.join(sep)}`;
                const alreadyIncluded = remarks.some((r) => r.includes('الغياب') || r.toLowerCase().includes('absent'));
                if (!alreadyIncluded && !seen.has(absenceRemark)) {
                    seen.add(absenceRemark);
                    remarks.push(absenceRemark);
                }
            }
        }

        // Les activités partagent la remarque de leur séance, sans toucher
        // au contenu du cours ni répéter une note déjà saisie par l'enseignant.
        appendUniqueActivityAnnotations(remarks, remarksForSessionDates(sessionActivities, sessionDate));

        return remarks;
    };

    /* Une séance sur plusieurs jours : dates empilées, reliées par « et » / « و »,
       pour ne jamais déborder sur le filet de la colonne. */
    const renderPrintDate = (rawDate: string) => {
        const dates = splitPrintDates(formatPrintDate(rawDate, isRtlPrint));
        if (dates.length === 1) return <span className="print-date-text">{dates[0]}</span>;
        return (
            <span className="print-date-text">
                <span className="print-date-stack" data-count={dates.length}>
                    {dates.map((date, index) => (
                        <React.Fragment key={`${date}-${index}`}>
                            {index > 0 && <span className="print-date-join" aria-hidden="true">{isRtlPrint ? 'و' : 'et'}</span>}
                            <bdi dir="ltr">{date}</bdi>
                        </React.Fragment>
                    ))}
                </span>
            </span>
        );
    };

    const administrativeHeader = (
        <div className={`print-header ${isRtlPrint ? 'direction-rtl' : ''}`}>
            <div className="print-government">
                {isRtlPrint
                    ? 'المملكة المغربية · وزارة التربية الوطنية والتعليم الأولي والرياضة'
                    : 'Royaume du Maroc · Ministère de l’Éducation Nationale, du Préscolaire et des Sports'}
            </div>
            <div className="print-academy">{academyLine}</div>
            <div className="print-province">{provinceLine}</div>
            <div className="print-header-title">
                {isRtlPrint ? 'دفتر النصوص' : 'Cahier de textes'}
            </div>
            <div className="print-institution-grid">
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'المؤسسة التعليمية :' : 'Établissement :'}</span>
                    <strong className="print-field-value">{config.establishmentName || (isRtlPrint ? 'غير محددة' : 'Non renseigné')}</strong>
                </div>
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'الأستاذ(ة) :' : 'Enseignant :'}</span>
                    <strong className={`print-field-value text-[#0056D2] font-bold ${
                        isArabicText(config.defaultTeacherName || classInfo.teacherName)
                            ? 'print-field-value-ar text-[1.15em]'
                            : 'print-field-value-la'
                    }`}>
                        {config.defaultTeacherName || classInfo.teacherName || (isRtlPrint ? 'غير محدد' : 'Non renseigné')}
                    </strong>
                </div>
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'القسم / الفوج :' : 'Classe :'}</span>
                    <strong className={`print-field-value ${isArabicClassName ? 'font-ar' : ''}`}>
                        {classInfo.name ? formatLocalizedClassDisplayName(classInfo.name, isRtlPrint ? 'ar' : 'fr') : (isRtlPrint ? 'غير محدد' : 'Non spécifiée')}
                    </strong>
                </div>
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'المادة الدراسية :' : 'Matière :'}</span>
                    <strong className="print-field-value">{classInfo.subject || (isRtlPrint ? 'غير محددة' : 'Non renseignée')}</strong>
                </div>
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'السنة الدراسية :' : 'Année scolaire :'}</span>
                    <strong className="print-field-value"><bdi dir="ltr">{schoolYearLabel}</bdi></strong>
                </div>
                <div className="print-institution-field">
                    <span className="print-field-label">{isRtlPrint ? 'الفترة المطبوعة :' : 'Période imprimée :'}</span>
                    <strong className="print-field-value">{periodLabel}</strong>
                </div>
            </div>
        </div>
    );


    return (
        <div ref={printRootRef} className={`print-document ${measure ? 'print-measure' : preview ? 'print-preview' : 'print-only'}`} data-print-color={colorContent ? 'color' : 'mono'} dir={isRtlPrint ? 'rtl' : 'ltr'} aria-hidden={preview && !measure ? undefined : true} style={printLayoutStyle(textSize, lineSpacing)}>
            {/* La composition virtuelle (mesure) ne déclare aucune règle de page :
                seul le document réellement imprimé numérote ses feuilles. */}
            {!measure && <style>{printPageRule(pageNumbers, isRtlPrint, pageNumberStart)}</style>}

            {/* En-tête administratif : les champs choisis dans Paramètres sont
                repris sans écraser le nom réel de la classe ou de la matière. */}
            {headerMode === 'first' && pageNumberStart <= 1 && administrativeHeader}

            {/* Table */}
            <table className="print-table" dir={contentDirection} data-content-direction={contentDirection}>
                <colgroup>
                    <col className="print-col-date" />
                    <col className="print-col-content" />
                    <col className="print-col-remark" />
                </colgroup>
                <thead>
                    {headerMode === 'all' && (
                        <tr className="print-admin-header-row">
                            <td colSpan={3} className="print-admin-header-cell">{administrativeHeader}</td>
                        </tr>
                    )}
                    <tr>
                        <th className="print-col-date">{isRtlPrint ? 'التاريخ' : 'Date'}</th>
                        <th className="print-col-content">{isRtlPrint ? 'عناصر الدرس والمحتوى البيداغوجي' : 'Contenu'}</th>
                        <th className="print-col-remark">{isRtlPrint ? 'ملاحظات وإنجازات' : 'Remarque'}</th>
                    </tr>
                </thead>
                <tbody>
                    {printRows.length > 0 ? (
                        printRows.map((row, index) => {
                            if (row.kind === 'absence') {
                              const dates = row.sessions.map(session => session.date);
                              const teacherRemarks = config.absenceRemarks?.[classInfo.id];
                              const customList = teacherRemarks
                                ? dates.map(d => ({ date: d, text: teacherRemarks[d] })).filter(item => Boolean(item.text))
                                : [];
                              const remarks = customList.length > 0
                                ? customList.map(item => ({ dates: [item.date], reasons: [item.text!] }))
                                : absenceRemarkGroups(row.sessions);
                              return (
                                <tr key={row.key} data-absence-session={row.session.date} data-absence-dates={dates.join(',')} data-print-dates={dates.join(',')} className="print-absence-row">
                                    <td className="print-col-date"><div className="print-absence-dates">{dates.map(date => <bdi key={date} dir="ltr" className="print-date-text">{formatDateDDMMYYYY(date)}</bdi>)}</div></td>
                                    <td className="print-col-content">{translateLocaleMessage(isRtlPrint ? 'ar' : 'fr', 'notifications.absenceCertificate')}</td>
                                    <td className="print-col-remark">{remarks.map(remark => <div key={remark.dates[0]} className="print-absence-reason" dir={textDirectionAttribute(remark.reasons.join(' · '))}>
                                        {remarks.length > 1 && <div className="print-absence-reason-dates">{remark.dates.map(date => <bdi key={date} dir="ltr">{formatDateDDMMYYYY(date)}</bdi>)}</div>}
                                        {remark.reasons.join(' · ')}
                                    </div>)}</td>
                                </tr>
                              );
                            }
                            if (row.kind === 'session') {
                                const remarks = collectSessionRemarks(row.items, row.date);
                                const rowClassName = [
                                    'print-session-row',
                                    'new-date-row',
                                    row.items.some(isNewItem) ? 'new-item-print-highlight' : ''
                                ].filter(Boolean).join(' ');

                                return (
                                    <tr key={`session-${row.date}-${index}`} className={rowClassName} data-print-dates={printRowDates(row.date)}>
                                        <td className="print-col-date">
                                            {renderPrintDate(row.date)}
                                        </td>
                                        <td className="print-col-content">
                                            <div className="print-session-content">
                                                {row.items.map((sessionItem, itemIndex) => {
                                                    const className = [
                                                        'print-session-item',
                                                        sessionItem.elementType === 'chapter' ? 'print-session-chapter-item' : ''
                                                    ].filter(Boolean).join(' ');

                                                    return (
                                                        <div key={`session-item-${JSON.stringify(sessionItem.indices)}-${itemIndex}`} className={className}>
                                                            {renderPrintContent(sessionItem)}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </td>
                                        <td className="print-col-remark">
                                            {remarks.length > 0 && (
                                                <div className="print-session-remarks">
                                                    {remarks.map((remark, remarkIndex) => (
                                                        <div key={`remark-${remarkIndex}`} dir={textDirectionAttribute(remark)} className="print-session-remark">{renderDescriptionWithBold(remark)}</div>
                                                    ))}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                );
                            }

                            // row.kind === 'single' : élément sans date (les
                            // séparateurs et les séances datées sont traités plus haut)
                            const item = row.item;
                            const isNew = isNewItem(item);
                            const isChapter = item.elementType === 'chapter';
                            const isContext = isPrintContext(item);
                            const rowClassName = [
                                isChapter ? 'print-chapter-row' : '',
                                isContext && !isChapter ? 'print-context-row' : '',
                                isNew ? 'new-item-print-highlight' : '',
                            ].filter(Boolean).join(' ');

                            const itemAbsences = item.data.date ? absencesLookup.get(item.data.date) : undefined;
                            let displayRemark = isChapter || isContext ? '' : (item.data.remark || '');
                            if (itemAbsences && itemAbsences.length > 0) {
                                const prefix = isRtlPrint ? 'الغياب: ' : 'Absents : ';
                                const sep = isRtlPrint ? '، ' : ', ';
                                const absenceStr = `${prefix}${itemAbsences.join(sep)}`;
                                if (!displayRemark.includes('الغياب') && !displayRemark.toLowerCase().includes('absent')) {
                                    // Texte pur : la composition se fait par renderDescriptionWithBold au rendu.
                                    displayRemark = displayRemark ? `${displayRemark}\n${absenceStr}` : absenceStr;
                                }
                            }

                            return (
                                <tr key={`content-${JSON.stringify(item.indices)}-${index}`} className={rowClassName}
                                    data-print-dates={printRowDates(item.data.date)}
                                    data-print-structural={String(STRUCTURAL_TYPES.has(item.elementType))}>
                                    <td className="print-col-date"></td>
                                    <td className="print-col-content">
                                        {renderPrintContent(item)}
                                    </td>
                                    <td className="print-col-remark" dir={textDirectionAttribute(displayRemark)}>
                                        {displayRemark ? renderDescriptionWithBold(displayRemark) : null}
                                    </td>
                                </tr>
                            );
                        })
                    ) : (
                        <tr>
                            <td colSpan={3} style={{ textAlign: 'center', fontStyle: 'italic', padding: '20px' }}>
                                {isRtlPrint ? 'لا يوجد محتوى للعرض' : 'Aucun contenu à afficher'}
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>

            {/* Signatures, le cahier de textes est un document de contrôle pédagogique */}
            <div className="print-signatures">
                <div className="print-signature-box">
                    <div className="print-signature-label">{isRtlPrint ? 'توقيع الأستاذ(ة)' : 'Signature du professeur'}</div>
                    <div className="print-signature-line" />
                </div>
                <div className="print-signature-box">
                    <div className="print-signature-label">{isRtlPrint ? 'تأشيرة الإدارة التربوية' : 'Visa de la direction'}</div>
                    <div className="print-signature-line" />
                </div>
            </div>
        </div>
    );
});
PrintView.displayName = 'PrintView';

