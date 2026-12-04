import type { AppConfig, ClassInfo, ContentDirection, LessonsData } from '../../types';
import type { AbsenceSession } from '../../domain/notebook/absenceSessions';
import type { PrintOptions } from '../../features/editor/modals/PrintModal';
import { PrintView } from '../../features/editor/PrintView';

/** Document imprimé par la direction : même composition A4 que l'éditeur. */
export interface AdminPrintSnapshot {
    classInfo: ClassInfo;
    lessonsData: LessonsData;
    annotationLessons: LessonsData;
    contentDirection: ContentDirection;
    options: PrintOptions;
    absenceSessions: AbsenceSession[];
    config: AppConfig;
    pageNumberStart?: number;
}

export const AdminPrintDocument = ({ snapshot, measure = false }: { snapshot: AdminPrintSnapshot; measure?: boolean }) => (
    <PrintView
        lessonsData={snapshot.lessonsData}
        annotationLessons={snapshot.annotationLessons}
        classInfo={snapshot.classInfo}
        config={snapshot.config}
        absenceSessions={snapshot.absenceSessions}
        contentDirection={snapshot.contentDirection}
        newlyAddedIds={[]}
        {...snapshot.options}
        measure={measure}
        pageNumberStart={snapshot.pageNumberStart}
    />
);
