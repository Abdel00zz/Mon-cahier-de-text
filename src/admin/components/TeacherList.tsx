import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
    columnFilteringFeature,
    createColumnHelper,
    createFilteredRowModel,
    createSortedRowModel,
    rowSortingFeature,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import { meanBy, range, uniq } from 'es-toolkit';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { Skeleton } from '../../components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ClassroomWelcomeIllustration } from '../../components/ui/DynamicIllustration';
import {
    AlertCircle,
    ArrowUpRight,
    Building2,
    CheckCircle2,
    Clock3,
    Download,
    GraduationCap,
    Layers,
    LogOut,
    Mail,
    RotateCw,
    Search,
    ShieldAlert,
    Users,
} from 'lucide-react';
import { DEFAULT_OVERVIEW_FILTERS, freshnessLabel, hasActiveFilters, readOverviewFilters, teachersToCsv, writeOverviewFilters, type CsvTeacherRow } from '../overviewTools';
import type { AdminTeacherSummary } from '../api';
import { getBundledCalendar } from '../../domain/calendar/calendar';
import { LatenessSeverity, computeLateness, worstSeverity } from '../../domain/calendar/lateness';
import { getClassTeachingEndForYear } from '../../domain/evaluations/officialStudentEvents';
import { completionColor, globalCompletion, timeAgo } from '../utils';
import { establishmentKey, establishmentLabel, listEstablishments } from '../establishments';

interface TeacherListProps {
    teachers: AdminTeacherSummary[];
    isLoading: boolean;
    /** Dernière actualisation réussie (ms) : la direction sait si elle lit des données vivantes. */
    lastUpdatedAt?: number | null;
    /** Le dernier rafraîchissement automatique a échoué : les données affichées peuvent être anciennes. */
    refreshFailed?: boolean;
    onRefresh: () => void;
    onSelect: (phone: string) => void;
    onLogout: () => void;
}

const CYCLE_LABEL: Record<string, string> = { college: 'Collège', lycee: 'Lycée', prepa: 'Prépa' };

const calendar = getBundledCalendar();

/** Jours sans synchro au-delà desquels un compte est considéré inactif. */
const INACTIVE_DAYS = 14;

const SEVERITY_META: Record<LatenessSeverity, { label: string; chip: string; dot: string }> = {
    ok: { label: 'À jour', chip: 'bg-success/10 text-success border-success/25', dot: 'bg-success' },
    notice: { label: 'À surveiller', chip: 'bg-warning/10 text-warning-strong border-warning/30', dot: 'bg-warning/70' },
    warning: { label: 'En retard', chip: 'bg-warning/10 text-warning-strong border-warning/30', dot: 'bg-warning' },
    critical: { label: 'Critique', chip: 'bg-destructive/10 text-destructive border-destructive/25', dot: 'bg-destructive' },
};

const SEVERITY_RANK: Record<LatenessSeverity, number> = { ok: 0, notice: 1, warning: 2, critical: 3 };

/**
 * Nom affiché d'un enseignant : le nom d'usage de son profil (celui qu'il a
 * choisi dans les paramètres) prime sur l'identité de l'inscription, pour que
 * la direction voie le même nom que lui partout ailleurs.
 */
const teacherNameOf = (teacher: AdminTeacherSummary): string =>
    teacher.displayName?.trim() || `${teacher.prenom ?? ''} ${teacher.nom ?? ''}`.trim();

/**
 * Sévérité de retard globale d'un enseignant, mêmes modules purs que le
 * client et le cron (aucune règle dupliquée), en tenant compte de ses
 * absences justifiées et de ses seuils personnels.
 */
const teacherSeverity = (teacher: AdminTeacherSummary): LatenessSeverity =>
    worstSeverity(
        (teacher.classes ?? []).map(cls => ({
            classId: cls.id,
            className: cls.name,
            ...computeLateness({
                slots: (cls.weekdays ?? []).map(weekday => ({ weekday })),
                calendar,
                sessionsCount: cls.sessionsCount ?? 0,
                lastDate: cls.lastDate,
                from: teacher.schoolYearStart,
                settings: teacher.notifyPrefs,
                absences: teacher.absences,
                teachingEnd: getClassTeachingEndForYear(cls, calendar, teacher.schoolYearStart),
            }),
        }))
    );

