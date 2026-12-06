import { useMemo, useState } from 'react';
import { produce } from 'immer';
import { AuthProvider } from '@/app/providers/AuthContext';
import { TabBar } from '@/app/navigation/TabBar';
import { useLocale } from '@/i18n/LocaleProvider';
import { GuideModal } from '@/features/guide/GuideModal';
import { GuidePage } from '@/features/guide/GuidePage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AbsencesTab } from '@/features/settings/components/AbsencesTab';
import { ScheduleTab } from '@/features/settings/components/ScheduleTab';
import { NotificationsTab } from '@/features/settings/components/NotificationsTab';
import { AppearanceTab } from '@/features/settings/components/AppearanceTab';
import { DevoirsView } from '@/features/evaluations/DevoirsView';
import { StudentReviewDialog } from '@/features/evaluations/components/StudentReviewDialog';
import { StudentNamesEditor } from '@/features/evaluations/components/StudentNamesEditor';
import { DashboardActions } from '@/features/dashboard/DashboardActions';
import { ClassCard } from '@/features/dashboard/ClassCard';
import { AddClassCard } from '@/features/dashboard/AddClassCard';
import { CreateClassModal } from '@/features/dashboard/modals/CreateClassModal';
import { pickDepartmentPalette } from '@/features/dashboard/departmentPalette';
import { computeDynamicCanvasStyle } from '@/features/dashboard/dashboardCanvas';
import type { ClassDisplayMode } from '@/features/dashboard/classDisplayMode';
import '@/features/dashboard/dashboardCanvas.css';
import { ClassAssistant } from '@/features/assistant/ClassAssistant';
import { MainTable } from '@/features/editor/MainTable';
import { SelectionBar } from '@/features/editor/SelectionBar';
import { Header } from '@/features/editor/Header';
import { Toolbar } from '@/features/editor/Toolbar';
import { ContentModal } from '@/features/editor/modals/ContentModal';
import { AssignDateModal } from '@/features/editor/modals/AssignDateModal';
import { PrintModal } from '@/features/editor/modals/PrintModal';
import { PageTransitionLoader } from '@/components/ui/PageSkeleton';
import { AuthPage } from '@/features/auth/AuthPage';
import { dashboardTitleStyle } from '@/domain/classes/levels/classTitleTypography';
import { classRosterPatch, historicalStudentNames } from '@/domain/evaluations/classRosterSync';
import { materializeContentAssessments } from '@/domain/evaluations/homeworkCorrectionContent';
import { buildLessonRows, filterLessonRows, indicesKey } from '@/domain/notebook/lessonRows';
import { buildContentMoveTargets } from '@/domain/notebook/contentEditing';
import { applyContentDrop, planContentDrop } from '@/domain/notebook/contentReorder';
import type { AppConfig, AppLocale, ClassInfo, LessonsData } from '@/types';
import { createPreviewFixtures, PREVIEW_STUDENTS } from './fixtures';
import { FeedbackPreview } from './FeedbackPreview';
import { ModalGallery } from './ModalGallery';
import { UiGallery } from './UiGallery';

const noop = () => {};

