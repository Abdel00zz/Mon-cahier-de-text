import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import * as ToggleGroup from '@radix-ui/react-toggle-group';

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: string; label: React.ReactNode; disabled?: boolean }>;
  className?: string;
  ariaLabel?: string;
}

export function Segmented<T extends string>({ value, onChange, options, className, ariaLabel }: SegmentedProps<T>) {
  const { isRtl } = useLocale();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const activeEl = activeRef.current;
    if (container && activeEl) {
      const containerRect = container.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      const diff = (activeRect.left + activeRect.width / 2) - (containerRect.left + containerRect.width / 2);
      if (Math.abs(diff) > 2) {
        const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
        try {
          container.scrollBy({ left: diff, behavior });
        } catch {
          activeEl.scrollIntoView({ behavior, inline: 'center', block: 'nearest' });
        }
      }
    }
  }, [value]);

  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      dir={isRtl ? 'rtl' : 'ltr'}
      onValueChange={next => { if (next) onChange(next as T); }}
      ref={containerRef}
      aria-label={ariaLabel}
      className={cn('inline-flex max-w-full items-center overflow-x-auto no-scrollbar rounded-md bg-muted p-1 text-muted-foreground', className)}
    >
      {options.map(option => {
        const active = value === option.value;
        return (
          <ToggleGroup.Item
            key={option.value}
            value={option.value}
            ref={active ? activeRef : null}
            type="button"
            disabled={option.disabled}
            onFocus={() => { if (!active && !option.disabled) onChange(option.value as T); }}
            className={cn(
              'inline-flex min-h-11 shrink-0 whitespace-nowrap cursor-pointer items-center justify-center gap-1.5 rounded-sm px-3 text-xs font-medium ring-offset-background transition-colors duration-150 motion-reduce:transition-none',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              active
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
              option.disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            {option.label}
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup.Root>
  );
}
