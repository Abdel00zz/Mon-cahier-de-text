import * as React from 'react';
import * as SwitchPrimitives from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

interface SwitchProps extends React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root> {
  activeBaseColor?: string;
  inactiveBaseColor?: string;
}

const Switch = React.forwardRef<React.ElementRef<typeof SwitchPrimitives.Root>, SwitchProps>(
  ({ className, activeBaseColor, inactiveBaseColor, onCheckedChange, style, ...props }, ref) => {
    const { impact } = useHapticFeedback();
    return (
      <SwitchPrimitives.Root
        {...props}
        ref={ref}
        style={style}
        className={cn(
          'peer relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-150 motion-reduce:transition-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
          "after:absolute after:-inset-y-2.5 after:-inset-x-0 after:content-['']",
          className
        )}
        onCheckedChange={(checked) => {
          impact('light');
          onCheckedChange?.(checked);
        }}
      >
        <SwitchPrimitives.Thumb
          style={activeBaseColor || inactiveBaseColor ? undefined : undefined}
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform duration-150 motion-reduce:transition-none',
            'data-[state=checked]:translate-x-5 rtl:data-[state=checked]:-translate-x-5 data-[state=unchecked]:translate-x-0'
          )}
        />
      </SwitchPrimitives.Root>
    );
  }
);
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