export function GuideScreens({ screen, locale, params }: { screen: string; locale: AppLocale; params: URLSearchParams }) {
  const isAr = locale === 'ar';
  const { t } = useLocale();
  const initial = useMemo(() => createPreviewFixtures(locale, params.get('assistant') === 'alert'), [locale, params]);
  const [classes, setClasses] = useState<ClassInfo[]>(initial.classes);
  const [config, setConfig] = useState<AppConfig>(initial.config);
  const [editingClass, setEditingClass] = useState<ClassInfo | null>(null);
  const [display, setDisplay] = useState<ClassDisplayMode>('triple');
  const [createOpen, setCreateOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState(() => new Set([indicesKey({ chapterIndex: 0, itemIndex: 0 })]));
  const [lessons, setLessons] = useState<LessonsData>(() => materializeContentAssessments(initial.lessons, initial.config, initial.classes[0].id, locale));
  const moveTargets = buildContentMoveTargets(buildLessonRows(lessons));
  const onChange = (patch: Partial<AppConfig>) => setConfig(current => ({ ...current, ...patch }));

  const canReorder = (src: string, dst: string, side: 'before' | 'after') => planContentDrop(lessons, moveTargets, src, dst, side) !== null;
  const onReorder = (src: string, dst: string, side: 'before' | 'after') => {
    const plan = planContentDrop(lessons, moveTargets, src, dst, side);
    if (!plan) return false;
    setLessons(current => produce(current, draft => { applyContentDrop(draft, plan); }));
    setSelectedKeys(new Set(plan.selection.map(indicesKey)));
    return true;
  };
  const toggleSelection = (indices: Parameters<typeof indicesKey>[0]) => setSelectedKeys(current => {
    const next = new Set(current);
    const key = indicesKey(indices);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const renderEditor = () => (
    <>
      <Header classInfo={classes[0]} teacherName={config.defaultTeacherName} establishmentName={config.establishmentName} onClassInfoChange={noop} onBack={noop} />
      <div className="editor-toolbar-row flex items-center print:hidden">
        <div className="min-w-0 flex-1">
          <Toolbar canUndo={false} canRedo={false} saveStatus="saved" onUndo={noop} onRedo={noop} onOpenDataTransfer={noop} onOpenManageLessons={noop} onOpenGuide={noop} onOpenEvaluations={noop} onPrint={noop} searchQuery={searchQuery} setSearchQuery={setSearchQuery} />
        </div>
      </div>
      <div className="pb-32 sm:pb-20">
        <MainTable lessonsData={lessons} visibleRows={filterLessonRows(buildLessonRows(lessons), searchQuery)} contentDirection={isAr ? 'rtl' : 'ltr'} onClearSearch={() => setSearchQuery('')} onOpenAddContentModal={noop} searchQuery={searchQuery} showDescriptions selectedKeys={selectedKeys} onToggleSelect={toggleSelection} onOpenContentEditor={noop} newlyAddedIds={[]} onReorder={onReorder} canReorder={canReorder} />
      </div>
      <SelectionBar count={selectedKeys.size} hasDate canAdd canAssignDate canEdit onAdd={noop} onAssignDate={noop} onAssignToday={noop} onClearDate={noop} onEdit={noop} onDelete={noop} onClear={() => setSelectedKeys(new Set())} />
    </>
  );

  if (screen === 'loading') return <PageTransitionLoader />;
  if (screen === 'auth') {
    return (
      <AuthProvider>
        <div onSubmitCapture={e => { e.preventDefault(); e.stopPropagation(); }}>
          <AuthPage locale={locale} onLocaleChange={lang => location.assign(`?screen=auth&lang=${lang}`)} />
        </div>
      </AuthProvider>
    );
  }
  if (screen === 'guide') {
    return <GuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} initialReference={params.has('chapter') ? { chapterId: params.get('chapter')!, sectionId: params.get('section') ?? undefined } : undefined} />;
  }

  return (
    <main className="mx-auto w-full max-w-[1280px] p-4 sm:p-6 min-h-[720px] bg-background text-foreground" dir={isAr ? 'rtl' : 'ltr'}>
      {screen === 'gallery' && <UiGallery page={params.get('page') ?? 'landing'} config={config} classes={classes} lessons={lessons} />}
      {screen === 'absences' && <AbsencesTab config={config} classes={classes} onConfigChange={onChange} visible />}
      {screen === 'evaluations' && <DevoirsView classInfo={classes[0]} config={config} onConfigChange={onChange} lessonsData={lessons} onLessonsChange={setLessons} />}
      {screen === 'modals' && <ModalGallery config={config} classes={classes} lessons={lessons} onChange={onChange} />}
      {screen === 'feedback' && <FeedbackPreview />}
      {screen === 'schedule' && <ScheduleTab config={config} classes={classes} onChange={onChange} />}
      {screen === 'notifications' && <NotificationsTab config={config} onChange={onChange} />}
      {screen === 'appearance' && <AppearanceTab config={config} onConfigChange={onChange} />}
      {screen === 'settings-page' && <AuthProvider><SettingsPage onBack={noop} onOpenGuide={noop} config={config} onConfigChange={onChange} classes={classes} addClass={() => classes[0]} /></AuthProvider>}
      {screen === 'guide-page' && <AuthProvider><GuidePage onBack={noop} onClose={noop} /></AuthProvider>}
      {screen === 'editor' && renderEditor()}
      {screen === 'add' && <>{renderEditor()}<ContentModal isOpen onClose={noop} onConfirm={noop} lessonsData={lessons} selectedIndices={null} subject={classes[0].subject} contentDirection={isAr ? 'rtl' : 'ltr'} /></>}
      {screen === 'dates' && <>{renderEditor()}<AssignDateModal isOpen onClose={noop} onApply={noop} session={{ source: lessons, intent: 'date', selection: { targets: [{ chapterIndex: 0, itemIndex: 0 }], date: '2026-09-14', remark: '', mixedDates: false, mixedRemarks: false } }} /></>}
      {screen === 'print' && <>{renderEditor()}<PrintModal isOpen onClose={noop} classId={classes[0].id} totalDates={3} newDates={['2026-09-14', '2026-09-16']} allDates={['2026-09-14', '2026-09-16', '2026-09-18']} printedDates={['2026-09-07']} lastPrintedAt="2026-09-07T10:00:00Z" config={config} onConfigChange={onChange} onPrint={noop} /></>}
      {screen === 'students' && (
        <>
          <DevoirsView classInfo={classes[0]} config={config} onConfigChange={onChange} lessonsData={lessons} onLessonsChange={setLessons} />
          <StudentReviewDialog isOpen onClose={noop} tracking title={isAr ? 'تقويم شفهي رقم 1' : 'Évaluation orale 1'} context={classes[0].name}>
            <StudentNamesEditor onManageStudents={noop} variant="checked" trackOral roster={config.classRosters?.[classes[0].id] ?? { names: PREVIEW_STUDENTS, version: 1, updatedAt: '2026-10-14T08:00:00Z' }} initialNames={PREVIEW_STUDENTS.slice(0, 4)} onCancel={noop} onSave={noop} />
          </StudentReviewDialog>
        </>
      )}
      {(screen === 'classes' || screen === 'dashboard') && (
        <AuthProvider>
          <div data-dashboard-root className="pb-24 sm:ps-[84px]" style={computeDynamicCanvasStyle(classes, [classes[0]?.id])}>
            <div className="dashboard-top-header mb-4" data-layout={display} dir={isAr ? 'rtl' : 'ltr'}>
              <DashboardActions mode={display} onModeChange={setDisplay} showDisplayModes={false}>
                <ClassAssistant locale={locale} classes={classes} config={config} readLessons={() => lessons} onCreateClass={() => setCreateOpen(true)} onOpenSchedule={noop} onOpenClass={noop} />
              </DashboardActions>
              <h1 className="dashboard-header-title" style={dashboardTitleStyle(locale)}><span>{t('dashboard.classes')}</span><span aria-hidden="true">{locale === 'fr' ? '\u00A0:' : ':'}</span></h1>
            </div>
            <div className="dashboard-class-section">
              <div className="dashboard-day-group__cards flex flex-col gap-3 w-full">
                {classes.map((classInfo, i) => <ClassCard key={classInfo.id} classInfo={classInfo} index={i} onSelect={noop} onConfigure={() => setEditingClass(classInfo)} isActiveSession={i === 0} palette={pickDepartmentPalette(classInfo.color, classInfo.subject, i).palette} />)}
                <AddClassCard onCreate={() => setCreateOpen(true)} />
              </div>
            </div>
            <TabBar activeTab="dashboard" onTabChange={noop} isExpanded={false} onToggleExpanded={noop} />
            <CreateClassModal isOpen={createOpen || !!editingClass} onClose={() => { setCreateOpen(false); setEditingClass(null); }} onCreate={() => setCreateOpen(false)} defaultCycle="lycee" teacherSubjects={['Mathématiques']} teacherCycles={['college', 'lycee']} existingClasses={classes} editingClass={editingClass} onUpdate={(id, updates) => setClasses(current => current.map(item => item.id === id ? { ...item, ...updates } : item))} roster={editingClass ? config.classRosters?.[editingClass.id] : undefined} suggestedStudentNames={editingClass ? historicalStudentNames(config, editingClass.id) : undefined} onRosterSave={editingClass ? (base, names) => onChange(classRosterPatch(config, editingClass.id, base, names)) : undefined} />
          </div>
        </AuthProvider>
      )}
    </main>
  );
}