/** `localStorage` peut lever (navigation privée, politique du navigateur) : jamais d'écran blanc pour autant. */
const browserStorage = (): Storage | undefined => {
    try { return typeof window === 'undefined' ? undefined : window.localStorage; } catch { return undefined; }
};
const isInactive = (teacher: AdminTeacherSummary): boolean => {
    if (!teacher.lastSyncAt) return true;
    const then = new Date(teacher.lastSyncAt).getTime();
    return Number.isNaN(then) || Date.now() - then > INACTIVE_DAYS * 24 * 3600 * 1000;
};

type SortKey = 'severity' | 'completion' | 'activity' | 'name' | 'establishment';
type PriorityFilter = LatenessSeverity | 'all' | 'inactive' | 'messages' | 'blocked';

interface EnrichedTeacher {
    teacher: AdminTeacherSummary;
    severity: LatenessSeverity;
    inactive: boolean;
    completion: number;
    needsFollowUp: boolean;
}

const teacherTableFeatures = tableFeatures({
    columnFilteringFeature,
    filteredRowModel: createFilteredRowModel(),
    rowSortingFeature,
    sortedRowModel: createSortedRowModel(),
});

const teacherColumnHelper = createColumnHelper<typeof teacherTableFeatures, EnrichedTeacher>();
const teacherColumns = teacherColumnHelper.columns([
    teacherColumnHelper.accessor(row => teacherNameOf(row.teacher), {
        id: 'name',
        header: 'Nom',
        filterFn: (row, _id, rawQuery: string) => {
            const q = rawQuery.trim().toLowerCase();
            if (!q) return true;
            const { teacher } = row.original;
            return establishmentKey(teacher.establishmentName).includes(establishmentKey(q)) ||
                teacherNameOf(teacher).toLowerCase().includes(q) ||
                `${teacher.prenom} ${teacher.nom}`.toLowerCase().includes(q) ||
                (teacher.email ?? '').toLowerCase().includes(q) ||
                (teacher.contactPhone ?? teacher.phone).includes(q);
        },
        sortFn: (a, b) => teacherNameOf(a.original.teacher).localeCompare(teacherNameOf(b.original.teacher), 'fr'),
    }),
    teacherColumnHelper.accessor(row => establishmentKey(row.teacher.establishmentName), {
        id: 'establishment',
        header: 'Établissement',
        filterFn: (row, _id, school: string | null) => school === null || establishmentKey(row.original.teacher.establishmentName) === school,
        sortFn: (a, b) => establishmentKey(a.original.teacher.establishmentName).localeCompare(establishmentKey(b.original.teacher.establishmentName), 'fr') || teacherNameOf(a.original.teacher).localeCompare(teacherNameOf(b.original.teacher), 'fr'),
    }),
    teacherColumnHelper.accessor(row => row.severity, {
        id: 'severity',
        header: 'Suivi',
        filterFn: (row, _id, filterValue: PriorityFilter) => {
            if (filterValue === 'all') return true;
            const { teacher, severity, inactive } = row.original;
            if (filterValue === 'inactive') return inactive;
            if (filterValue === 'messages') return teacher.pendingMessages > 0 || (teacher.pendingRequests ?? 0) > 0;
            if (filterValue === 'blocked') return Boolean(teacher.blocked);
            return severity === filterValue;
        },
        sortFn: (a, b) => SEVERITY_RANK[b.original.severity] - SEVERITY_RANK[a.original.severity] || a.original.completion - b.original.completion,
    }),
    teacherColumnHelper.accessor(row => row.completion, {
        id: 'completion',
        header: 'Complétion',
        filterFn: (row, _id, cycle: string) => cycle === 'all' || (row.original.teacher.classes ?? []).some(c => c.cycle === cycle),
        sortFn: (a, b) => a.original.completion - b.original.completion,
    }),
    teacherColumnHelper.accessor(row => row.teacher.lastSyncAt ?? '', {
        id: 'activity',
        header: 'Activité',
        filterFn: (row, _id, subject: string) => subject === 'all' || (row.original.teacher.classes ?? []).some(c => c.subject === subject),
        sortFn: (a, b) => new Date(b.original.teacher.lastSyncAt ?? 0).getTime() - new Date(a.original.teacher.lastSyncAt ?? 0).getTime(),
    }),
]);

