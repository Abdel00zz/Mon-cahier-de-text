import { useCallback, useEffect, useRef, useState } from 'react';
import { useImmer } from 'use-immer';
import { dequal } from 'dequal';
import { AppConfig, AppLocale, NotificationSettings } from '../types';
import { logger } from '../lib/logger';
import { normalizeThemePalette } from '../constants/themePalettes';
import { normalizeContentTypography } from '../constants/contentTypography';
import { DEFAULT_TIMETABLE_CLOCK, effectiveSchedules, normalizeTimetableClock } from '../domain/calendar/timetable';
import { EMPTY_EVALUATION_POLICY, normalizeEvaluationPolicy } from '../domain/evaluations/evaluationPolicy';
import { SYNCABLE_KEYS } from '../infrastructure/sync/syncSettings';
import { markClassesListDirty, notifyConfigChanged, subscribe, touchSettingsSyncMeta } from '../infrastructure/sync/syncBus';
import { captureWorkspaceLease } from '../infrastructure/storage/accountWorkspace';
import { writeDurably } from '../infrastructure/storage/safeStorage';
import { DEFAULT_SESSION_REMINDER_MINUTES, sessionReminderMinutes } from '../domain/notifications/sessionReminderTiming';

const CONFIG_STORAGE_KEY = 'appConfig_v1';

/** Types dont la description reste visible par défaut : une seule liste pour l'écran et le PDF. */
const DEFAULT_DESCRIPTION_TYPES = [
    'définition', 'théorème', 'proposition', 'lemme', 'corollaire', 'conséquence', 'propriété', 'règle', 'méthode',
    'remarque', 'preuve', 'exemple', 'exercice', 'activité', 'application',
] as const;

const normalizeApplicationLocale = (value: unknown): AppLocale =>
    value === 'fr' || value === 'en' || value === 'ar' ? value : 'ar';

export const defaultNotificationSettings = {
    enabled: true,
    pushEnabled: false,
    gapThreshold: 2,
    inactivityThresholdDays: 5,
    quietDuringVacations: true,
    // Rappels de séance activés par défaut ; les valeurs explicitement
    // désactivées dans un profil existant restent respectées.
    sessionVibration: false,
    sessionEndReminderEnabled: true,
    sessionReminderMinutes: DEFAULT_SESSION_REMINDER_MINUTES,
    sessionReminderTimingVersion: 1,
    missingDateReminderEnabled: true,
    missingDateReminderMinutes: 5,
} as const;

const normalizeNotificationSettings = (value: unknown): NotificationSettings => {
    const stored = value && typeof value === 'object'
        ? { ...(value as Record<string, unknown>) }
        : {};
    // Migration de l'ancien contrôle lié à la cloche flottante supprimée.
    delete stored.autoOpenCurrentClass;
    return {
        ...defaultNotificationSettings, ...stored,
        sessionReminderMinutes: sessionReminderMinutes(stored as Partial<NotificationSettings>),
        sessionReminderTimingVersion: 1,
    } as NotificationSettings;
};

const defaultConfig: AppConfig = {
    theme: 'light',
    palette: 'ardoise',
    contentTypography: 'jakarta-inter',
    appTextSize: 'md',
    applicationLocale: 'ar',
    establishmentName: '',
    defaultTeacherName: '',
    academyRegion: '',
    educationProvince: '',
    printShowDescriptions: true,
    screenDescriptionMode: 'all',
    contentNumbering: { enabled: true },
    screenDescriptionTypes: [...DEFAULT_DESCRIPTION_TYPES],
    printDescriptionMode: 'all',
    printDescriptionTypes: [...DEFAULT_DESCRIPTION_TYPES],
    selectedCycles: [], // Choix explicite pendant l'onboarding
    selectedSubjects: [], // Aucune matière par défaut (toutes affichées)
    showAllCycles: false, // false car on a une sélection spécifique
    showAllSubjects: true, // true car aucune matière sélectionnée
    hasCompletedWelcome: false,
    schedules: [],
    timetable: [],
    dashboardClassOrder: [],
    timetableClock: DEFAULT_TIMETABLE_CLOCK,
    evaluationPolicy: EMPTY_EVALUATION_POLICY,
    notificationSettings: { ...defaultNotificationSettings },
    notificationDismissals: {},
    absences: [],
    assessmentDates: {},
    assessmentAbsences: {},
    pedagogicalEvents: {},
    manualAssessments: {},
    removedAssessments: {},
    assessmentOrder: {},
};

