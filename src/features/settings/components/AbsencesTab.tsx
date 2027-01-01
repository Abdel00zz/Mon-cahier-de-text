import React, { useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import type { AppConfig } from '@/types';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import './absencesTab.css';
import { X, FileSignature } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusNotice } from '@/components/ui/status-notice';
import { ResumedInputNotice } from '@/components/ui/input-notices';
import { useFormDraft } from '@/hooks/useFormDraft';
import { formDraftKey } from '@/infrastructure/storage/formDrafts';
import { SettingsSection } from './SettingsPrimitives';
import { useLocale } from '@/i18n/LocaleProvider';

interface AbsencesTabProps {
    config: AppConfig;
    onConfigChange: (patch: Partial<AppConfig>) => void;
}

/** Absences administratives : config.absences est la source unique, hors du plan pédagogique. */
export const AbsencesTab: React.FC<AbsencesTabProps> = ({ config, onConfigChange }) => {
    const { t } = useLocale();
    const absences = useMemo(() => config.absences ?? [], [config.absences]);
    const startInput = useRef<HTMLInputElement>(null);
    const rangeErrorId = React.useId();

    const { watch, setValue, reset } = useForm<{ debut: string; fin: string; motif: string }>({
        defaultValues: { debut: '', fin: '', motif: '' },
    });
    const debut = watch('debut');
    const fin = watch('fin');
    const motif = watch('motif');
    const invalidRange = Boolean(debut && fin && fin < debut);

    // Une période commencée mais pas encore ajoutée attend le retour dans cette rubrique.
    const entry = useMemo(() => ({ debut, fin, motif }), [debut, fin, motif]);
    const { take, resumed } = useFormDraft({ open: true, dirty: Boolean(debut || fin || motif.trim()), value: entry });
    useEffect(() => {
        const saved = take(formDraftKey('absence', 'new'));
        if (saved) reset(saved);
    }, [take, reset]);

    const addAbsence = () => {
        if (!debut || invalidRange) return;
        const effectiveFin = fin && fin >= debut ? fin : debut;
        onConfigChange({ absences: [...absences, { debut, fin: effectiveFin, motif: motif.trim() || undefined }] });
        reset({ debut: '', fin: '', motif: '' });
        startInput.current?.focus();
    };

    const removeAbsence = (index: number) => {
        onConfigChange({ absences: absences.filter((_, i) => i !== index) });
    };

    return (
        <SettingsSection
            title={t('notifications.absences')}
            hint={t('notifications.absenceHint')}
            icon={FileSignature}
            separators={false}
            className="absence-settings-section"
        >
            {absences.length > 0 && (
                <ul className="space-y-2">
                    {absences.map((absence, index) => (
                        <li
                            key={`${absence.debut}-${index}`}
                            className="flex items-center justify-between gap-2 absence-period flex-wrap rounded-lg bg-muted/50 px-3 py-2 text-sm"
                        >
                            <span className="min-w-0 flex-1 font-medium text-foreground font-sans">
                                <bdi dir="ltr">{formatDateDDMMYYYY(absence.debut)}</bdi>
                                {absence.fin !== absence.debut && <> – <bdi dir="ltr">{formatDateDDMMYYYY(absence.fin)}</bdi></>}
                                {absence.motif && <span className="mt-1 block text-xs font-normal text-muted-foreground">{absence.motif}</span>}
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeAbsence(index)}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                                aria-label={t('notifications.deleteAbsence')}
                            >
                                <X className="h-3.5 w-3.5" />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}

            {resumed && <ResumedInputNotice fresh onStartOver={() => reset({ debut: '', fin: '', motif: '' })} />}
            <form onSubmit={event => { event.preventDefault(); addAbsence(); }} className="absence-form grid items-end">
                <label className="absence-form__field min-w-0 text-sm text-muted-foreground">
                    <span>{t('notifications.absenceStart')}</span>
                    <Input
                        type="date"
                        ref={startInput}
                        required
                        value={debut}
                        onChange={e => setValue('debut', e.target.value)}
                        className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                        aria-label={t('notifications.absenceStart')}
                    />
                </label>
                <label className="absence-form__field min-w-0 text-sm text-muted-foreground">
                    <span>{t('notifications.absenceEnd')}</span>
                    <Input
                        type="date"
                        value={fin}
                        min={debut || undefined}
                        onChange={e => setValue('fin', e.target.value)}
                        className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                        aria-label={t('notifications.absenceEnd')}
                        aria-invalid={invalidRange || undefined}
                        aria-describedby={invalidRange ? rangeErrorId : undefined}
                    />
                </label>
                <label className="absence-form__field col-span-full min-w-0 text-sm text-muted-foreground">
                    <span>{t('notifications.reasonOptional')}</span>
                    <Input
                        type="text"
                        value={motif}
                        onChange={e => setValue('motif', e.target.value)}
                        placeholder={t('notifications.reasonOptional')}
                        aria-label={t('notifications.reasonOptional')}
                        className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                </label>
                <Button
                    type="submit"
                    disabled={!debut || invalidRange}
                    className="col-span-full min-h-11 text-sm"
                >
                    {t('notifications.add')}
                </Button>
            </form>
            {invalidRange && <div id={rangeErrorId}><StatusNotice tone="error" title={t('notifications.absenceRangeError')} announce /></div>}

            {absences.length > 0 && (
                <p className="mt-3 text-[13px] leading-snug text-muted-foreground" role="status" aria-live="polite">
                    {t('notifications.absenceSeparated')}
                </p>
            )}
        </SettingsSection>
    );
};