interface TeacherRowProps {
    teacher: AdminTeacherSummary;
    severity: LatenessSeverity;
    inactive: boolean;
    completion: number;
    minute: number;
    onSelect: (phone: string) => void;
}

const TeacherTableRow = memo(function TeacherTableRow({ teacher, severity, inactive, completion, minute, onSelect }: TeacherRowProps) {
    const name = teacherNameOf(teacher);
    const cycles = uniq((teacher.classes ?? []).map(c => c.cycle).filter(Boolean)).map(c => CYCLE_LABEL[c as string] ?? c).join(' · ');
    return (
        <TableRow className="group cursor-pointer" onClick={() => onSelect(teacher.phone)}>
            <TableCell className="min-w-[14rem]">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${teacher.blocked ? 'bg-foreground' : SEVERITY_META[severity].dot}`} title={teacher.blocked ? 'Compte bloqué' : SEVERITY_META[severity].label} />
                    <span className="truncate text-sm">{name}</span>
                </div>
                <div dir="auto" className="truncate text-xs text-muted-foreground">{teacher.email || teacher.contactPhone || (!teacher.phone.startsWith('acct_') ? teacher.phone : 'Compte Google')}</div>
                <div dir="auto" className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Building2 className="h-3 w-3 shrink-0 opacity-60" />
                    <span className="truncate">{establishmentLabel(teacher.establishmentName)}</span>
                </div>
            </TableCell>
            <TableCell>
                <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="outline" className={`gap-1 text-[11px] ${SEVERITY_META[severity].chip}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${teacher.blocked ? 'bg-foreground' : SEVERITY_META[severity].dot}`} />
                        {teacher.blocked ? 'Bloqué' : SEVERITY_META[severity].label}
                    </Badge>
                    {teacher.blocked && <Badge variant="secondary" className="gap-1 text-[10px]"><ShieldAlert className="h-3 w-3" />Suspendu</Badge>}
                    {(teacher.pendingRequests ?? 0) > 0 && <Badge variant="secondary" className="gap-1 text-[10px]"><AlertCircle className="h-3 w-3" />{teacher.pendingRequests} dem.</Badge>}
                    {teacher.pendingMessages > 0 && <Badge variant="outline" className="gap-1 border-warning/30 bg-warning/10 text-[10px] text-warning-strong"><Mail className="h-3 w-3" />{teacher.pendingMessages}</Badge>}
                    {teacher.pendingMessages === 0 && !teacher.pendingRequests && teacher.lastMessageAt && <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-label="Messages confirmés" />}
                </div>
            </TableCell>
            <TableCell className="min-w-[8rem]">
                <div className="text-sm font-bold tabular-nums text-foreground">{completion}%</div>
                <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <div className={`h-full rounded-full transition-all duration-300 ${completionColor(completion)}`} style={{ width: `${completion}%` }} />
                </div>
            </TableCell>
            <TableCell className="text-xs text-muted-foreground">
                <div className="flex items-center gap-1"><Layers className="h-3 w-3" /><span>{teacher.classes.length} classe(s)</span></div>
                <div className="mt-0.5 flex items-center gap-1"><GraduationCap className="h-3 w-3" /><span>{cycles || 'Non renseigné'}</span></div>
            </TableCell>
            <TableCell>
                <span className={`inline-flex items-center gap-1 text-xs ${inactive ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>
                    <Clock3 className="h-3 w-3" /><span>{timeAgo(teacher.lastSyncAt, minute)}</span>
                </span>
            </TableCell>
            <TableCell className="text-right">
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={e => { e.stopPropagation(); onSelect(teacher.phone); }}
                    aria-label={`Ouvrir la fiche de ${name}`}
                >
                    <span>Ouvrir</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
            </TableCell>
        </TableRow>
    );
});

/** Heure courante, rafraîchie à intervalle régulier : « il y a 3 min » et « actualisé il y a 12 s » restent justes sans nouvelle requête. */
const useNow = (intervalMs: number): number => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
        return () => window.clearInterval(timer);
    }, [intervalMs]);
    return now;
};

