import { Search, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/i18n/LocaleProvider';
import { numberFormat } from '@/lib/formatters';

export function StudentSearchBar({ query, onQueryChange, count, children }: {
    query: string; onQueryChange: (query: string) => void; count: number; children?: ReactNode;
}) {
    const { t, locale } = useLocale();
    const number = numberFormat(locale);
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]'))) {
                event.preventDefault();
                input.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    return <div className="student-search-bar">
        <div className="student-search-bar__input">
            <Search className="h-4 w-4 shrink-0 student-search-bar__icon" aria-hidden="true"/>
            <Input
                ref={input}
                type="search"
                dir="auto"
                enterKeyHint="search"
                spellCheck={false}
                autoCapitalize="none"
                value={query}
                onChange={event => onQueryChange(event.target.value)}
                onKeyDown={event => {
                    if (event.key === 'Escape') {
                        event.stopPropagation();
                        onQueryChange('');
                    }
                }}
                placeholder={t('evaluations.notebook.search')}
                aria-label={t('evaluations.notebook.search')}
                autoComplete="off"
            />
            {!query && (
                <kbd className="student-search-bar__shortcut" aria-hidden="true">
                    /
                </kbd>
            )}
            <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{number.format(count)}</span>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!query}
                onClick={() => { onQueryChange(''); input.current?.focus(); }}
                aria-label={t('evaluations.students.clearSearch')}
                className="student-search-bar__clear h-8 w-8 min-h-8 min-w-8"
            >
                <X className="h-3.5 w-3.5" aria-hidden="true"/>
            </Button>
        </div>
        {children}
    </div>;
}
