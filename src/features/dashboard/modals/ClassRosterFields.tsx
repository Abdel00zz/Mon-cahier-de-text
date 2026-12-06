import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Segmented } from '@/components/ui/segmented';
import { Users } from '@/components/ui/icons';
import { Textarea } from '@/components/ui/textarea';
import { useLocale } from '@/i18n/LocaleProvider';
import { numberFormat } from '@/lib/formatters';

export function ClassRosterFields({ value, onChange, names, invalid, changed, suggestedNames = [] }: {
    value: string; onChange: (value: string) => void; names: string[]; invalid: boolean;
    changed: boolean; suggestedNames?: string[];
}) {
    const { t, locale } = useLocale();
    const id = useId();
    const [viewMode, setViewMode] = useState<'edit' | 'list'>('edit');
    const maxStudents = 60;
    const progressPct = Math.min(100, Math.round((names.length / maxStudents) * 100));
    const listLabel = locale === 'ar' ? 'قائمة' : locale === 'en' ? 'List' : 'Liste';
    const editLabel = locale === 'ar' ? 'تحرير' : locale === 'en' ? 'Edit' : 'Édition';

    return <section className="space-y-3.5" aria-label={t('classRoster.title')}>
        <p className="text-xs leading-relaxed text-muted-foreground">{t('classRoster.help')}</p>
        {changed && <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{t('classRoster.changed')}</p>}

        <div className="class-roster-cap">
            <span aria-live="polite" className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <b>{t('classRoster.count', { count: numberFormat(locale).format(names.length) })}</b>
            </span>
            <Segmented
                value={viewMode}
                onChange={setViewMode}
                ariaLabel={t('classRoster.title')}
                options={[
                    { value: 'list', label: listLabel },
                    { value: 'edit', label: editLabel },
                ]}
            />
        </div>
        <div className="class-roster-bar" aria-hidden="true">
            <i style={{ width: `${progressPct}%` }} />
        </div>

        <div className="space-y-2" hidden={viewMode === 'list' && names.length > 0}>
            <Label htmlFor={id} className="block text-xs text-muted-foreground">{t('classRoster.label')}</Label>
            <Textarea id={id} value={value} onChange={event => onChange(event.target.value)} rows={5} dir="auto" spellCheck={false}
                aria-describedby={`${id}-help`} aria-invalid={invalid} placeholder={t('classRoster.placeholder')}
                className="min-h-32 w-full resize-y text-base leading-relaxed" />
            <p id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">{t('classRoster.format')}</p>
        </div>

        {invalid && <p role="alert" className="text-sm text-destructive">{t('evaluations.students.limit')}</p>}

        {!!names.length && <ol className="class-roster-names">
            {names.map((name, index) => <li key={name} className="class-roster-name-item"><i>{numberFormat(locale).format(index + 1)}</i><bdi className="break-words">{name}</bdi></li>)}
        </ol>}

        {!value.trim() && !!suggestedNames.length && <Button type="button" variant="outline" onClick={() => onChange(suggestedNames.join(' ؛ '))}
            className="text-start text-sm">
            {t('classRoster.import')} · {t('classRoster.history')} ({numberFormat(locale).format(suggestedNames.length)})
        </Button>}
    </section>;
}