export const TeacherList: React.FC<TeacherListProps> = ({ teachers: teachersProp, isLoading, lastUpdatedAt = null, refreshFailed = false, onRefresh, onSelect, onLogout }) => {
    // tolère une liste absente/mal formée : la console ne doit jamais écran-blanchir
    const teachers = Array.isArray(teachersProp) ? teachersProp : [];
    // Les filtres du dernier passage sont repris : la direction reprend là où elle s'était arrêtée.
    const remembered = useMemo(() => readOverviewFilters(browserStorage()), []);
    const [query, setQuery] = useState('');
    // La recherche reste instantanée à la frappe ; la liste, elle, suit sans bloquer la saisie.
    const deferredQuery = useDeferredValue(query);
    const [schoolFilter, setSchoolFilter] = useState<string | null>(remembered.school);
    const schools = useMemo(() => listEstablishments(teachers), [teachers]);
    const [cycleFilter, setCycleFilter] = useState<string>(remembered.cycle);
    const [severityFilter, setSeverityFilter] = useState<PriorityFilter>(remembered.severity);
    const [sortKey, setSortKey] = useState<SortKey>(remembered.sort);
    const searchRef = useRef<HTMLInputElement>(null);
    const now = useNow(30_000);
    const minute = Math.floor(now / 60_000) * 60_000;

    const subjects = useMemo(
        () => uniq(teachers.flatMap(t => (t.classes ?? []).map(c => c.subject).filter((s): s is string => Boolean(s)))).sort(),
        [teachers]
    );
    const [subjectFilter, setSubjectFilter] = useState<string>(remembered.subject);

    useEffect(() => {
        writeOverviewFilters(browserStorage(), { school: schoolFilter, cycle: cycleFilter, subject: subjectFilter, severity: severityFilter, sort: sortKey });
    }, [schoolFilter, cycleFilter, subjectFilter, severityFilter, sortKey]);

    // « / » ouvre la recherche (comme partout où l'on pilote beaucoup de comptes), Échap la vide.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target?.isContentEditable;
            if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
                event.preventDefault();
                searchRef.current?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // sévérité + inactivité calculées une fois par rafraîchissement
    const enriched = useMemo(
        () =>
            teachers.map(teacher => {
                const severity = teacherSeverity(teacher);
                const inactive = isInactive(teacher);
                return {
                    teacher,
                    severity,
                    inactive,
                    completion: globalCompletion(teacher),
                    needsFollowUp: teacher.blocked || (teacher.pendingMessages > 0 || (teacher.pendingRequests ?? 0) > 0) || inactive || severity === 'critical',
                };
            }),
        [teachers]
    );

    // distribution globale : le coup d'œil de l'administrateur
    const distribution = useMemo(() => {
        const counts: Record<LatenessSeverity, number> = { ok: 0, notice: 0, warning: 0, critical: 0 };
        let inactive = 0;
        let pendingMessages = 0;
        let blocked = 0;
        let needsFollowUp = 0;
        for (const e of enriched) {
            counts[e.severity] += 1;
            if (e.inactive) inactive += 1;
            pendingMessages += e.teacher.pendingMessages + (e.teacher.pendingRequests ?? 0);
            if (e.teacher.blocked) blocked += 1;
            if (e.needsFollowUp) needsFollowUp += 1;
        }
        return { counts, inactive, pendingMessages, blocked, needsFollowUp };
    }, [enriched]);

    const priorities = useMemo(
        () => enriched.filter(item => item.needsFollowUp).sort((a, b) =>
            Number(b.teacher.blocked) - Number(a.teacher.blocked) ||
            Number((b.teacher.pendingMessages > 0 || (b.teacher.pendingRequests ?? 0) > 0)) - Number((a.teacher.pendingMessages > 0 || (a.teacher.pendingRequests ?? 0) > 0)) ||
            Number(b.inactive) - Number(a.inactive) ||
            SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
        ).slice(0, 5),
        [enriched]
    );

    const columnFilters = useMemo(() => {
        const filters: { id: string; value: unknown }[] = [];
        if (deferredQuery.trim()) filters.push({ id: 'name', value: deferredQuery });
        if (schoolFilter !== null) filters.push({ id: 'establishment', value: schoolFilter });
        if (severityFilter !== 'all') filters.push({ id: 'severity', value: severityFilter });
        if (cycleFilter !== 'all') filters.push({ id: 'completion', value: cycleFilter });
        if (subjectFilter !== 'all') filters.push({ id: 'activity', value: subjectFilter });
        return filters;
    }, [deferredQuery, schoolFilter, severityFilter, cycleFilter, subjectFilter]);

    const sorting = useMemo(() => [{ id: sortKey, desc: false }], [sortKey]);

    const table = useTable({
        features: teacherTableFeatures,
        columns: teacherColumns,
        data: enriched,
        state: { columnFilters, sorting },
        onColumnFiltersChange: () => {},
        onSortingChange: () => {},
    });

    const filtered = table.getRowModel().rows.map(row => row.original);

    const filtersActive = hasActiveFilters({ school: schoolFilter, cycle: cycleFilter, subject: subjectFilter, severity: severityFilter, sort: sortKey }) || query.trim() !== '';
    const resetFilters = () => {
        setQuery('');
        setSchoolFilter(DEFAULT_OVERVIEW_FILTERS.school);
        setCycleFilter(DEFAULT_OVERVIEW_FILTERS.cycle);
        setSubjectFilter(DEFAULT_OVERVIEW_FILTERS.subject);
        setSeverityFilter(DEFAULT_OVERVIEW_FILTERS.severity);
    };

    // Vue d'ensemble chiffrée de ce qui est affiché : la moyenne de complétion et la part des comptes vivants.
    const summary = useMemo(() => {
        if (enriched.length === 0) return null;
        const average = Math.round(meanBy(enriched, item => item.completion));
        const syncedToday = enriched.filter(item => item.teacher.lastSyncAt && now - new Date(item.teacher.lastSyncAt).getTime() < 24 * 3600 * 1000).length;
        return { average, syncedToday };
    }, [enriched, now]);

    const exportCsv = () => {
        const rows: CsvTeacherRow[] = filtered.map(({ teacher, severity, inactive, completion }) => ({
            name: teacherNameOf(teacher),
            school: establishmentLabel(teacher.establishmentName),
            email: teacher.email ?? '',
            phone: teacher.contactPhone ?? (teacher.phone.startsWith('acct_') ? '' : teacher.phone),
            classes: teacher.classes?.length ?? 0,
            cycles: uniq((teacher.classes ?? []).map(c => CYCLE_LABEL[c.cycle as string] ?? c.cycle).filter(Boolean)).join(' / '),
            completion,
            status: teacher.blocked ? 'Compte bloqué' : inactive ? 'Inactif' : SEVERITY_META[severity].label,
            lastSyncAt: teacher.lastSyncAt ?? '',
            pendingMessages: teacher.pendingMessages,
              pendingRequests: teacher.pendingRequests ?? 0,
            blocked: teacher.blocked === true,
        }));
        const url = URL.createObjectURL(new Blob([teachersToCsv(rows)], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `enseignants-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    };

    const toggleSeverityFilter = (value: Exclude<PriorityFilter, 'all'>) =>
        setSeverityFilter(current => (current === value ? 'all' : value));

    return (
        <div className="admin-overview mx-auto max-w-6xl p-4 sm:px-8 sm:py-6">
            <header className="admin-overview__header mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-primary">
                        Direction administrative
                    </p>
                    <h1 className="mt-1 text-2xl font-bold text-foreground tracking-tight sm:text-3xl">
                        Centre de pilotage
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {teachers.length} enseignant(s)
                        {summary && <> · {summary.average} % de complétion moyenne · {summary.syncedToday} synchronisé(s) sur 24 h</>}
                    </p>
                    <p
                        role="status"
                        className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${refreshFailed ? 'font-bold text-warning-strong' : 'text-muted-foreground'}`}
                    >
                        <span className={`h-1.5 w-1.5 rounded-full ${refreshFailed ? 'bg-warning' : isLoading ? 'animate-pulse bg-primary' : 'bg-success'}`} aria-hidden />
                        {refreshFailed ? 'Actualisation interrompue : les données affichées peuvent être anciennes' : isLoading ? 'Actualisation…' : freshnessLabel(lastUpdatedAt, now)}
                    </p>
                </div>
                <div className="admin-overview__header-actions flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0} title="Exporter la liste affichée (CSV, ouvrable dans un tableur)" className="h-10 gap-1.5 text-xs font-semibold">
                        <Download className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>Exporter</span>
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={onRefresh} disabled={isLoading} className="h-10 gap-1.5 text-xs font-semibold">
                        <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-primary' : 'text-muted-foreground'}`} aria-hidden="true" />
                        <span>{isLoading ? 'Actualisation…' : 'Actualiser'}</span>
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={onLogout} className="h-10 gap-1.5 text-xs font-semibold text-muted-foreground">
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Se déconnecter</span>
                    </Button>
                </div>
            </header>

            <section aria-label="Indicateurs de pilotage" className="admin-metric-grid mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Button type="button" variant="outline" onClick={() => setSeverityFilter('all')} className={`admin-metric-card h-auto flex-col items-stretch justify-start whitespace-normal rounded-xl p-4 text-left shadow-sm ${severityFilter === 'all' ? 'border-primary bg-primary/5 ring-2 ring-primary/15' : 'bg-card'}`}>
                    <div className="flex w-full items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Enseignants suivis</span>
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary"><Users className="h-4 w-4" /></div>
                    </div>
                    <span className="mt-2 block text-3xl font-black text-foreground tabular-nums">{teachers.length}</span>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-success" /><span>{distribution.counts.ok} à jour</span></div>
                </Button>
                <Button type="button" variant="outline" onClick={() => setSeverityFilter('critical')} className={`admin-metric-card h-auto flex-col items-stretch justify-start whitespace-normal rounded-xl p-4 text-left shadow-sm ${severityFilter === 'critical' ? 'border-destructive bg-destructive/5 ring-2 ring-destructive/15' : 'bg-card'}`}>
                    <div className="flex w-full items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">À traiter</span>
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/10 text-destructive"><AlertCircle className="h-4 w-4" /></div>
                    </div>
                    <span className="mt-2 block text-3xl font-black text-destructive tabular-nums">{distribution.needsFollowUp}</span>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-destructive" /><span>retard critique, inactivité ou relance</span></div>
                </Button>
                <Button type="button" variant="outline" onClick={() => setSeverityFilter('messages')} className={`admin-metric-card h-auto flex-col items-stretch justify-start whitespace-normal rounded-xl p-4 text-left shadow-sm ${severityFilter === 'messages' ? 'border-warning bg-warning/5 ring-2 ring-warning/15' : 'bg-card'}`}>
                    <div className="flex w-full items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Messages à suivre</span>
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-warning/10 text-warning-strong"><Mail className="h-4 w-4" /></div>
                    </div>
                    <span className="mt-2 block text-3xl font-black text-warning-strong tabular-nums">{distribution.pendingMessages}</span>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-warning" /><span>demande(s) et lecture(s) en attente</span></div>
                </Button>
                <Button type="button" variant="outline" onClick={() => setSeverityFilter('blocked')} className={`admin-metric-card h-auto flex-col items-stretch justify-start whitespace-normal rounded-xl p-4 text-left shadow-sm ${severityFilter === 'blocked' ? 'border-foreground bg-foreground/5 ring-2 ring-foreground/10' : 'bg-card'}`}>
                    <div className="flex w-full items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Comptes bloqués</span>
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-foreground/10 text-foreground"><ShieldAlert className="h-4 w-4" /></div>
                    </div>
                    <span className="mt-2 block text-3xl font-black text-foreground tabular-nums">{distribution.blocked}</span>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-foreground" /><span>accès immédiatement suspendu</span></div>
                </Button>
            </section>

            {priorities.length > 0 && (
                <section className="admin-priority-panel mb-5 rounded-xl border border-warning/25 bg-warning/5 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-black text-foreground">File de priorités</h2>
                            <p className="text-[11px] text-muted-foreground">Ouvrez une fiche pour relancer, envoyer un message ou ajuster les classes.</p>
                        </div>
                        <Button type="button" variant="link" size="sm" onClick={() => setSeverityFilter('all')} className="h-auto px-0 text-xs font-bold">Voir tous les enseignants</Button>
                    </div>
                    <div className="grid gap-2 lg:grid-cols-2">
                        {priorities.map(({ teacher, severity, inactive }) => (
                            <Button
                                key={teacher.phone}
                                type="button"
                                variant="outline"
                                onClick={() => onSelect(teacher.phone)}
                                className="h-auto justify-between gap-3 rounded-lg bg-card px-3 py-2.5 text-left hover:border-primary/35"
                            >
                                <span className="min-w-0">
                                    <span className="block truncate text-xs font-bold text-foreground">{teacherNameOf(teacher)}</span>
                                    <span className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground">
                                        {teacher.blocked ? 'Compte bloqué' : teacher.pendingRequests ? `${teacher.pendingRequests} demande(s) à traiter` : teacher.pendingMessages > 0 ? `${teacher.pendingMessages} accusé(s) attendu(s)` : inactive ? 'Aucune synchronisation récente' : SEVERITY_META[severity].label}
                                    </span>
                                </span>
                                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${teacher.blocked ? 'bg-foreground' : (teacher.pendingMessages > 0 || (teacher.pendingRequests ?? 0) > 0) || inactive ? 'bg-warning' : SEVERITY_META[severity].dot}`} aria-hidden />
                            </Button>
                        ))}
                    </div>
                </section>
            )}

            <div className="admin-filter-chips mb-4 flex flex-wrap gap-2" aria-label="Filtres de suivi">
                {(Object.keys(SEVERITY_META) as LatenessSeverity[]).map(sev => (
                    <Button
                        key={sev}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toggleSeverityFilter(sev)}
                        className={`h-9 gap-1.5 rounded-full px-3 text-xs font-semibold ${SEVERITY_META[sev].chip} ${severityFilter === sev ? 'ring-2 ring-offset-1 ring-primary/40' : 'opacity-90 hover:opacity-100'}`}
                        title={`Filtrer : ${SEVERITY_META[sev].label}`}
                    >
                        <span className={`h-2 w-2 rounded-full ${SEVERITY_META[sev].dot}`} />
                        {SEVERITY_META[sev].label}
                        <span className="font-black">{distribution.counts[sev]}</span>
                    </Button>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => toggleSeverityFilter('inactive')} className={`h-9 gap-1.5 rounded-full bg-secondary/50 px-3 text-xs font-semibold text-muted-foreground ${severityFilter === 'inactive' ? 'ring-2 ring-offset-1 ring-primary/40' : 'opacity-90 hover:opacity-100'}`} title={`Aucune synchronisation depuis ${INACTIVE_DAYS} jours`}>
                    <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />Inactifs <span className="font-black">{distribution.inactive}</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => toggleSeverityFilter('messages')} className={`h-9 gap-1.5 rounded-full border-warning/30 bg-warning/10 px-3 text-xs font-semibold text-warning-strong ${severityFilter === 'messages' ? 'ring-2 ring-offset-1 ring-warning/40' : 'opacity-90 hover:opacity-100'}`} title="Demandes à traiter et messages à confirmer">
                    <span className="h-2 w-2 rounded-full bg-warning" />Messages à suivre <span className="font-black">{distribution.pendingMessages}</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => toggleSeverityFilter('blocked')} className={`h-9 gap-1.5 rounded-full border-foreground/20 bg-foreground/5 px-3 text-xs font-semibold text-foreground ${severityFilter === 'blocked' ? 'ring-2 ring-offset-1 ring-foreground/25' : 'opacity-90 hover:opacity-100'}`} title="Comptes dont l'accès est suspendu">
                    <span className="h-2 w-2 rounded-full bg-foreground" />Bloqués <span className="font-black">{distribution.blocked}</span>
                </Button>
            </div>

            <div className="admin-filter-bar mb-5 flex flex-wrap gap-2">
                <div className="relative flex flex-1 min-w-[13rem] items-center">
                    <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground opacity-60" aria-hidden="true" />
                    <Input
                        ref={searchRef}
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur(); } }}
                        aria-label="Rechercher un enseignant ou un établissement"
                        aria-keyshortcuts="/"
                        placeholder="Nom, établissement, téléphone…   ( / )"
                        className="h-10 w-full ps-9 pe-8 text-sm"
                    />
                    <kbd className="admin-kbd pointer-events-none absolute right-2.5 hidden sm:inline-flex">/</kbd>
                </div>
                <Select value={schoolFilter === null ? 'all' : `school:${schoolFilter}`} onValueChange={v => setSchoolFilter(v === 'all' ? null : v.slice(6))}>
                    <SelectTrigger aria-label="Établissement" className="h-10 w-full whitespace-nowrap sm:w-52"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Tous les établissements</SelectItem>
                        {schools.map(([key, label]) => <SelectItem key={key} value={`school:${key}`}>{label}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={cycleFilter} onValueChange={setCycleFilter}>
                    <SelectTrigger aria-label="Cycle" className="h-10 w-full whitespace-nowrap sm:w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Tous les cycles</SelectItem>
                        <SelectItem value="college">Collège</SelectItem>
                        <SelectItem value="lycee">Lycée</SelectItem>
                        <SelectItem value="prepa">Prépa</SelectItem>
                    </SelectContent>
                </Select>
                <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                    <SelectTrigger aria-label="Matière" className="h-10 w-full whitespace-nowrap sm:w-48"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Toutes les matières</SelectItem>
                        {subjects.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={sortKey} onValueChange={v => setSortKey(v as SortKey)}>
                    <SelectTrigger aria-label="Ordre d'affichage" className="h-10 w-full whitespace-nowrap sm:w-52"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="severity">Tri : retard d'abord</SelectItem>
                        <SelectItem value="completion">Tri : complétion croissante</SelectItem>
                        <SelectItem value="activity">Tri : activité récente</SelectItem>
                        <SelectItem value="name">Tri : nom A→Z</SelectItem>
                        <SelectItem value="establishment">Regrouper par établissement</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-base font-black text-foreground">Enseignants</h2>
                    <p className="text-[11px] text-muted-foreground">{filtered.length} résultat(s) selon les filtres actifs.</p>
                </div>
                {severityFilter !== 'all' && (
                    <Button type="button" variant="link" size="sm" onClick={() => setSeverityFilter('all')} className="h-auto px-0 text-xs font-bold">Réinitialiser le suivi</Button>
                )}
            </div>

            {isLoading && teachers.length === 0 ? (
                <div className="space-y-2" role="status" aria-busy="true" aria-label="Chargement des enseignants">
                    {range(6).map(index => (
                        <Skeleton key={index} className="h-16 w-full rounded-xl" />
                    ))}
                </div>
            ) : filtered.length === 0 ? (
                <div className="admin-empty-state flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
                    <ClassroomWelcomeIllustration size={120} />
                    <p className="text-base font-extrabold text-foreground">
                        {teachers.length === 0 ? 'Aucun enseignant inscrit pour le moment' : 'Aucun enseignant ne correspond à ces filtres'}
                    </p>
                    <p className="max-w-md text-sm text-muted-foreground">
                        {teachers.length === 0
                            ? 'Dès qu’un enseignant se connecte et synchronise son cahier, il apparaît ici avec son avancement.'
                            : 'Élargissez la recherche ou retirez un filtre pour retrouver la liste complète.'}
                    </p>
                    <Button type="button" onClick={teachers.length === 0 ? onRefresh : resetFilters} className="min-h-11 px-5">
                        {teachers.length === 0 ? 'Actualiser' : filtersActive ? 'Réinitialiser les filtres' : 'Actualiser'}
                    </Button>
                </div>
            ) : (
                <div className="rounded-xl border border-border bg-card shadow-xs">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Enseignant</TableHead>
                                <TableHead>Suivi</TableHead>
                                <TableHead>Complétion</TableHead>
                                <TableHead>Classes</TableHead>
                                <TableHead>Activité</TableHead>
                                <TableHead className="text-right">Action</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filtered.map(({ teacher, severity, inactive, completion }, index) => (
                                <React.Fragment key={teacher.phone}>
                                    {sortKey === 'establishment' && (index === 0 || establishmentKey(filtered[index - 1].teacher.establishmentName) !== establishmentKey(teacher.establishmentName)) && (
                                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                                            <TableCell colSpan={6} dir="auto" className="py-2 text-xs font-semibold text-muted-foreground">
                                                {establishmentLabel(teacher.establishmentName)}
                                            </TableCell>
                                        </TableRow>
                                    )}
                                    <TeacherTableRow teacher={teacher} severity={severity} inactive={inactive} completion={completion} minute={minute} onSelect={onSelect} />
                                </React.Fragment>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    );
};