const parseStoredConfig = (storedConfig: string | null): AppConfig => {
    if (!storedConfig) {
        return {
            ...defaultConfig,
            printShowDescriptions: true,
            screenDescriptionMode: 'all',
            screenDescriptionTypes: [...DEFAULT_DESCRIPTION_TYPES],
            printDescriptionMode: 'all',
            printDescriptionTypes: [...DEFAULT_DESCRIPTION_TYPES],
            selectedCycles: [],
            selectedSubjects: [],
            showAllCycles: false,
            showAllSubjects: true,
            hasCompletedWelcome: false,
        };
    }
    try {
        const loadedConfig = JSON.parse(storedConfig);
        // Migration : les réglages d'apparence libres (thème personnalisé,
        // polices au choix) ont été supprimés au profit du thème clair/sombre/
        // système et d'une densité de texte. On purge les clés héritées pour
        // qu'elles ne réapparaissent jamais dans la configuration courante.
        delete loadedConfig.themeCustomization;
        delete loadedConfig.contentFontLatin;
        delete loadedConfig.contentFontArabic;
        const loadedPrintDescriptionMode: AppConfig['printDescriptionMode'] =
            loadedConfig.printDescriptionMode === 'all' || loadedConfig.printDescriptionMode === 'none' || loadedConfig.printDescriptionMode === 'custom'
                ? loadedConfig.printDescriptionMode
                : loadedConfig.printShowDescriptions === false ? 'none' : 'all';
        const loadedTeacherName = loadedConfig.defaultTeacherName === 'Prof Dev' ? '' : (loadedConfig.defaultTeacherName ?? '');
        return {
            ...defaultConfig,
            ...loadedConfig,
            defaultTeacherName: loadedTeacherName,
            printShowDescriptions: loadedConfig.printShowDescriptions ?? (loadedConfig.printDescriptionMode === 'none' ? false : (loadedConfig.printDescriptionMode === 'all' ? true : true)),
            screenDescriptionMode: loadedConfig.screenDescriptionMode ?? 'all',
            contentNumbering: loadedConfig.contentNumbering ?? { enabled: true },
            screenDescriptionTypes: loadedConfig.screenDescriptionTypes && loadedConfig.screenDescriptionTypes.length > 0
                ? loadedConfig.screenDescriptionTypes
                : [...DEFAULT_DESCRIPTION_TYPES],
            printDescriptionMode: loadedPrintDescriptionMode,
            printDescriptionTypes: loadedConfig.printDescriptionTypes && loadedConfig.printDescriptionTypes.length > 0
                ? loadedConfig.printDescriptionTypes
                : [...DEFAULT_DESCRIPTION_TYPES],
            selectedCycles: loadedConfig.selectedCycles ?? [],
            selectedSubjects: loadedConfig.selectedSubjects ?? [],
            showAllCycles: loadedConfig.showAllCycles ?? true,
            showAllSubjects: loadedConfig.showAllSubjects ?? true,
            hasCompletedWelcome: loadedConfig.hasCompletedWelcome ?? false,
            schedules: effectiveSchedules(loadedConfig),
            timetable: loadedConfig.timetable ?? [],
            dashboardClassOrder: Array.isArray(loadedConfig.dashboardClassOrder)
                ? loadedConfig.dashboardClassOrder.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
                : [],
            timetableClock: normalizeTimetableClock(loadedConfig.timetableClock),
            evaluationPolicy: normalizeEvaluationPolicy(loadedConfig.evaluationPolicy),
            notificationSettings: normalizeNotificationSettings(loadedConfig.notificationSettings),
            notificationDismissals: loadedConfig.notificationDismissals ?? {},
            absences: loadedConfig.absences ?? [],
            assessmentDates: loadedConfig.assessmentDates ?? {},
            assessmentAbsences: loadedConfig.assessmentAbsences ?? {},
            pedagogicalEvents: loadedConfig.pedagogicalEvents ?? {},
            manualAssessments: loadedConfig.manualAssessments ?? {},
            removedAssessments: loadedConfig.removedAssessments ?? {},
            assessmentOrder: loadedConfig.assessmentOrder ?? {},
            schoolYearStart: loadedConfig.schoolYearStart,
            theme: loadedConfig.theme ?? 'light',
            palette: normalizeThemePalette(loadedConfig.palette),
            contentTypography: normalizeContentTypography(loadedConfig.contentTypography),
            appTextSize: loadedConfig.appTextSize === 'sm' || loadedConfig.appTextSize === 'lg' || loadedConfig.appTextSize === 'xl'
                ? loadedConfig.appTextSize
                : 'md',
            applicationLocale: normalizeApplicationLocale(loadedConfig.applicationLocale),
        };
    } catch (error) {
        logger.error("Failed to parse config from localStorage", error);
        return defaultConfig;
    }
};

export const useConfigManager = () => {
    const [workspaceIsActive] = useState(() => captureWorkspaceLease());
    const [config, setConfig] = useImmer<AppConfig>(() => {
        if (typeof window !== 'undefined') {
            return parseStoredConfig(localStorage.getItem(CONFIG_STORAGE_KEY));
        }
        return defaultConfig;
    });
    const [isLoading] = useState(false);
    const configRef = useRef<AppConfig>(config);
    const configSourceRef = useRef(Symbol('config-manager'));

    useEffect(() => {
        configRef.current = config;
    }, [config]);

    useEffect(() => {
        try {
            const storedConfig = localStorage.getItem(CONFIG_STORAGE_KEY);
            if (storedConfig) {
                const loaded = parseStoredConfig(storedConfig);
                // Le rendu initial a déjà lu et normalisé la même valeur. Reposer
                // un objet neuf ici provoquait un second rendu complet au montage
                // de chaque surface (App, tableau de bord, éditeur) sans rien changer.
                if (dequal(loaded, configRef.current)) return;
                configRef.current = loaded;
                setConfig(loaded);
            }
        } catch (error) {
            logger.error("Failed to load config from localStorage", error);
        }
    }, [setConfig]);

    // ── Rechargement quand un pull cloud a réécrit le localStorage ─────────
    useEffect(() => {
        const reload = (source?: symbol) => {
            // L'instance qui vient d'écrire possède déjà la valeur exacte en
            // mémoire. Seules les autres vues doivent relire le stockage.
            if (source === configSourceRef.current) return;
            try {
                const stored = localStorage.getItem(CONFIG_STORAGE_KEY);
                const loaded = parseStoredConfig(stored);
                // Une autre vue peut écrire avant le prochain rendu React.
                // Sa modification doit déjà être présente dans notre prochaine fusion.
                configRef.current = loaded;
                setConfig(() => loaded);
            } catch (error) {
                logger.error('Failed to reload config after cloud pull', error);
            }
        };
        const onStorage = (event: StorageEvent) => {
            if (event.key === CONFIG_STORAGE_KEY) reload();
        };
        const unsubscribePull = subscribe('pull-applied', reload);
        const unsubscribeConfig = subscribe('config-changed', reload);
        if (typeof window !== 'undefined') {
            window.addEventListener('storage', onStorage);
        }
        return () => {
            unsubscribePull();
            unsubscribeConfig();
            if (typeof window !== 'undefined') {
                window.removeEventListener('storage', onStorage);
            }
        };
    }, [setConfig]);

    const updateConfig = useCallback((newConfig: Partial<AppConfig>) => {
        if (!workspaceIsActive()) return;
        if ((Object.keys(newConfig) as Array<keyof AppConfig>).every(key => Object.is(configRef.current[key], newConfig[key]))) return;
        // La persistance durable doit précéder l'événement `config-changed` : plusieurs
        // vues possèdent leur propre instance du hook et relisent le stockage
        // dès cet événement. Une écriture différée par React les faisait donc
        // relire l'ancienne valeur et imposait un second clic à l'utilisateur.
        const nextConfig: AppConfig = { ...configRef.current, ...newConfig };
        try {
            writeDurably(CONFIG_STORAGE_KEY, JSON.stringify(nextConfig));
        } catch (error) {
            logger.error("Failed to save config to localStorage", error);
            throw error;
        }
        configRef.current = nextConfig;
        setConfig(() => nextConfig);
        /*
         * TOUT réglage synchronisé (emploi du temps, absences, devoirs,
         * établissement, cycles/matières, préférences d'affichage, notifications)
         * voyage avec le blob classes : la liste des clés vient de syncSettings
         * (source de vérité unique), plus aucune clé oubliée du circuit.
         */
        const touchesSyncable =
            newConfig.notificationSettings !== undefined ||
            SYNCABLE_KEYS.some(key => newConfig[key as keyof AppConfig] !== undefined);
        if (touchesSyncable) {
            touchSettingsSyncMeta();
            markClassesListDirty();
        }
        notifyConfigChanged(configSourceRef.current, Object.keys(newConfig));
    }, [setConfig, workspaceIsActive]);

    return { config, updateConfig, isLoading };
};
